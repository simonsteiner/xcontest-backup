// Publishing on Free Flight Database (ADR 0006): what is sent, what is
// written down, and that a failed upload never costs the backup.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { zipSync } from 'fflate';

import { parse } from '../src/cli/args.ts';
import { run as cli } from '../src/cli/main.ts';
import { saveSession } from '../src/cli/session.ts';
import { downloadSeasons, listSeasons } from '../src/core/download.ts';
import { linksName, postTo, uploadExport, uploadedAlready } from '../src/core/upload.ts';
import { exportName } from '../src/core/xcontest.ts';
import { ORIGIN, PILOT, account, fakeGet, respond, zipBytes } from './fixtures.mjs';
import { freeFlightDb } from './free-flight-db.mjs';
import { PERSONAL, exportZip, fixes } from './igc-fixtures.mjs';

const YEARS = ['2026', '2025', '2024'];
const zip = (year) => exportZip([`${year}-07-01`, `${year}-07-02`]);
const text = (bytes) => new TextDecoder().decode(bytes);
const down = () => new Response('busy', { status: 503 });

/** Run every season into `folder`, a Map of name to bytes, all written after their season closed. */
async function backup(folder, db, options = {}) {
  const { get, calls } = fakeGet(account(YEARS, { zip }));
  const seasons = await listSeasons(get);
  const results = await downloadSeasons(seasons, {
    get,
    save: async (name, bytes) => void folder.set(name, bytes),
    saved: [...folder.keys()].map((name) => ({ name, modified: Date.UTC(2026, 11, 1) })),
    pause: async () => {},
    upload: { post: db.post, read: async (name) => folder.get(name) },
    ...options,
  });
  return { results, calls };
}

test('uploadExport: cleaned flights with their whole track, and a links file without the login', async () => {
  const db = freeFlightDb();
  const { result, links } = await uploadExport(zip('2025'), { post: db.post });
  assert.deepEqual(result, { added: 2, known: 0, rejected: 0 });
  for (const igc of db.files) {
    for (const line of PERSONAL) assert.ok(!igc.includes(line), line);
    assert.ok(!igc.includes(PILOT));
    assert.deepEqual(igc.match(/^B.*$/gm), fixes());
  }
  const [head, first] = links.split('\r\n');
  assert.equal(head, 'flight,status,link');
  assert.match(
    first,
    /^2025-07-01 12:30:00,added,https:\/\/free-flight-db\.org\/flight\/[0-9a-f]{8}$/,
  );
  assert.ok(!links.includes(PILOT));
});

test('uploadExport: a flight already online keeps its link; a refused one is noted and passed over', async () => {
  const db = freeFlightDb();
  await uploadExport(zip('2025'), { post: db.post });
  const again = await uploadExport(zip('2025'), { post: db.post });
  assert.deepEqual(again.result, { added: 0, known: 2, rejected: 0 });
  assert.match(again.links, /12:30:01,already there,https:/);

  const empty = zipSync({ 'a.2025-07-03.10-00-00.igc': new TextEncoder().encode('AXCT\r\n') });
  const { result, links } = await uploadExport(empty, { post: db.post });
  assert.deepEqual(result, { added: 0, known: 0, rejected: 1 });
  assert.match(links, /^2025-07-03 10:00:00,"refused: No fixes, ""none""",$/m);
});

test('uploadExport: stops at the first answer that is no verdict on the flight', async () => {
  const cases = [
    [down, /HTTP 503/],
    [() => new Response('{}', { status: 429 }), /HTTP 429/],
    // A page from something in between, not the database's own refusal.
    [() => new Response('<html>', { status: 400 }), /HTTP 400/],
    [() => Response.json({ id: '../x' }, { status: 201 }), /HTTP 201/],
    [() => Promise.reject(new TypeError('Failed to fetch')), /no answer.*Failed to fetch/],
  ];
  for (const [answer, reason] of cases) {
    let asked = 0;
    const db = freeFlightDb({ fail: (n) => ((asked = n), n === 2 ? answer() : undefined) });
    const { result, links } = await uploadExport(
      exportZip(['2025-07-01', '2025-07-02', '2025-07-03']),
      {
        post: db.post,
      },
    );
    assert.equal(asked, 2, 'nothing after it');
    assert.equal(result.added, 1);
    assert.equal(result.down, true);
    assert.match(result.reason, reason);
    assert.equal(links.trim().split('\r\n').length, 2, 'the flight that did go up keeps its link');
  }
});

test('postTo: no cookies, no referrer', async () => {
  let sent;
  const post = postTo('https://db.example', async (url, init) => ((sent = { url, init }), down()));
  await post(new Uint8Array([1]));
  assert.equal(sent.url, 'https://db.example/flights');
  assert.equal(sent.init.credentials, 'omit');
  assert.equal(sent.init.referrerPolicy, 'no-referrer');
  assert.deepEqual(sent.init.headers, { 'content-type': 'application/octet-stream' });
});

test('links files: never taken for an export, and only a whole one from after the season closed counts', () => {
  assert.equal(linksName('2025'), 'xcontest-2025-free-flight-db.csv');
  assert.equal(linksName(undefined), 'xcontest-free-flight-db.csv');
  assert.equal(exportName(linksName('2025')), undefined);
  const file = (name, modified) => [{ name, modified }];
  const later = Date.UTC(2026, 0, 1);
  assert.equal(uploadedAlready(file(linksName('2025'), later), '2025'), true);
  assert.equal(uploadedAlready(file(linksName('2025', false), later), '2025'), false);
  assert.equal(uploadedAlready(file(linksName('2025'), Date.UTC(2025, 8, 1)), '2025'), false);
});

test('downloadSeasons: a season already in the folder is read from it, and sent only once', async () => {
  const folder = new Map();
  await backup(folder, freeFlightDb(), { upload: undefined });
  assert.equal(folder.size, 3, 'without upload, exports only');

  const db = freeFlightDb();
  const { results, calls } = await backup(folder, db);
  assert.deepEqual(
    results.map((r) => [r.status, r.upload?.added]),
    [
      ['saved', 2],
      ['skipped', 2],
      ['skipped', 2],
    ],
  );
  assert.equal(
    calls.length,
    1 + 2,
    'my-flights and the current season; the others from the folder',
  );
  assert.ok(folder.has(linksName('2024')));

  const third = await backup(folder, db);
  assert.deepEqual(
    third.results.map((r) => r.upload),
    [{ added: 0, known: 2, rejected: 0 }, undefined, undefined],
    'the current season again, as it may have gained flights',
  );
});

test('downloadSeasons: when the database is down, every season is still saved', async () => {
  const folder = new Map();
  let asked = 0;
  const db = freeFlightDb({ fail: (n) => ((asked = n), n === 2 ? down() : undefined) });
  const { results } = await backup(folder, db);
  assert.equal(asked, 2, 'not asked again for the later seasons');
  assert.deepEqual(
    results.map((r) => r.status),
    ['saved', 'saved', 'saved'],
  );
  assert.match(results[2].upload.reason, /^not sent, as .*HTTP 503/);
  assert.ok(folder.has(linksName('2026', false)), 'one of 2026 is online: its link is kept');
  assert.ok(!folder.has(linksName('2026')));

  const again = await backup(folder, freeFlightDb());
  assert.ok(
    again.results.every((r) => r.upload.added === 2),
    'the next run sends the rest',
  );
});

test('downloadSeasons: an unreadable export fails its own upload only', async () => {
  const { get } = fakeGet(account(YEARS, { zip: (y) => (y === '2025' ? zipBytes() : zip(y)) }));
  const { results } = await backup(new Map(), freeFlightDb(), { get });
  assert.deepEqual(
    results.map((r) => r.upload.reason),
    [undefined, 'could not read its ZIP', undefined],
  );
});

test('downloadSeasons: a stop in the middle of an upload keeps the links so far', async () => {
  const folder = new Map();
  const stop = new AbortController();
  const db = freeFlightDb({ fail: (n) => void (n === 1 && stop.abort()) });
  await assert.rejects(backup(folder, db, { signal: stop.signal }), { code: 'stopped' });
  assert.equal(db.files.length, 1);
  assert.match(text(folder.get(linksName('2026', false))), /,added,/);
});

test('--upload: refused with the terms until --cc0, and only for a download', () => {
  assert.match(parse(['--upload']).error, /aren't public on XContest.*add --cc0/s);
  assert.equal(parse(['--upload', '--cc0']).upload, true);
  assert.equal(parse(['--cc0']).upload, false, '--cc0 alone publishes nothing');
  assert.match(parse(['probe', '--upload', '--cc0']).error, /download only/);
});

/** The CLI with a fetch that is XContest to the session cookie, and `db` to an upload. */
async function runCli(argv, db, env = {}) {
  const config = await mkdtemp(join(tmpdir(), 'xcb-config-'));
  const cwd = await mkdtemp(join(tmpdir(), 'xcb-out-'));
  const cookie = 'xc_session=fixture';
  await saveSession(config, { cookie, userAgent: 'Fixture/1.0', saved: '' });
  const routes = account(YEARS, { zip });
  const uploads = [];
  const out = [];
  const code = await cli({
    argv,
    env: { XCONTEST_BACKUP_CONFIG: config, ...env },
    platform: process.platform,
    home: '/nonexistent',
    cwd,
    version: '9.8.7',
    fetch: async (url, init) => {
      if (init.method === 'POST') {
        uploads.push({ url, headers: init.headers });
        return db.post(init.body);
      }
      assert.equal(init.headers.cookie, cookie);
      const route = routes[ORIGIN + new URL(url).pathname + new URL(url).search];
      return route ? respond(url, (await route(url)).body, await route(url)) : down();
    },
    out: (l) => out.push(l),
    err: (l) => out.push(l),
    interactive: false,
    readPaste: async () => '',
    pause: async () => {},
  });
  return { code, out: out.join('\n'), uploads, cwd };
}

test('download --upload --cc0: sends the flights without the session, and saves their links', async () => {
  const { code, out, uploads, cwd } = await runCli(['--upload', '--cc0'], freeFlightDb());
  assert.equal(code, 0, out);
  assert.match(out, /^2025 {2}saved igc\..*; 2 uploaded$/m);
  assert.equal(uploads.length, 6);
  for (const { url, headers } of uploads) {
    assert.equal(url, 'https://free-flight-db.org/flights');
    assert.deepEqual(Object.keys(headers), ['content-type']);
  }
  assert.ok((await readdir(cwd)).includes(linksName('2025')));
  assert.match(await readFile(join(cwd, linksName('2025')), 'utf8'), /\/flight\//);
});

test('download --upload: a failed upload exits 1 and says how to go on', async () => {
  const { code, out } = await runCli(['--upload', '--cc0'], freeFlightDb({ fail: down }));
  assert.equal(code, 1);
  assert.match(out, /^2026 {2}saved .*; upload failed: Free Flight Database answered HTTP 503$/m);
  assert.match(out, /^Done: 3 saved, some flights not uploaded \(run again to send them\)\.$/m);
});

test('download --upload: against the fixture server nothing reaches the real database', async () => {
  const env = { XCONTEST_BACKUP_FIXTURES: 'http://localhost:8787' };
  const { uploads } = await runCli(['--upload', '--cc0', '--year', '2026'], freeFlightDb(), env);
  assert.ok(uploads.length > 0);
  assert.ok(uploads.every(({ url }) => url === 'http://localhost:8787/flights'));
});
