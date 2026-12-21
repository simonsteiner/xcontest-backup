import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check } from '../.claude/hooks/guard.mjs';

const bash = (command) => check({ tool_name: 'Bash', tool_input: { command } });
const SMOKE =
  'XCONTEST_BACKUP_CONFIG=/tmp/xcb-config XCONTEST_BACKUP_FIXTURES=http://localhost:8787';

test('guard: blocks what breaks a hard constraint', () => {
  for (const command of [
    'cat ~/.config/xcontest-backup/session.json',
    'git clean -fdx',
    'rm -rf _site dist',
    'unzip -l dist/export.zip',
    "cat <<'EOF' > dist/notes.txt\nhello\nEOF",
    'cd /home/pilot/xcontest-backup && mv dist /tmp',
    'git add -f backups/2026.zip',
    'gh release delete v1.2.0 --yes',
    'gh release upload v1.2.0 _site/v/1.2.0/backup.js --clobber',
    'gh api -X DELETE repos/o/r/releases/123',
    'git tag -f v1.2.0',
    'git push origin --delete v1.2.0',
    'git push origin :refs/tags/v1.2.0',
    'git push --force origin --tags',
    "curl -s 'https://www.xcontest.org/world/en/my-flights/'",
    'npm run cli -- --out /tmp/out',
    'XCONTEST_BACKUP_FIXTURES=http://localhost:8787 npm run cli',
    'XCONTEST_BACKUP_FIXTURES=https://example.com XCONTEST_BACKUP_CONFIG=/tmp/c npm run cli',
    'node src/cli/bin.ts session',
    './_build/cli/xcontest-backup-linux-x64 --year 2026',
    // Review of #15: spellings the first version let through.
    'XCONTEST_BACKUP_FIXTURES=http://localhost:8787 XCONTEST_BACKUP_CONFIG=$CFG npm run cli -- logout',
    'XCONTEST_BACKUP_FIXTURES=http://localhost:8787 XCONTEST_BACKUP_CONFIG= npm run cli',
    'git -C /home/pilot/xcontest-backup clean -fdx',
    'git -C . add -f dist/x.zip',
    'git -C . push origin --delete v1.2.0',
    'gh release edit v1.2.0 --draft',
    'gh api --method=DELETE repos/o/r/releases/1',
    'gh api -X DELETE repos/o/r/git/refs/tags/v1.2.0',
    'git push origin +v1.2.0',
    'git tag -fa v1.2.0 -m x',
    'git add -fv dist/x',
    'rm -rf ../dist',
    'rm -rf "$CLAUDE_PROJECT_DIR/dist"',
    'rm -rf /tmp/tmp.x/pr-15/dist',
    "python3 - <<'EOF'\nimport shutil; shutil.rmtree('dist')\nEOF",
    "bash <<'EOF'\nrm -rf dist\nEOF",
    'node ./src/cli/bin.ts --out /tmp/o',
    'npx tsx src/cli/bin.ts --out /tmp/o',
    'xcontest-backup --out /tmp/o',
    'npm run cli -- --out /tmp/o 2>&1 | sort -h',
    'npm run cli -- --out /tmp/o; node --version',
    'cat $XDG_CONFIG_HOME/xcontest-backup/session.json',
    'git stash -a',
    "bash -c 'curl -s https://www.xcontest.org/'",
    `node -e "const u = 'https://www.xcontest.org/'; fetch(u)"`,
  ]) {
    assert.ok(bash(command), command);
  }
});

test('guard: lets everyday commands through', () => {
  for (const command of [
    'npm test',
    'ls -la dist',
    'git status',
    'rm -rf node_modules/foo/dist',
    "git commit -F - <<'EOF'\nchore: never clean dist/\nEOF",
    'git push -u origin docs/v2-notes',
    'git push origin --delete docs/old-branch',
    'git tag -l "v*"',
    'grep -rn xcontest.org src/',
    'npm run cli -- --help',
    'npm run build:cli',
    `${SMOKE} npm run cli -- --out /tmp/xcb-out`,
    `echo "curl 'https://x' -b 'a=b'" | ${SMOKE} npm run cli -- session`,
    'ls _build/cli/',
    'git -C . status',
    'git stash push -m "wip"',
    'cat src/cli/bin.ts',
    'cat docs/dist.md',
    'git commit -m "fix(core): follow export links on xcontest.org pages"',
    'git commit -m "docs: say the http client never leaves xcontest.org"',
    "git commit -F - <<'EOF'\nchore: never git add -f or read ~/.config/xcontest-backup\nEOF",
    'git push origin main && git branch -d v2-cleanup',
    'git push -f origin feat/x && git log v1.0.0..HEAD',
    'gh release edit v1.2.0 --notes-file notes.md',
  ]) {
    assert.equal(bash(command), undefined, command);
  }
});

test('guard: blocks browser tools on XContest only', () => {
  const nav = (url) =>
    check({ tool_name: 'mcp__chrome-devtools__navigate_page', tool_input: { url } });
  assert.ok(nav('https://www.xcontest.org/world/en/my-flights/'));
  assert.equal(nav('http://localhost:8787/site/'), undefined);
  assert.ok(
    check({
      tool_name: 'mcp__remote-devices__Claude_Browser__navigate',
      tool_input: { url: 'https://www.xcontest.org/' },
    }),
  );
  assert.equal(check({ tool_name: 'Read', tool_input: { file_path: 'xcontest.org' } }), undefined);
});

const HOOKS = fileURLToPath(new URL('../.claude/hooks', import.meta.url));

const runHook = (dir, input) =>
  spawnSync(process.execPath, [join(dir, 'guard.mjs')], {
    input: JSON.stringify(input),
    encoding: 'utf8',
  });

test('guard: as a hook, exit 2 with the reason on stderr', () => {
  const blocked = runHook(HOOKS, { tool_name: 'Bash', tool_input: { command: 'git clean -fdx' } });
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /dist\//);
  assert.equal(
    runHook(HOOKS, { tool_name: 'Bash', tool_input: { command: 'npm test' } }).status,
    0,
  );
});

test('guard: still blocks when its folder is reached through a symlink', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'guard-'));
  try {
    const link = join(tmp, 'hooks');
    symlinkSync(HOOKS, link, 'junction');
    const blocked = runHook(link, { tool_name: 'Bash', tool_input: { command: 'git clean -fdx' } });
    assert.equal(blocked.status, 2);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
