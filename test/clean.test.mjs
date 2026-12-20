// cleanExport, and downloadSeasons with `clean`: names, skipping and what a
// cleaned archive holds.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, zipSync } from 'fflate';

import {
  MANIFEST,
  NOTE,
  cleanExport,
  cleanName,
  isContributorId,
  newContributorId,
} from '../src/core/clean.ts';
import { KEPT, REMOVED } from '../src/core/igc.ts';
import { downloadSeasons, listSeasons } from '../src/core/download.ts';
import { seasonClosed } from '../src/core/xcontest.ts';
import { PILOT, account, fakeGet } from './fixtures.mjs';
import { exportZip } from './igc-fixtures.mjs';

const text = (bytes) => new TextDecoder().decode(bytes);
const OPTIONS = { contributor: '0123456789abcdef', tool: 'xcontest-backup 0.0.0-test' };
const flightsIn = (files) => Object.keys(files).filter((n) => n.endsWith('.igc'));

test('cleanExport: every flight cleaned and named by its date and content, nothing of the pilot', async () => {
  const { bytes, flights } = await cleanExport(exportZip(), OPTIONS);
  assert.equal(flights, 2);
  const files = unzipSync(bytes);
  const names = flightsIn(files).sort();
  assert.equal(names.length, 2);
  assert.match(names[0], /^2026-07-01\.12-30-00\.[0-9a-f]{12}\.igc$/);
  assert.match(names[1], /^2026-07-02\.12-30-01\.[0-9a-f]{12}\.igc$/);
  for (const name of names) {
    const igc = text(files[name]);
    assert.ok(!igc.includes(PILOT), 'no login or name inside');
    assert.ok(igc.startsWith('AXCT000\r\n'));
  }
});

test('cleanExport: a manifest says what was removed and kept, and by whom, without naming the pilot', async () => {
  const files = unzipSync((await cleanExport(exportZip(), OPTIONS, '2026')).bytes);
  assert.deepEqual(JSON.parse(text(files[MANIFEST])), {
    manifest: 1,
    tool: OPTIONS.tool,
    contributor: OPTIONS.contributor,
    season: '2026',
    flights: 2,
    removed: [...REMOVED],
    kept: [...KEPT],
    note: NOTE,
  });
  assert.ok(!text(files[MANIFEST]).includes(PILOT));
});

test('newContributorId: 16 random hex digits, a new one each time', () => {
  const a = newContributorId();
  assert.ok(isContributorId(a), a);
  assert.notEqual(newContributorId(), a);
  assert.equal(isContributorId('0123'), false);
  assert.equal(isContributorId(null), false);
});

test('cleanExport: the same flights make the same archive', async () => {
  const a = await cleanExport(exportZip(), OPTIONS);
  const b = await cleanExport(exportZip(), OPTIONS);
  assert.deepEqual(a.bytes, b.bytes);
});

test('cleanExport: the same archive in every time zone, dated 1980-01-01 12:00', async () => {
  const zone = process.env.TZ;
  const archives = [];
  try {
    for (const tz of ['UTC', 'Pacific/Kiritimati', 'America/Los_Angeles']) {
      process.env.TZ = tz;
      archives.push((await cleanExport(exportZip(), OPTIONS)).bytes);
    }
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
  assert.deepEqual(archives[1], archives[0]);
  assert.deepEqual(archives[2], archives[0]);
  // The first local file header: DOS time at byte 10, date at byte 12.
  const view = new DataView(archives[0].buffer);
  assert.equal(view.getUint16(10, true), 12 << 11);
  assert.equal(view.getUint16(12, true), (1 << 5) | 1);
});

test('cleanExport: yields without timers, which a hidden browser tab slows down', async () => {
  const timer = globalThis.setTimeout;
  globalThis.setTimeout = () => {
    throw new Error('a timer');
  };
  try {
    assert.equal((await cleanExport(exportZip(), OPTIONS)).flights, 2);
  } finally {
    globalThis.setTimeout = timer;
  }
});

test('cleanExport: a flight whose name has no date and time is named by its content', async () => {
  const zip = zipSync({ 'track.igc': new TextEncoder().encode(`HFPLTPILOTINCHARGE:${PILOT}\r\n`) });
  const names = flightsIn(unzipSync((await cleanExport(zip, OPTIONS)).bytes));
  assert.equal(names.length, 1);
  assert.match(names[0], /^[0-9a-f]{12}\.igc$/);
});

test('cleanExport: only IGC files go in, and the manifest', async () => {
  const zip = zipSync({
    [`${PILOT}.2026-07-01.12-30-00.igc`]: new TextEncoder().encode(
      'AXCT1\r\nHFGTYGLIDERTYPE:Wing\r\n',
    ),
    'readme.txt': new TextEncoder().encode(PILOT),
  });
  const { bytes, flights } = await cleanExport(zip, OPTIONS);
  assert.equal(flights, 1);
  const files = unzipSync(bytes);
  assert.equal(Object.keys(files).length, 2);
  const [only] = flightsIn(files);
  assert.equal(text(files[only]), 'AXCT000\r\nHFGTYGLIDERTYPE:Wing\r\n');
});

test('cleanName: the season only', () => {
  assert.equal(cleanName('2025'), 'xcontest-2025-clean.zip');
  assert.equal(cleanName(undefined), 'xcontest-clean.zip');
});

const YEARS = ['2026', '2025'];

async function run({ saved = [], clean } = {}) {
  const routes = account(YEARS, { zip: () => exportZip() });
  const { get } = fakeGet(routes);
  const seasons = await listSeasons(get);
  const files = new Map();
  const results = await downloadSeasons(seasons, {
    get,
    save: async (name, bytes) => void files.set(name, bytes),
    saved,
    pause: async () => {},
    clean,
  });
  return { results, files };
}

test('downloadSeasons with clean: saves xcontest-<year>-clean.zip, cleaned', async () => {
  const { results, files } = await run({ clean: OPTIONS });
  assert.deepEqual(
    results.map((r) => [r.status, r.name]),
    [
      ['saved', 'xcontest-2026-clean.zip'],
      ['saved', 'xcontest-2025-clean.zip'],
    ],
  );
  for (const bytes of files.values()) {
    for (const file of Object.values(unzipSync(bytes))) assert.ok(!text(file).includes(PILOT));
  }
  const manifest = (name) => JSON.parse(text(unzipSync(files.get(name))[MANIFEST]));
  assert.equal(manifest('xcontest-2026-clean.zip').season, '2026');
  assert.equal(manifest('xcontest-2025-clean.zip').season, '2025');
});

test('downloadSeasons: a cleaned export counts as done only for a clean run, a raw one only for a raw run', async () => {
  const after = seasonClosed('2025') + 1;
  const cleaned = [{ name: 'xcontest-2025-clean.zip', modified: after }];
  const raw = [{ name: `igc.${PILOT}.world2025.zip`, modified: after }];
  const status = (results) => results.map((r) => r.status);

  assert.deepEqual(status((await run({ saved: cleaned, clean: OPTIONS })).results), [
    'saved',
    'skipped',
  ]);
  assert.deepEqual(status((await run({ saved: raw, clean: OPTIONS })).results), ['saved', 'saved']);
  assert.deepEqual(status((await run({ saved: cleaned })).results), ['saved', 'saved']);
  assert.deepEqual(status((await run({ saved: raw })).results), ['saved', 'skipped']);
});

test('downloadSeasons with clean: an export that cannot be read fails that season only', async () => {
  const routes = account(YEARS);
  const { get } = fakeGet(routes);
  const results = await downloadSeasons(await listSeasons(get), {
    get,
    save: async () => {},
    pause: async () => {},
    clean: OPTIONS,
  });
  assert.deepEqual(
    results.map((r) => r.status),
    ['failed', 'failed'],
  );
  assert.match(results[0].reason, /^could not clean it: /);
});
