#!/usr/bin/env node
/**
 * Claude Code PreToolUse hook for the hard constraints in AGENTS.md that one
 * tool call can break. `.claude/settings.json` runs it before Bash and the
 * browser tools; its permission deny rules cover Read, Edit and WebFetch.
 * Exit 2 blocks the call and shows Claude the reason. Tests:
 * test/claude-guard.test.mjs.
 */
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ADR_0001 = 'docs/adr/0001-a-person-logs-in.md';
const XCONTEST = /xcontest\.org/i;
// The folders configDir (src/cli/session.ts) picks, also through the variables it reads.
const SESSION_DIR =
  /(\.config|Application Support|AppData[\\/]Roaming|\$\{?(XDG_CONFIG_HOME|APPDATA)\}?|%APPDATA%)[\\/]xcontest-backup\b/i;
// Commands that name a path without reading, moving or deleting it.
const LOOK_ONLY = new Set(['ls', 'du', 'stat', 'test', '[', 'git']);
// Clients that send a request when they are the command, not when prose names them.
const NET_COMMANDS = new Set([
  'curl',
  'wget',
  'http',
  'https',
  'xh',
  'aria2c',
  'lynx',
  'w3m',
  'links',
]);
const NET_CODE = /fetch\(|https?\.get\(|\brequests\.\w|urllib|XMLHttpRequest/;
// Words that run the word after them as a command.
const LAUNCHERS = new Set([
  'sudo',
  'env',
  'xargs',
  'time',
  'exec',
  'nohup',
  'watch',
  'command',
  '-c',
]);
// Commands that run a heredoc body as code, so it is not just text.
const RUNS_STDIN = /^((ba|z|da|k)?sh|node|deno|bun|perl|ruby|php|python[\d.]*)$/;
const LOCAL_FIXTURES = /XCONTEST_BACKUP_FIXTURES=['"]?http:\/\/(localhost|127\.0\.0\.1)\b/;
// A literal folder: not empty, and not a $VAR that an earlier shell may have set.
const THROWAWAY_CONFIG = /XCONTEST_BACKUP_CONFIG=['"]?(?!\$)[^\s'"]+/;
// git and its global options (-C <dir>, -c <k=v>, --no-pager, --git-dir=…), then the subcommand.
const GIT = String.raw`\bgit(?:\s+-[Cc]\s+\S+|\s+--[\w-]+(?:=\S+)?)*\s+`;
const FORCE = /\s(-[a-zA-Z]*f[a-zA-Z]*\b|--force\b)/;

const RELEASE =
  'A published backup.js never changes and its GitHub Release stays (ADR 0002): ' +
  'ship a change as a new version and tag, docs/release.md.';

/** Each rule: a test on one segment of the Bash command, and why it is blocked. */
const SEGMENT_RULES = [
  [
    (s) => SESSION_DIR.test(s),
    "The CLI's saved session is a live XContest login: never read, copy or print it.",
  ],
  [
    (s) => /\s-[a-zA-Z]*[xX]/.test(gitArgs(s, 'clean') ?? ''),
    "git clean -x deletes ignored files, and dist/ is ignored and may hold a maintainer's real export.",
  ],
  [
    (s) => /\s(-[a-zA-Z]*a[a-zA-Z]*\b|--all\b)/.test(gitArgs(s, 'stash') ?? ''),
    "git stash --all moves ignored files off disk, and dist/ is ignored and may hold a maintainer's real export.",
  ],
  [
    (s) => namesDist(s) && !LOOK_ONLY.has(firstWord(s)),
    "dist/ may hold a maintainer's real export: don't read, move, overwrite or delete it. " +
      'Build output goes to _site/ or _build/.',
  ],
  [
    (s) => FORCE.test(gitArgs(s, 'add') ?? ''),
    'git add --force stages ignored files, and the ignored ones here are exports, tracks and sessions.',
  ],
  [(s) => /\bgh\s+release\s+(delete|delete-asset)\b/.test(s), RELEASE],
  [(s) => /\bgh\s+release\s+upload\b.*--clobber/.test(s), RELEASE],
  // A draft drops out of the next Pages deploy (release.yml lists with --exclude-drafts).
  [(s) => /\bgh\s+release\s+edit\b.*\s--(draft|tag)\b/.test(s), RELEASE],
  [
    (s) =>
      /\bgh\s+api\b/.test(s) &&
      /releases|git\/refs\/tags/.test(s) &&
      /(-X|--method)[\s=]*(DELETE|PATCH)\b/i.test(s),
    RELEASE,
  ],
  [(s) => FORCE.test(gitArgs(s, 'tag') ?? ''), RELEASE],
  [(s) => pushesTag(gitArgs(s, 'push')), RELEASE],
];

const XCONTEST_REASON =
  `Never send requests to XContest from here (${ADR_0001}): a person logs in, and the CLI's fixtures ` +
  'stand in for the site (npm run serve:fixtures).';
const CLI_REASON =
  "Run the CLI only against the fixtures and a throwaway session folder, as docs/cli.md's smoke run does: " +
  'XCONTEST_BACKUP_FIXTURES=http://localhost:8787 XCONTEST_BACKUP_CONFIG=/tmp/xcb-config npm run cli -- …';

const BROWSER_TOOL =
  /^mcp__(.*__)?(chrome-devtools|claude-in-chrome|Claude_Browser)__|^mcp__t3-code__preview_|^mcp__.*playwright/i;

/** Why a Bash command breaks a hard constraint, or undefined when it doesn't. */
function checkBash(command) {
  const text = withoutHeredocs(command);
  const segs = segments(text);
  for (const [breaks, reason] of SEGMENT_RULES) {
    if (segs.some(breaks)) return reason;
  }
  // Code can split a URL and the call into separate statements, so look at the whole command.
  if (
    XCONTEST.test(text) &&
    (NET_CODE.test(text) || segs.some((s) => commandWords(s).some((w) => NET_COMMANDS.has(w))))
  ) {
    return XCONTEST_REASON;
  }
  const cliUnsafe = (s, i) => {
    if (!runsCli(s) || /\s(--help|-h|--version)(?=\s|$)/.test(s)) return false;
    const env = [...segs.slice(0, i).filter((e) => firstWord(e) === 'export'), s].join(' ');
    return !(LOCAL_FIXTURES.test(env) && THROWAWAY_CONFIG.test(env));
  };
  if (segs.some(cliUnsafe)) return CLI_REASON;
  return undefined;
}

/** What follows `git <sub>` in a segment, or undefined when it isn't that git command. */
function gitArgs(segment, sub) {
  return new RegExp(`${GIT}${sub}(?=\\s|$)(.*)`).exec(segment)?.[1];
}

/** Whether `git push`'s arguments delete or force-push a release tag. */
function pushesTag(args) {
  if (args === undefined) return false;
  const tag = /--tags\b|[\s+:](refs\/tags\/)?v\d|refs\/tags\//;
  return (
    /\s(--delete|-d)\s+(\S+\s+)*?(refs\/tags\/)?v\d/.test(args) ||
    /\s\+?:(refs\/tags\/)?v\d/.test(args) ||
    (/\s(--force\b|--force-with-lease\b|-f\b|\+)/.test(args) && tag.test(args))
  );
}

/** Whether a segment names dist as a path: dist, ../dist, $DIR/dist, /abs/dist/x; not node_modules/x/dist. */
function namesDist(segment) {
  return segment
    .replace(/['"`()]/g, ' ')
    .split(/[\s=:,]+/)
    .map((word) => word.replaceAll('\\', '/'))
    .some((word) => /(^|\/)dist(\/|$)/.test(word) && !/node_modules\//.test(word));
}

/** Whether a segment runs the CLI, from source or built. */
function runsCli(segment) {
  const word = firstWord(segment);
  if (/^(node|npx|tsx|bun|deno)$/.test(word))
    return /(^|[\s/'"])src[\\/]cli[\\/]bin\.ts\b/.test(segment);
  if (word === 'npm') return /\brun\s+cli\b/.test(segment);
  return /^xcontest-backup(-[\w-]+)?(\.exe)?$/.test(basename(word));
}

/**
 * The command without heredoc bodies, which are text (a commit message, a PR
 * body), unless the command they feed runs them as code.
 */
function withoutHeredocs(command) {
  return command.replace(
    /<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\s|$)/g,
    (heredoc, _quote, _tag, rest, offset) => {
      const opener = segments(command.slice(0, offset)).pop();
      const feeds = [opener, ...segments(rest)].map((s) => basename(firstWord(s)));
      return feeds.some((w) => RUNS_STDIN.test(w)) ? heredoc : `<<heredoc${rest}`;
    },
  );
}

function segments(command) {
  return command.split(/&&|\|\||[;|&\n]/);
}

/** The command word of a segment, past `VAR=value` assignments. */
function firstWord(segment) {
  const words = segment.trim().split(/\s+/);
  return words.find((w) => !/^\w+=/.test(w)) ?? '';
}

/** The words of a segment that run as a command: the first, and any after sudo, env, -c and the like. */
function commandWords(segment) {
  const words = segment
    .replace(/['"`()]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => !/^\w+=/.test(w));
  return words.filter((_, i) => i === 0 || LAUNCHERS.has(words[i - 1])).map(basename);
}

function basename(path) {
  return path.split(/[\\/]/).pop();
}

/** Why this tool call breaks a hard constraint, or undefined when it doesn't. */
export function check({ tool_name: tool, tool_input: input = {} }) {
  if (tool === 'Bash') return checkBash(String(input.command ?? ''));
  if (BROWSER_TOOL.test(tool) && XCONTEST.test(JSON.stringify(input))) {
    return `Never drive a browser on XContest (${ADR_0001}): it may hold the maintainer's login.`;
  }
  return undefined;
}

/** Whether this file is the script node runs, also through a symlinked path. */
function isMain() {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  const reason = check(JSON.parse(readFileSync(0, 'utf8')));
  if (reason) {
    process.stderr.write(
      `Blocked by .claude/hooks/guard.mjs (AGENTS.md hard constraints): ${reason}\n`,
    );
    process.exit(2);
  }
}
