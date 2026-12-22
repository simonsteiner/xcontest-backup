import { test } from 'node:test';
import assert from 'node:assert/strict';

import { probe } from '../src/core/probe.ts';
import { formatProbe, formatResult, pilotNames, redact } from '../src/core/report.ts';
import { rowStatus } from '../src/bookmarklet/report.ts';
import { ORIGIN, PILOT, account, fakeGet } from './fixtures.mjs';

test('redact: masks the pilot in flight links and export names', () => {
  assert.equal(
    redact(`/world/en/flights/detail:${PILOT}/1.8.2026/09:28 igc.${PILOT}.world2026.zip`),
    '/world/en/flights/detail:<pilot>/1.8.2026/09:28 igc.<pilot>.world2026.zip',
  );
});

test('redact: the login read off the page is masked however the export spells it', () => {
  const names = ['john.doe'];
  assert.equal(
    redact('saved igc.john.doe.world2025.zip and John.Doe_2025.zip', names),
    'saved igc.<pilot>.world2025.zip and <pilot>_2025.zip',
  );
  // Without the name, the known shapes still mask a dotted login.
  assert.equal(redact('IGC.john.doe.World2025.zip'), 'igc.<pilot>.world2025.zip');
});

test('redact: masks download tokens, in a query or bare', () => {
  // An invented JWT: header, a payload naming a user id, a signature.
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJ1c2VyIjoiMTIzNDUifQ.c2lnbmF0dXJl-_x';
  assert.equal(
    redact(`/util/export/igc/?token=${jwt}  "IGC"`),
    '/util/export/igc/?token=<token>  "IGC"',
  );
  assert.equal(redact(`/x?a=1&Key=abc#top and ${jwt}`), '/x?a=1&Key=<token>#top and <token>');
});

test('pilotNames: the login from the flight links, nothing shorter than 3', async () => {
  const { get } = fakeGet(account(['2026']));
  const report = await probe(get, `${ORIGIN}/world/en/my-flights/`);
  assert.deepEqual(pilotNames(report), [PILOT]);
  assert.deepEqual(
    pilotNames({ ...report, exportLinks: [{ href: '/flights/detail:ab/1', text: '', score: 0 }] }),
    [],
  );
});

test('formatProbe: a report with no pilot name once redacted', async () => {
  const { get } = fakeGet(account(['2026', '2025']));
  const report = await probe(get, `${ORIGIN}/world/en/my-flights/`);
  const text = redact(formatProbe(report, { directoryPicker: true }));

  assert.ok(!text.includes(PILOT), text);
  assert.match(text, /^ {2}2026 \(shown\) {2}\/world\/en\/my-flights\/$/m);
  assert.match(text, /^export link: \/util\/export\/igc\/\?token=<token>$/m);
  assert.match(text, /no CSP, framing or cross-origin headers/);
  assert.match(text, /folder picker yes/);
});

test('formatResult: one report line per season', () => {
  const season = { href: '', year: '2025', selected: false };
  const saved = (...exports) => ({ season, status: 'saved', exports });
  assert.equal(
    formatResult(saved({ name: 'a.zip', size: 10 }), new Map([['a.zip', 3]])),
    '2025: saved a.zip, 10 bytes, 3 files inside',
  );
  // A cleaned export's ZIP also holds its manifest, which isn't a flight.
  assert.equal(
    formatResult(
      saved({ name: 'a.zip', size: 10 }, { name: 'a-clean.zip', size: 9, flights: 2 }),
      new Map([
        ['a.zip', 2],
        ['a-clean.zip', 3],
      ]),
    ),
    '2025: saved a.zip, 10 bytes, 2 files inside; a-clean.zip, 9 bytes, 2 flights inside',
  );
  assert.equal(
    formatResult(saved({ name: 'a.zip', size: 10 }), new Map()),
    '2025: saved a.zip, 10 bytes, no ZIP directory found',
  );
  assert.equal(
    formatResult({ season, status: 'skipped', names: ['a.zip', 'a-clean.zip'] }, new Map()),
    '2025: skipped, already saved as a.zip and a-clean.zip',
  );
  assert.equal(
    formatResult({ season, status: 'empty' }, new Map()),
    "2025: no export link on that season's page",
  );
  assert.equal(
    formatResult({ season, status: 'failed', reason: 'HTTP 503' }, new Map()),
    '2025: failed, HTTP 503',
  );
});

test("rowStatus: a few words for the season's row in the panel", () => {
  const season = { href: '', year: '2025', selected: false };
  const one = (size, files) => [
    { season, status: 'saved', exports: [{ name: 'a.zip', size }] },
    new Map([['a.zip', files]]),
  ];
  assert.match(rowStatus(...one(15_900_000, 165)), /^saved, 165 files, 15[.,]9 MB$/);
  assert.match(rowStatus(...one(15_900_000, 1)), /^saved, 1 file, /);
  assert.match(rowStatus(...one(15_900_000, undefined)), /^saved, 15[.,]9 MB$/);
  assert.match(rowStatus(...one(15_900_000, 165), 'downloads'), /^sent to downloads, 165 files, /);
  assert.match(rowStatus(...one(412, 3)), /^saved, 3 files, 1 kB$/);

  const cleaned = { name: 'a-clean.zip', size: 412, flights: 2 };
  const files = new Map([
    ['a.zip', 2],
    ['a-clean.zip', 3],
  ]);
  const both = { season, status: 'saved', exports: [{ name: 'a.zip', size: 412 }, cleaned] };
  assert.equal(rowStatus(both, files), 'saved, 2 files, 1 kB; cleaned copy, 2 flights, 1 kB');
  assert.equal(
    rowStatus({ season, status: 'saved', exports: [cleaned] }, files),
    'saved cleaned copy, 2 flights, 1 kB',
    'the original was already in the folder',
  );

  const skipped = { season, status: 'skipped', names: ['a.zip'] };
  assert.equal(rowStatus(skipped), 'already in the folder');
  assert.equal(rowStatus({ season, status: 'empty' }), 'nothing to export');
  assert.equal(rowStatus({ season, status: 'failed', reason: 'HTTP 503' }), 'failed: HTTP 503');
});

test('an ALL IGC beside the export shows in the report, without its token', async () => {
  const { get } = fakeGet(account(['2026'], { allIgc: ['2026'] }));
  const probed = formatProbe(await probe(get, `${ORIGIN}/world/en/my-flights/`));
  assert.match(probed, /^ALL IGC beside it: \/util\/export\/igc-all\/ \(token\)$/m);

  const season = { href: '', year: '2025', selected: false };
  assert.equal(
    formatResult({ season, status: 'empty', allIgc: 'a script' }, new Map()),
    "2025: no export link on that season's page; ALL IGC beside it: a script",
  );
});
