import { test } from 'node:test';
import assert from 'node:assert/strict';

import { probe } from '../src/core/probe.ts';
import { zipEntries } from '../src/core/xcontest.ts';
import {
  ORIGIN,
  PILOT,
  account,
  exportPath,
  fakeGet,
  myFlightsPage,
  respond,
  zipBytes,
  zipOf,
} from './fixtures.mjs';

const MY = `${ORIGIN}/world/en/my-flights/`;

test('probe: seasons, the export guess and its rivals, in one request', async () => {
  const { get, calls } = fakeGet(account(['2026', '2025']));
  const report = await probe(get, MY);

  assert.deepEqual(calls, [MY]);
  assert.deepEqual(
    report.seasons.map((s) => s.year),
    ['2026', '2025'],
  );
  assert.equal(report.exportLink?.href, ORIGIN + exportPath('2026'));
  assert.ok(report.exportLinks.some((l) => l.href.includes(`detail:${PILOT}`)));
  assert.deepEqual(report.headers, {});
  assert.equal(report.metaCsp, undefined);
});

test('probe: reports the headers and meta tag that would block a loaded script', async () => {
  const html = myFlightsPage({ years: ['2026'], shown: '2026' }).replace(
    '<head>',
    `<head><meta http-equiv="Content-Security-Policy" content="script-src 'self'">`,
  );
  const { get } = fakeGet({
    [MY]: (u) =>
      respond(u, html, {
        headers: {
          'content-security-policy': "default-src 'self'",
          'x-frame-options': 'SAMEORIGIN',
        },
      }),
  });
  const report = await probe(get, MY);

  assert.deepEqual(report.headers, {
    'content-security-policy': "default-src 'self'",
    'x-frame-options': 'SAMEORIGIN',
  });
  assert.equal(report.metaCsp, "script-src 'self'");
});

test('probe: not logged in throws, as listSeasons does', async () => {
  const { get } = fakeGet({ [MY]: (u) => respond(u, 'Unauthorized', { status: 401 }) });
  await assert.rejects(probe(get, MY), { code: 'not-logged-in' });
});

/** An end-of-central-directory record claiming `count` entries, then `comment`. */
function eocd(count, comment = '') {
  const bytes = new Uint8Array(22 + comment.length);
  bytes.set([0x50, 0x4b, 0x05, 0x06]);
  bytes[10] = count & 0xff;
  bytes[11] = count >> 8;
  bytes[20] = comment.length;
  bytes.set(new TextEncoder().encode(comment), 22);
  return bytes;
}

test('zipEntries: reads the count off the end record, past a comment', () => {
  const zip = (count, comment) => new Uint8Array([...zipBytes(), ...eocd(count, comment)]);
  assert.equal(zipEntries(zip(42)), 42);
  assert.equal(zipEntries(zip(300, 'made by XContest')), 300);
  assert.equal(zipEntries(zipBytes()), undefined, 'a truncated download has no end record');
});

test("zipEntries: counts the fixture server's real ZIP", () => {
  assert.equal(zipEntries(zipOf(['a.igc', 'b.igc', 'c.igc'])), 3);
});
