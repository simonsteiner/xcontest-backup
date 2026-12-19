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

test('parsePaste: cmd.exe flavour uses double quotes and ^ escapes', () => {
  const paste = `curl "${URL}" -H ^"cookie: PHPSESSID=abc123^" --user-agent "${UA}"`;
  assert.deepEqual(parsePaste(paste), { cookie: 'PHPSESSID=abc123', userAgent: UA });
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
