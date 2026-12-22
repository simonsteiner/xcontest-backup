import { test } from 'node:test';
import assert from 'node:assert/strict';

import { XContestError, downloadSeasons, listSeasons, pickSeasons } from '../src/core/download.ts';
import { ORIGIN, PILOT, account, exportPath, fakeGet, respond, zipBytes } from './fixtures.mjs';

const YEARS = ['2026', '2025', '2024'];
const noPause = async () => {};

/** A `save` that keeps what it was given. */
function memory() {
  const files = new Map();
  return { files, save: async (name, bytes) => void files.set(name, bytes) };
}

async function seasonsOf(routes) {
  return listSeasons(fakeGet(routes).get);
}

test('listSeasons: every season on the picker, current first', async () => {
  const seasons = await seasonsOf(account(YEARS));
  assert.deepEqual(
    seasons.map((s) => [s.year, s.selected]),
    [
      ['2026', true],
      ['2025', false],
      ['2024', false],
    ],
  );
});

test('listSeasons: a page without a picker is still one season', async () => {
  const url = `${ORIGIN}/world/en/my-flights/`;
  const seasons = await seasonsOf({
    [url]: (u) => respond(u, '<html><body>flights</body></html>'),
  });
  assert.deepEqual(seasons, [{ href: url, year: undefined, selected: true }]);
});

test('listSeasons: a 401 or a bounce to the login form means not logged in', async () => {
  const url = `${ORIGIN}/world/en/my-flights/`;
  const login = `${ORIGIN}/world/en/login/`;
  for (const route of [
    (u) => respond(u, 'Unauthorized', { status: 401 }),
    (u) => respond(u, '<form>', { finalUrl: login }),
  ]) {
    await assert.rejects(seasonsOf({ [url]: route }), {
      name: 'XContestError',
      code: 'not-logged-in',
    });
  }
});

test('pickSeasons: all, current, or named years', async () => {
  const seasons = await seasonsOf(account(YEARS));
  const years = (picked) => picked.map((s) => s.year);

  assert.deepEqual(years(pickSeasons(seasons, 'all')), YEARS);
  assert.deepEqual(years(pickSeasons(seasons, 'current')), ['2026']);
  assert.deepEqual(years(pickSeasons(seasons, ['2024', '2026'])), ['2026', '2024']);
});

test('pickSeasons: an unknown year names what the account has', async () => {
  const seasons = await seasonsOf(account(YEARS));
  assert.throws(
    () => pickSeasons(seasons, ['2019', '2025']),
    (err) =>
      err instanceof XContestError &&
      err.code === 'unknown-season' &&
      err.message === 'no season 2019; this account has 2026, 2025, 2024',
  );
});

test('downloadSeasons: saves each export under the server name, pausing between requests', async () => {
  const routes = account(YEARS);
  const { get, calls } = fakeGet(routes);
  const { files, save } = memory();
  let pauses = 0;
  const events = [];

  const seasons = await listSeasons(get);
  const results = await downloadSeasons(seasons, {
    get,
    save,
    pause: async () => void pauses++,
    onProgress: (p) => events.push(p.type === 'start' ? `start ${p.season.year}` : p.result.status),
  });

  assert.deepEqual(
    results.map((r) => r.status),
    ['saved', 'saved', 'saved'],
  );
  assert.deepEqual(
    [...files.keys()],
    YEARS.map((y) => `igc.${PILOT}.world${y}.zip`),
  );
  assert.deepEqual(results[0].exports, [{ name: `igc.${PILOT}.world2026.zip`, size: 64 }]);
  // listSeasons, then a page and an export per season, each after a pause.
  assert.equal(calls.length, 1 + 2 * YEARS.length);
  assert.equal(pauses, 2 * YEARS.length);
  assert.deepEqual(events, ['start 2026', 'saved', 'start 2025', 'saved', 'start 2024', 'saved']);
});

test('downloadSeasons: without a server name, each season still gets its own file', async () => {
  const routes = account(YEARS);
  for (const y of YEARS) routes[ORIGIN + exportPath(y)] = (u) => respond(u, zipBytes());
  const { get } = fakeGet(routes);
  const { files, save } = memory();

  await downloadSeasons(await listSeasons(get), { get, save, pause: noPause });
  assert.deepEqual(
    [...files.keys()],
    YEARS.map((y) => `xcontest-${y}.zip`),
  );
});

test('downloadSeasons: a redirect to a .zip URL names the file', async () => {
  const routes = account(['2026']);
  routes[ORIGIN + exportPath('2026')] = (u) =>
    respond(u, zipBytes(), { finalUrl: `${ORIGIN}/files/igc.${PILOT}.world2026.zip` });
  const { get } = fakeGet(routes);
  const { files, save } = memory();

  await downloadSeasons(await listSeasons(get), { get, save, pause: noPause });
  assert.deepEqual([...files.keys()], [`igc.${PILOT}.world2026.zip`]);
});

test('downloadSeasons: a season with no export is empty, and the run goes on', async () => {
  const { get } = fakeGet(account(YEARS, { empty: ['2025'] }));
  const { files, save } = memory();

  const results = await downloadSeasons(await listSeasons(get), { get, save, pause: noPause });
  assert.deepEqual(
    results.map((r) => r.status),
    ['saved', 'empty', 'saved'],
  );
  assert.equal(files.size, 2);
});

test('downloadSeasons: an export that is not a ZIP, or a server error, fails only that season', async () => {
  const routes = account(YEARS);
  routes[ORIGIN + exportPath('2026')] = (u) => respond(u, '<!DOCTYPE html><p>Oops</p>');
  routes[ORIGIN + exportPath('2025')] = (u) => respond(u, 'Server error', { status: 500 });
  const { get } = fakeGet(routes);
  const { files, save } = memory();

  const results = await downloadSeasons(await listSeasons(get), { get, save, pause: noPause });
  assert.deepEqual(
    results.map((r) => [r.status, r.reason]),
    [
      ['failed', 'not a ZIP (26 bytes)'],
      ['failed', 'HTTP 500'],
      ['saved', undefined],
    ],
  );
  assert.equal(files.size, 1);
});

test('listSeasons: any other error on my-flights is unavailable, not a lapsed session', async () => {
  const url = `${ORIGIN}/world/en/my-flights/`;
  await assert.rejects(seasonsOf({ [url]: (u) => respond(u, 'Down', { status: 503 }) }), {
    code: 'unavailable',
    status: 503,
  });
});

test('downloadSeasons: an error on a season page fails only that season', async () => {
  const routes = account(YEARS);
  routes[`${ORIGIN}/2025/world/en/my-flights/`] = (u) => respond(u, 'Down', { status: 503 });
  const { get } = fakeGet(routes);
  const { save } = memory();

  const results = await downloadSeasons(await listSeasons(get), { get, save, pause: noPause });
  assert.deepEqual(
    results.map((r) => [r.status, r.reason]),
    [
      ['saved', undefined],
      ['failed', 'HTTP 503'],
      ['saved', undefined],
    ],
  );
});

test('downloadSeasons: a 429 or 403 stops the run, with no further requests', async () => {
  for (const status of [429, 403]) {
    const routes = account(YEARS);
    routes[`${ORIGIN}/2025/world/en/my-flights/`] = (u) => respond(u, 'Slow down', { status });
    const { get, calls } = fakeGet(routes);
    const { files, save } = memory();
    const seasons = await listSeasons(get);

    await assert.rejects(downloadSeasons(seasons, { get, save, pause: noPause }), {
      code: 'blocked',
      status,
    });
    assert.equal(files.size, 1, '2026 was saved before the block');
    assert.equal(calls.at(-1), `${ORIGIN}/2025/world/en/my-flights/`);
  }
});

test('downloadSeasons: a session that lapses mid-run stops it', async () => {
  const routes = account(YEARS);
  routes[ORIGIN + exportPath('2025')] = (u) => respond(u, 'Unauthorized', { status: 401 });
  const { get } = fakeGet(routes);
  const { save } = memory();

  await assert.rejects(downloadSeasons(await listSeasons(get), { get, save, pause: noPause }), {
    code: 'not-logged-in',
  });
});

test('downloadSeasons: an ALL IGC beside the export is noted and never fetched', async () => {
  const routes = account(YEARS, { empty: ['2024'], allIgc: ['2025', '2024'] });
  const { get, calls } = fakeGet(routes);
  const { files, save } = memory();
  const results = await downloadSeasons(await listSeasons(get), { get, save, pause: noPause });

  assert.deepEqual(
    results.map((r) => [r.status, r.allIgc]),
    [
      ['saved', undefined],
      ['saved', '/util/export/igc-all/ (token)'],
      ['empty', '/util/export/igc-all/ (token)'],
    ],
  );
  assert.equal(files.size, 2);
  assert.ok(!calls.some((url) => url.includes('igc-all')));
});
