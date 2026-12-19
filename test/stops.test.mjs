// downloadSeasons: resuming into a folder that holds some seasons, and every
// way a run ends early other than a refusal (download.test.mjs has those).

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { downloadSeasons, isRefusal, listSeasons, XContestError } from '../src/core/download.ts';
import { ORIGIN, PILOT, account, exportPath, fakeGet } from './fixtures.mjs';

const YEARS = ['2026', '2025', '2024'];
const noPause = async () => {};

async function run(routes, options = {}) {
  const { get, calls } = fakeGet(routes);
  const files = [];
  const seasons = await listSeasons(get);
  calls.length = 0;
  const save = async (name) => void files.push(name);
  const results = downloadSeasons(seasons, { get, save, pause: noPause, ...options });
  return { results, calls, files };
}

test('resume: a past season already saved is skipped without a request', async () => {
  const saved = [`igc.${PILOT}.world2025.zip`, 'notes.txt'];
  const { results, calls, files } = await run(account(YEARS), { saved });

  assert.deepEqual(
    (await results).map((r) => [r.season.year, r.status]),
    [
      ['2026', 'saved'],
      ['2025', 'skipped'],
      ['2024', 'saved'],
    ],
  );
  assert.ok(!calls.some((url) => url.includes('/2025/')), 'nothing asked about 2025');
  assert.deepEqual(files, [`igc.${PILOT}.world2026.zip`, `igc.${PILOT}.world2024.zip`]);
});

test('resume: the current season is fetched again, as it still gains flights', async () => {
  const saved = [`igc.${PILOT}.world2026.zip`, 'xcontest-2024.zip'];
  const { results } = await run(account(YEARS), { saved });
  assert.deepEqual(
    (await results).map((r) => r.status),
    ['saved', 'saved', 'skipped'],
  );
});

test('a throwing get ends the run as network, and names no token', async () => {
  const routes = account(YEARS);
  routes[ORIGIN + exportPath('2025')] = () => Promise.reject(new TypeError('Failed to fetch'));
  const { results, files } = await run(routes);

  await assert.rejects(results, (err) => {
    assert.ok(err instanceof XContestError);
    assert.equal(err.code, 'network');
    assert.equal(err.message, 'no answer for the 2025 season export: Failed to fetch');
    assert.equal(err.cause.message, 'Failed to fetch');
    assert.equal(isRefusal(err), false, 'the pilot may run it again');
    return true;
  });
  assert.deepEqual(files, [`igc.${PILOT}.world2026.zip`]);
});

test('a body cut off halfway is a network stop too', async () => {
  const routes = account(['2026']);
  routes[ORIGIN + exportPath('2026')] = (url) => {
    const res = new Response('x');
    Object.defineProperty(res, 'url', { value: url });
    res.arrayBuffer = () => Promise.reject(new TypeError('network error'));
    return res;
  };
  const { results } = await run(routes);
  await assert.rejects(results, { code: 'network' });
});

test('a throwing save ends the run as save', async () => {
  const { get } = fakeGet(account(YEARS));
  const save = async () => {
    throw new DOMException('The disk is full', 'QuotaExceededError');
  };
  const seasons = await listSeasons(get);

  await assert.rejects(downloadSeasons(seasons, { get, save, pause: noPause }), {
    code: 'save',
    message: `could not save igc.${PILOT}.world2026.zip: The disk is full`,
  });
});

test('aborting stops before the next request, keeping what was saved', async () => {
  const stop = new AbortController();
  const done = [];
  const { results, calls, files } = await run(account(YEARS), {
    signal: stop.signal,
    onProgress: (p) => {
      if (p.type !== 'done') return;
      done.push(p.result.season.year);
      stop.abort();
    },
  });

  await assert.rejects(results, { code: 'stopped' });
  assert.deepEqual(done, ['2026']);
  assert.equal(files.length, 1);
  assert.equal(calls.length, 2, '2026 page and export, nothing after');
});

test('isRefusal: only a block or a lapsed session', () => {
  assert.equal(isRefusal(new XContestError('blocked', '', 429)), true);
  assert.equal(isRefusal(new XContestError('not-logged-in', '', 401)), true);
  for (const code of ['unavailable', 'network', 'save', 'stopped']) {
    assert.equal(isRefusal(new XContestError(code, '')), false, code);
  }
  assert.equal(isRefusal(new Error('blocked')), false);
});
