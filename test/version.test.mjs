// The panel's newer-version check against the install site's latest.json.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { isNewer, latestVersion } from '../src/bookmarklet/version.ts';

test('isNewer: by number, part by part', () => {
  assert.equal(isNewer('0.2.0', '0.1.0'), true);
  assert.equal(isNewer('0.10.0', '0.9.1'), true, 'not by string');
  assert.equal(isNewer('1.0.0', '0.99.99'), true);
  assert.equal(isNewer('0.1.0', '0.1.0'), false);
  assert.equal(isNewer('0.1.0', '0.2.0'), false, 'an older latest.json never nags');
  assert.equal(isNewer('0.2.0-rc.1', '0.1.0'), false, 'only X.Y.Z');
  assert.equal(isNewer('', '0.1.0'), false);
});

test('latestVersion: one anonymous request, its version or nothing', async () => {
  const asked = [];
  const answer = (body, init) => async (url, options) => {
    asked.push({ url, options });
    return new Response(body, init);
  };
  const url = 'https://simonsteiner.github.io/xcontest-backup/latest.json';

  assert.equal(await latestVersion(url, answer('{"version":"0.2.0"}')), '0.2.0');
  assert.deepEqual(asked, [
    { url, options: { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' } },
  ]);

  assert.equal(await latestVersion(url, answer('not found', { status: 404 })), undefined);
  assert.equal(await latestVersion(url, answer('<html>')), undefined);
  assert.equal(await latestVersion(url, answer('{"version":2}')), undefined);
  const offline = async () => Promise.reject(new TypeError('Failed to fetch'));
  assert.equal(await latestVersion(url, offline), undefined);
});
