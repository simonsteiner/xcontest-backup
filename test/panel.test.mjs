// The panel the bookmark opens, in a happy-dom page on www.xcontest.org that
// answers with the invented account from fixtures.mjs.

import { after, afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

import { GlobalRegistrator } from '@happy-dom/global-registrator';

import { ORIGIN, PILOT, account, exportPath, respond } from './fixtures.mjs';
import { freeFlightDb } from './free-flight-db.mjs';
import { exportZip } from './igc-fixtures.mjs';

const NodeResponse = Response;
GlobalRegistrator.register({ url: `${ORIGIN}/world/en/my-flights/` });
// The fixtures build Node Responses; the panel only reads them.
globalThis.Response = NodeResponse;

const { openPanel } = await import('../src/bookmarklet/panel.ts');
const { BUSY, REFUSED } = await import('../src/bookmarklet/host.ts');

const SITE = 'https://simonsteiner.github.io/xcontest-backup/';
const YEARS = ['2026', '2025', '2024', '2023'];

let requests;
let downloads;

/** Serve `routes`, plus latest.json naming `latest`; record every XContest URL asked for. */
function serve(routes, { latest = '0.1.0', db } = {}) {
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url === `${SITE}latest.json`) return respond(url, JSON.stringify({ version: latest }));
    if (db && init.method === 'POST' && url === 'https://free-flight-db.org/flights') {
      return db.post(init.body);
    }
    if (init.signal?.aborted) throw new DOMException('aborted', 'AbortError');
    requests.push(url);
    const route = routes[url];
    return route ? route(url) : respond(url, 'not found', { status: 404 });
  };
}

beforeEach(() => {
  requests = [];
  downloads = [];
  document.body.innerHTML = '';
  delete document.documentElement.dataset[BUSY];
  delete document.documentElement.dataset[REFUSED];
  delete window.showDirectoryPicker;
  URL.createObjectURL = () => 'blob:fixture';
  URL.revokeObjectURL = () => {};
  HTMLAnchorElement.prototype.click = function () {
    downloads.push(this.download);
  };
});

afterEach(() => document.getElementById('xcontest-backup')?.remove());
// Closing the window also clears saveAsDownload's minute-long revoke timer.
after(() => GlobalRegistrator.unregister());

/** Open the panel and wait until it has listed the seasons (or given up). */
async function open(options = {}) {
  openPanel('0.1.0', { site: SITE, pause: async () => {}, ...options });
  const root = document.getElementById('xcontest-backup').shadowRoot;
  const $ = (selector) => root.querySelector(selector);
  await until(() => !$('.lead').textContent.startsWith('Reading'));
  return { root, $, rows: () => [...root.querySelectorAll('li')] };
}

async function until(done, ms = 2000) {
  const end = Date.now() + ms;
  while (!done()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 5));
  }
}

const finished = ($) => () =>
  /^(Done|Stopped)/.test($('.lead').textContent) && !$('.go').dataset.stop;

test('lists every season ticked, the current one marked, and offers plain downloads', async () => {
  serve(account(YEARS));
  const { $, rows } = await open();

  assert.equal($('.lead').textContent, "4 seasons on your account. Untick any you don't want.");
  assert.deepEqual(
    rows().map((li) => li.querySelector('label').textContent),
    ['2026current', '2025', '2024', '2023'],
  );
  assert.ok(rows().every((li) => li.querySelector('input').checked));
  assert.equal($('.go').textContent, 'Download 4 seasons');
  assert.equal($('.alt').hidden, true, 'no folder picker, so no second way');
  assert.match($('footer').textContent, /Unofficial, not affiliated with XContest\./);
  assert.deepEqual(requests, [`${ORIGIN}/world/en/my-flights/`]);
});

test('downloads every ticked season, unticks the finished ones and sums up', async () => {
  serve(account(YEARS, { empty: ['2024'] }));
  const { $, rows } = await open();
  rows()[3].querySelector('input').click(); // untick 2023
  assert.equal($('.go').textContent, 'Download 3 seasons');

  $('.go').click();
  await until(finished($));

  assert.deepEqual(downloads, [`igc.${PILOT}.world2026.zip`, `igc.${PILOT}.world2025.zip`]);
  assert.equal(
    $('.lead').textContent,
    'Done: 2 sent to your downloads, 1 with nothing to export. If your browser blocked some, tick those seasons and click Download again.',
  );
  assert.deepEqual(
    rows().map((li) => li.querySelector('.status').textContent),
    ['sent to downloads, 1 kB', 'sent to downloads, 1 kB', 'nothing to export', ''],
  );
  assert.deepEqual(
    rows().map((li) => li.querySelector('input').checked),
    [false, false, false, false],
    'the three done, and 2023 as the pilot left it',
  );
  assert.ok(!requests.some((url) => url.includes('/2023/')), 'unticked, never asked for');
  assert.equal(document.documentElement.dataset[BUSY], undefined, 'not busy afterwards');
});

test('Also save a copy without personal data saves cleaned seasons beside the originals, with the contributor ID this browser keeps', async () => {
  localStorage.clear();
  serve(account(['2026', '2025'], { zip: () => exportZip() }));
  const { $, rows } = await open();
  assert.equal($('.clean .more').hidden, true, 'the note shows once it is ticked');
  $('.clean input[name="clean"]').click();
  assert.equal($('.clean .more').hidden, false);
  const id = $('.clean .contributor').textContent;
  assert.match(id, /^[0-9a-f]{16}$/);
  assert.equal(localStorage.getItem('xcontest-backup:contributor'), id, 'kept for the next run');

  $('.go').click();
  await until(finished($));
  assert.deepEqual(downloads, [
    `igc.${PILOT}.world2026.zip`,
    'xcontest-2026-clean.zip',
    `igc.${PILOT}.world2025.zip`,
    'xcontest-2025-clean.zip',
  ]);
  for (const li of rows()) {
    assert.match(
      li.querySelector('.status').textContent,
      /^sent to downloads, 2 files, .+; cleaned copy, 2 flights, /,
    );
  }
  assert.equal($('.clean').disabled, false, 'unlocked after the run');

  let copied;
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text) => void (copied = text) },
  });
  $('.copy').click();
  await until(() => copied !== undefined);
  assert.match(copied, /^clean: on$/m);
  assert.ok(!copied.includes(id), 'the ID stays out of the report');
});

test('Also publish on Free Flight Database: needs CC0, then uploads and saves the links', async () => {
  const db = freeFlightDb();
  serve(account(['2026', '2025'], { zip: (y) => exportZip([`${y}-07-01`]) }), { db });
  const { $, rows } = await open();
  assert.equal($('.upload .more').hidden, true);
  $('.upload input[name="upload"]').click();
  assert.equal($('.upload .more').hidden, false);
  assert.match($('.upload .more').textContent, /flights that aren't public on XContest/);
  assert.equal($('.go').textContent, 'Agree to CC0 to upload');
  assert.equal($('.go').disabled, true);

  $('.upload input[name="cc0"]').click();
  assert.equal($('.go').textContent, 'Download 2 seasons, then upload the flights');
  $('.go').click();
  await until(finished($));
  assert.equal(db.files.length, 2);
  assert.ok(downloads.includes('xcontest-2025-free-flight-db.csv'));
  assert.match($('.lead').textContent, /2 flights on Free Flight Database/);
  assert.match(rows()[0].querySelector('.status').textContent, /; 1 uploaded$/);
});

test('a failed upload keeps the season ticked, and the backup goes on', async () => {
  const db = freeFlightDb({ fail: () => new Response('', { status: 503 }) });
  serve(account(['2026', '2025'], { zip: () => exportZip() }), { db });
  const { $, rows } = await open();
  $('.upload input[name="upload"]').click();
  $('.upload input[name="cc0"]').click();
  $('.go').click();
  await until(finished($));
  assert.deepEqual(downloads, [`igc.${PILOT}.world2026.zip`, `igc.${PILOT}.world2025.zip`]);
  assert.ok(rows().every((li) => li.querySelector('input').checked));
  assert.match($('.lead').textContent, /some not uploaded \(still ticked/);
});

test('into a folder, with upload: a season already there is read from it', async () => {
  const db = freeFlightDb();
  serve(account(YEARS, { zip: (y) => exportZip([`${y}-07-01`]) }), { db });
  const files = new Map([[`igc.${PILOT}.world2024.zip`, exportZip(['2024-07-01'])]]);
  window.showDirectoryPicker = async () => fakeFolder('flights', files);
  const { $, rows } = await open();
  $('.upload input[name="upload"]').click();
  $('.upload input[name="cc0"]').click();
  $('.go').click();
  await until(finished($));
  assert.equal(rows()[2].querySelector('.status').textContent, 'already in the folder; 1 uploaded');
  assert.ok(files.has('xcontest-2024-free-flight-db.csv'));
  assert.equal(db.files.length, 4);
});

test('a refusal stops the run, turns the button off and marks the page', async () => {
  const routes = account(YEARS);
  routes[ORIGIN + exportPath('2025')] = (url) => respond(url, 'slow down', { status: 429 });
  serve(routes);
  const { $ } = await open();

  $('.go').click();
  await until(() => $('.lead').dataset.tone === 'error');
  await until(() => !$('.go').dataset.stop);

  assert.match($('.lead').textContent, /HTTP 429.*Nothing more is sent/);
  assert.equal($('.go').disabled, true);
  assert.equal(document.documentElement.dataset[REFUSED], '1');
  assert.equal(requests.at(-1), ORIGIN + exportPath('2025'), 'nothing after the 429');
});

test('a double-click on Download starts one run, not a run and a Stop', async () => {
  serve(account(YEARS));
  const { $ } = await open();

  $('.go').dispatchEvent(new MouseEvent('click', { detail: 1 }));
  $('.go').dispatchEvent(new MouseEvent('click', { detail: 2 }));
  await until(finished($));

  assert.match($('.lead').textContent, /^Done: 4 sent/);
  assert.equal(requests.length, 1 + 4 * 2, 'my-flights, then one page and one export a season');
});

test('Stop sends nothing more, and the next click fetches only the rest', async () => {
  serve(account(YEARS));
  let pauses = 0;
  let stopNow;
  const { $, rows } = await open({
    // Hold the third request (2025's page) until the test has pressed Stop.
    pause: () => (++pauses === 3 ? new Promise((r) => (stopNow = r)) : Promise.resolve()),
  });

  $('.go').click();
  await until(() => stopNow);
  $('.go').click();
  assert.equal($('.go').textContent, 'Stopping…');
  stopNow();
  await until(finished($));

  assert.equal($('.lead').textContent, 'Stopped. Click Download to fetch the rest.');
  assert.equal(rows()[1].querySelector('.status').textContent, 'stopped');
  assert.equal(requests.length, 3, 'my-flights and 2026, nothing for 2025');
  assert.equal($('.go').textContent, 'Download 3 seasons');
});

test('into a folder: a closed season already there is skipped', async () => {
  serve(account(YEARS));
  const files = new Map([[`igc.${PILOT}.world2024.zip`, new Uint8Array([1])]]);
  const folder = fakeFolder('flights', files);
  window.showDirectoryPicker = async () => folder;
  const { $, rows } = await open();
  assert.equal($('.go').textContent, 'Choose a folder and download 4 seasons');
  assert.equal($('.alt').hidden, false);

  $('.go').click();
  await until(finished($));

  assert.equal(rows()[2].querySelector('.status').textContent, 'already in the folder');
  assert.ok(!requests.some((url) => url.includes('/2024/')));
  assert.deepEqual([...files.keys()].sort(), [
    `igc.${PILOT}.world2023.zip`,
    `igc.${PILOT}.world2024.zip`,
    `igc.${PILOT}.world2025.zip`,
    `igc.${PILOT}.world2026.zip`,
  ]);
  assert.equal($('.lead').textContent, 'Done: 3 saved to flights, 1 already there.');
  assert.equal($('.go').textContent, 'Tick a season to download');
});

test('a newer release links to the install page; the same one says nothing', async () => {
  serve(account(YEARS), { latest: '0.2.0' });
  let { $ } = await open();
  await until(() => !$('.update').hidden);
  assert.equal($('.update').textContent, 'Version 0.2.0 is out: get the new bookmark');
  assert.equal($('.update').getAttribute('href'), SITE);

  serve(account(YEARS));
  ({ $ } = await open());
  await new Promise((r) => setTimeout(r, 20));
  assert.equal($('.update').hidden, true);
});

/** An in-memory folder shaped like save.ts's Folder; `files` holds what was written. */
function fakeFolder(name, files) {
  return {
    name,
    async *values() {
      for (const [file, bytes] of files) {
        yield { kind: 'file', name: file, getFile: async () => fileOf(bytes) };
      }
    },
    async getFileHandle(file, options) {
      if (!files.has(file) && !options?.create) throw new DOMException('', 'NotFoundError');
      if (!files.has(file)) files.set(file, new Uint8Array());
      return {
        getFile: async () => ({ arrayBuffer: async () => files.get(file).slice().buffer }),
        createWritable: async () => ({
          write: async (bytes) => void files.set(file, bytes),
          close: async () => {},
          abort: async () => {},
        }),
      };
    },
    async removeEntry(file) {
      files.delete(file);
    },
  };
}

/** Written well after every fixture season closed. */
const fileOf = (bytes) => ({ size: bytes.length, lastModified: Date.UTC(2026, 11, 1) });
