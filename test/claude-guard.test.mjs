import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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
  ]) {
    assert.equal(bash(command), undefined, command);
  }
});

test('guard: blocks browser tools on XContest only', () => {
  const nav = (url) =>
    check({ tool_name: 'mcp__chrome-devtools__navigate_page', tool_input: { url } });
  assert.ok(nav('https://www.xcontest.org/world/en/my-flights/'));
  assert.equal(nav('http://localhost:8787/site/'), undefined);
  assert.equal(check({ tool_name: 'Read', tool_input: { file_path: 'xcontest.org' } }), undefined);
});

test('guard: as a hook, exit 2 with the reason on stderr', () => {
  const run = (input) =>
    spawnSync(process.execPath, ['.claude/hooks/guard.mjs'], {
      input: JSON.stringify(input),
      encoding: 'utf8',
    });
  const blocked = run({ tool_name: 'Bash', tool_input: { command: 'git clean -fdx' } });
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /dist\//);
  assert.equal(run({ tool_name: 'Bash', tool_input: { command: 'npm test' } }).status, 0);
});
