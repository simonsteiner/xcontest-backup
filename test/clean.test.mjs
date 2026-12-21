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

const raw = (year) => `igc.${PILOT}.world${year}.zip`;
const names = (result) =>
  result.status === 'saved' ? result.exports.map((e) => e.name) : result.names;

test('downloadSeasons with clean: keeps the export as it came, and saves xcontest-<year>-clean.zip beside it', async () => {
  const { results, files } = await run({ clean: OPTIONS });
  assert.deepEqual(
    results.map((r) => [r.status, names(r)]),
    [
      ['saved', [raw('2026'), 'xcontest-2026-clean.zip']],
      ['saved', [raw('2025'), 'xcontest-2025-clean.zip']],
    ],
  );
  assert.deepEqual(files.get(raw('2025')), exportZip(), 'the original, byte for byte');
  assert.deepEqual(
    results[1].exports.map((e) => e.flights),
    [undefined, 2],
    'flights only for the cleaned one',
  );
  for (const year of YEARS) {
    for (const file of Object.values(unzipSync(files.get(`xcontest-${year}-clean.zip`)))) {
      assert.ok(!text(file).includes(PILOT));
    }
  }
  const manifest = (name) => JSON.parse(text(unzipSync(files.get(name))[MANIFEST]));
  assert.equal(manifest('xcontest-2026-clean.zip').season, '2026');
  assert.equal(manifest('xcontest-2025-clean.zip').season, '2025');
});

test('downloadSeasons: a clean run is done with a season once both exports are there, a raw run once the original is', async () => {
  const after = seasonClosed('2025') + 1;
  const cleaned = { name: 'xcontest-2025-clean.zip', modified: after };
  const original = { name: raw('2025'), modified: after };
  const season2025 = async (opts) => {
    const { results, files } = await run(opts);
    return [
      results[1].status,
      names(results[1]),
      [...files.keys()].filter((n) => n.includes('2025')),
    ];
  };

  assert.deepEqual(await season2025({ saved: [original, cleaned], clean: OPTIONS }), [
    'skipped',
    [raw('2025'), 'xcontest-2025-clean.zip'],
    [],
  ]);
  assert.deepEqual(
    await season2025({ saved: [cleaned], clean: OPTIONS }),
    ['saved', [raw('2025')], [raw('2025')]],
    'a cleaned season saved before stays as it is',
  );
  assert.deepEqual(await season2025({ saved: [original], clean: OPTIONS }), [
    'saved',
    ['xcontest-2025-clean.zip'],
    ['xcontest-2025-clean.zip'],
  ]);
  assert.deepEqual(await season2025({ saved: [cleaned] }), ['saved', [raw('2025')], [raw('2025')]]);
  assert.deepEqual(await season2025({ saved: [original] }), ['skipped', [raw('2025')], []]);
});

test('downloadSeasons with clean: an export that cannot be cleaned fails that season, with the original saved', async () => {
  const routes = account(YEARS);
  const { get } = fakeGet(routes);
  const saved = [];
  const results = await downloadSeasons(await listSeasons(get), {
    get,
    save: async (name) => void saved.push(name),
    pause: async () => {},
    clean: OPTIONS,
  });
  assert.deepEqual(
    results.map((r) => r.status),
    ['failed', 'failed'],
  );
  assert.match(results[0].reason, /^could not clean it: .+; saved the original only$/);
  assert.deepEqual(saved, [raw('2026'), raw('2025')]);
});
