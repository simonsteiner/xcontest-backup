import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parsePaste } from '../src/cli/paste.ts';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const URL = 'https://www.xcontest.org/world/en/my-flights/';

test('parsePaste: Chrome "Copy as cURL (bash)" puts cookies in -b', () => {
  const paste = `curl '${URL}' \\
  -H 'accept: text/html,application/xhtml+xml' \\
  -b 'PHPSESSID=abc123; xcontest_login=deadbeef' \\
  -H 'user-agent: ${UA}'`;

  assert.deepEqual(parsePaste(paste), {
    cookie: 'PHPSESSID=abc123; xcontest_login=deadbeef',
    userAgent: UA,
  });
});

test('parsePaste: older Chrome puts cookies in a -H header', () => {
  const paste = `curl '${URL}' -H 'cookie: PHPSESSID=abc123' -H 'user-agent: ${UA}'`;
  assert.deepEqual(parsePaste(paste), { cookie: 'PHPSESSID=abc123', userAgent: UA });
});

test('parsePaste: Firefox "Copy as cURL (POSIX)" and Safari put both in -H headers', () => {
  const firefox = `curl '${URL}' --compressed -H 'User-Agent: ${UA}' -H 'Accept: text/html' -H 'Cookie: PHPSESSID=abc123; xcontest_login=deadbeef' -H 'Sec-Fetch-Mode: navigate'`;
  assert.deepEqual(parsePaste(firefox), {
    cookie: 'PHPSESSID=abc123; xcontest_login=deadbeef',
    userAgent: UA,
  });
  const safari = `curl '${URL}' \\
-X 'GET' \\
-H 'Cookie: PHPSESSID=abc123' \\
-H 'User-Agent: ${UA}'`;
  assert.deepEqual(parsePaste(safari), { cookie: 'PHPSESSID=abc123', userAgent: UA });
});

// The quoting Chrome DevTools applies in "Copy as cURL", after escapeStringWin
// and escapeStringPosix in devtools-frontend's NetworkLogView.ts.
function cmdQuote(str) {
  return (
    '^"' +
    str
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '""')
      .replace(/[^a-zA-Z0-9\s_\-:=+~'/.,?;*]/g, '^$&')
      .replace(/%(?=[a-zA-Z0-9_])/g, '%^')
      .replace(/\r?\n|\r/g, '^\n\n') +
    '^"'
  );
}
function bashQuote(str) {
  // Chrome also switches to $'...' for control characters; these fixtures have none.
  if (!/[!']/.test(str)) return `'${str}'`;
  return "$'" + str.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/!/g, '\\u0021') + "'";
}

const COOKIE = 'PHPSESSID=abc123; consent=%7B%22ads%22%3Afalse%7D';

test('parsePaste: Chrome "Copy as cURL (cmd)" carets parentheses, quotes and percent signs', () => {
  const paste = [
    `curl ${cmdQuote(URL)}`,
    `-H ${cmdQuote('accept: text/html')}`,
    `-b ${cmdQuote(COOKIE)}`,
    `-H ${cmdQuote(`user-agent: ${UA}`)}`,
  ].join(' ^\n  ');
  assert.deepEqual(parsePaste(paste), { cookie: COOKIE, userAgent: UA });
});

test('parsePaste: a quote in a cmd.exe value survives', () => {
  const paste = `curl ${cmdQuote(URL)} -b ${cmdQuote('a=say "hi"; b=2')}`;
  assert.equal(parsePaste(paste).cookie, 'a=say "hi"; b=2');
});

test("parsePaste: a bash value with a quote or ! comes as $'...'", () => {
  const cookie = "PHPSESSID=abc123; note=it's!";
  const paste = `curl ${bashQuote(URL)} \\\n  -b ${bashQuote(cookie)} \\\n  -H ${bashQuote(`user-agent: ${UA}`)}`;
  assert.match(paste, /-b \$'/);
  assert.deepEqual(parsePaste(paste), { cookie, userAgent: UA });
});

test('parsePaste: a bare Cookie header line', () => {
  assert.equal(parsePaste('Cookie: PHPSESSID=abc123; foo=bar').cookie, 'PHPSESSID=abc123; foo=bar');
});

test('parsePaste: just the pairs', () => {
  assert.equal(parsePaste('PHPSESSID=abc123; foo=bar\n').cookie, 'PHPSESSID=abc123; foo=bar');
});

test('parsePaste: prose is not a cookie', () => {
  assert.equal(parsePaste('I forgot to copy anything').cookie, undefined);
  assert.equal(parsePaste('').cookie, undefined);
});
