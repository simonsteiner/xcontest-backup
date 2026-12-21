#!/usr/bin/env node
/**
 * Claude Code PreToolUse hook for the hard constraints in AGENTS.md that one
 * tool call can break. `.claude/settings.json` runs it before Bash and the
 * browser tools; its permission deny rules cover Read, Edit and WebFetch.
 * Exit 2 blocks the call and shows Claude the reason. Tests:
 * test/claude-guard.test.mjs.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ADR_0001 = 'docs/adr/0001-a-person-logs-in.md';
const XCONTEST = /xcontest\.org/i;
const SESSION_DIR = /(\.config|Application Support|AppData[\\/]Roaming)[\\/]xcontest-backup\b/i;
// dist, ./dist or …/xcontest-backup/dist as a path, not node_modules/x/dist.
const DIST = /(^|[\s'"=:])(\.\/|[^\s'"]*\/xcontest-backup\/)?dist(\/[^\s'";|&)]*)?(?=$|[\s'";|&)])/;
// Commands that name a path without reading, moving or deleting it.
const LOOK_ONLY = new Set(['ls', 'du', 'stat', 'test', '[', 'git']);
const NET_CLIENT =
  /(^|[\s;&|(])(curl|wget|http|xh|aria2c|lynx|w3m|links)\s|fetch\(|https?\.get\(|requests\.|urllib/;
const LOCAL_FIXTURES = /XCONTEST_BACKUP_FIXTURES=['"]?http:\/\/(localhost|127\.0\.0\.1)\b/;

const RELEASE =
  'A published backup.js never changes and its GitHub Release stays (ADR 0002): ' +
  'ship a change as a new version and tag, docs/release.md.';

/** Each rule: a test on the Bash command, and why it is blocked. */
const BASH_RULES = [
  [
    (c) => SESSION_DIR.test(c),
    "The CLI's saved session is a live XContest login: never read, copy or print it.",
  ],
  [
    (c) => /\bgit\s+clean\b[^;&|]*\s-[a-zA-Z]*[xX]/.test(c),
    "git clean -x deletes ignored files, and dist/ is ignored and may hold a maintainer's real export.",
  ],
  [
    (c) => segments(withoutHeredocs(c)).some((s) => DIST.test(s) && !LOOK_ONLY.has(firstWord(s))),
    "dist/ may hold a maintainer's real export: don't read, move, overwrite or delete it. " +
      'Build output goes to _site/ or _build/.',
  ],
  [
    (c) => /\bgit\s+add\b[^;&|]*\s(-[a-zA-Z]*f\b|--force\b)/.test(c),
    'git add --force stages ignored files, and the ignored ones here are exports, tracks and sessions.',
  ],
  [(c) => /\bgh\s+release\s+(delete|delete-asset)\b/.test(c), RELEASE],
  [(c) => /\bgh\s+release\s+upload\b.*--clobber/.test(c), RELEASE],
  [
    (c) => /\bgh\s+api\b/.test(c) && /releases/.test(c) && /(-X|--method)\s*DELETE/i.test(c),
    RELEASE,
  ],
  [(c) => /\bgit\s+tag\b[^;&|]*\s(-[a-zA-Z]*f\b|--force\b)/.test(c), RELEASE],
  [
    (c) =>
      /\bgit\s+push\b/.test(c) &&
      (/\s(--delete|-d)\s+(\S+\s+)*?(refs\/tags\/)?v\d/.test(c) ||
        /\s\+?:(refs\/tags\/)?v\d/.test(c) ||
        (/\s(--force\b|--force-with-lease\b|-f\b|\+)/.test(c) &&
          /--tags\b|\sv\d|refs\/tags\//.test(c))),
    RELEASE,
  ],
  [
    (c) => XCONTEST.test(c) && NET_CLIENT.test(c),
    `Never send requests to XContest from here (${ADR_0001}): a person logs in, and the CLI's fixtures ` +
      'stand in for the site (npm run serve:fixtures).',
  ],
  [
    (c) =>
      segments(c).some(runsCli) &&
      !/\s(--help|-h|--version)\b/.test(c) &&
      !(LOCAL_FIXTURES.test(c) && /XCONTEST_BACKUP_CONFIG=/.test(c)),
    "Run the CLI only against the fixtures and a throwaway session folder, as docs/cli.md's smoke run does: " +
      'XCONTEST_BACKUP_FIXTURES=http://localhost:8787 XCONTEST_BACKUP_CONFIG=/tmp/xcb-config npm run cli -- …',
  ],
];

const BROWSER_TOOL =
  /^mcp__(chrome-devtools|claude-in-chrome|Claude_Browser|t3-code__preview_|.*playwright)/i;

/** Whether a segment runs the CLI, from source or built. */
function runsCli(segment) {
  const word = firstWord(segment);
  if (word === 'npm') return /\brun\s+cli\b/.test(segment);
  if (word === 'node') return /\ssrc\/cli\/bin\.ts\b/.test(segment);
  return /_build\/cli\/xcontest-backup/.test(word);
}

/** The command without heredoc bodies, which are text, not commands. */
function withoutHeredocs(command) {
  return command.replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\s|$)/g, '<<heredoc$3');
}

function segments(command) {
  return command.split(/&&|\|\||[;|&\n]/);
}

/** The command word of a segment, past `VAR=value` assignments. */
function firstWord(segment) {
  const words = segment.trim().split(/\s+/);
  return words.find((w) => !/^\w+=/.test(w)) ?? '';
}

/** Why this tool call breaks a hard constraint, or undefined when it doesn't. */
export function check({ tool_name: tool, tool_input: input = {} }) {
  if (tool === 'Bash') {
    const command = String(input.command ?? '');
    return BASH_RULES.find(([breaks]) => breaks(command))?.[1];
  }
  if (BROWSER_TOOL.test(tool) && XCONTEST.test(JSON.stringify(input))) {
    return `Never drive a browser on XContest (${ADR_0001}): it may hold the maintainer's login.`;
  }
  return undefined;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const reason = check(JSON.parse(readFileSync(0, 'utf8')));
  if (reason) {
    process.stderr.write(
      `Blocked by .claude/hooks/guard.mjs (AGENTS.md hard constraints): ${reason}\n`,
    );
    process.exit(2);
  }
}
