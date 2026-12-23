// The CLI, run whole against the fixture account with a fetch that wants the
// session cookie, a temporary config folder and a temporary --out folder.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { parse } from '../src/cli/args.ts';
import { unzipSync } from 'fflate';

import { contributorId } from '../src/cli/contributor.ts';
import { saveInto } from '../src/cli/folder.ts';
import { myFlights, run } from '../src/cli/main.ts';
import {
  configDir,
  deleteSession,
  loadSession,
  saveSession,
  sessionFromPaste,
} from '../src/cli/session.ts';
import {
  ORIGIN,
  PILOT,
  account,
  exportPath,
  myFlightsPage,
  respond,
  seasonPath,
  zipBytes,
} from './fixtures.mjs';
import { exportZip } from './igc-fixtures.mjs';

const YEARS = ['2026', '2025', '2024'];
const COOKIE = 'xc_session=fixture-session-id';
const UA = 'Mozilla/5.0 (fixture) Chrome/158.0';
const CURL = `curl 'https://www.xcontest.org/world/en/my-flights/' \\
  -H 'accept: text/html' \\
  -b '${COOKIE}' \\
  -H 'user-agent: ${UA}'`;

/** A fetch that serves `routes` to the fixture cookie only, and 401 to anything else. */
function server(routes) {
  const asked = [];
  const fetch = async (url, init = {}) => {
    if (init.signal?.aborted) throw new DOMException('aborted', 'AbortError');
    asked.push({ url, headers: init.headers });
    if (init.headers?.cookie !== COOKIE) return respond(url, 'log in', { status: 401 });
    const route = routes[url];
    return route ? route(url) : respond(url, 'not found', { status: 404 });
  };
  return { fetch, asked };
}

/** Run the CLI with `argv`; a saved session unless `session: false`. */
async function cli(argv, { routes = account(YEARS), session = true, paste, out } = {}) {
  const config = await mkdtemp(join(tmpdir(), 'xcb-config-'));
  const cwd = out ?? (await mkdtemp(join(tmpdir(), 'xcb-out-')));
  if (session) await saveSession(config, { cookie: COOKIE, userAgent: UA, saved: '' });
  const { fetch, asked } = server(routes);
  const stdout = [];
  const stderr = [];
  const code = await run({
    argv,
    env: { XCONTEST_BACKUP_CONFIG: config },
    platform: process.platform,
    home: '/nonexistent',
    cwd,
    version: '9.8.7',
    fetch,
    out: (line) => stdout.push(line),
    err: (line) => stderr.push(line),
    interactive: paste !== undefined,
    readPaste: async () => paste ?? '',
    pause: async () => {},
  });
  return { code, stdout: stdout.join('\n'), stderr: stderr.join('\n'), asked, config, cwd };
}

test('download: every season into the folder, with the cookie and the browser User-Agent', async () => {
  const { code, stdout, asked, cwd } = await cli([]);
  assert.equal(code, 0);
  assert.deepEqual((await readdir(cwd)).sort(), [
    `igc.${PILOT}.world2024.zip`,
    `igc.${PILOT}.world2025.zip`,
    `igc.${PILOT}.world2026.zip`,
  ]);
  assert.match(stdout, /^3 of 3 seasons, into /m);
  assert.match(stdout, new RegExp(`^2025  saved igc\\.${PILOT}\\.world2025\\.zip, 1 kB$`, 'm'));
  assert.match(stdout, /^Done: 3 saved\.$/m);
  assert.ok(asked.every((a) => a.headers['user-agent'] === UA));
  assert.equal(asked.length, 1 + 3 * 2, 'my-flights, then a page and an export a season');
  assert.deepEqual(
    new Uint8Array(await readFile(join(cwd, `igc.${PILOT}.world2025.zip`))),
    zipBytes(),
    'the export as XContest sent it',
  );
});

test('download: the session goes to XContest only, whatever link the page has', async () => {
  const routes = account(YEARS);
  const exportHref = `https://other.example${exportPath('2025')}`;
  routes[ORIGIN + seasonPath('2025', '2026')] = (url) =>
    respond(url, myFlightsPage({ years: YEARS, shown: '2025', exportHref }));
  const { code, stderr, asked } = await cli([], { routes });
  assert.equal(code, 1);
  assert.match(stderr, /the session is not sent to other\.example/);
  assert.ok(asked.every((a) => a.url.startsWith(ORIGIN)));
});

test('download: a second run skips past seasons already there and fetches the current one', async () => {
  const first = await cli([]);
  const { code, stdout, asked } = await cli([], { out: first.cwd });
  assert.equal(code, 0);
  assert.match(stdout, /^2025  already there: /m);
  assert.match(stdout, /^Done: 1 saved, 2 already there\.$/m);
  assert.equal(asked.length, 1 + 2, 'my-flights, then 2026 only');
});

test('download: --year and --out pick the seasons and the folder', async () => {
  const base = await mkdtemp(join(tmpdir(), 'xcb-out-'));
  const { code, cwd } = await cli(['--year', '2025', '--out', 'flights'], { out: base });
  assert.equal(code, 0);
  assert.deepEqual(await readdir(join(cwd, 'flights')), [`igc.${PILOT}.world2025.zip`]);
});

test('download: a season the account lacks is a usage error, before any download', async () => {
  const { code, stderr, asked } = await cli(['--year', '2019']);
  assert.equal(code, 2);
  assert.match(stderr, /no season 2019; this account has 2026, 2025, 2024/);
  assert.equal(asked.length, 1);
});

test('download: a refusal stops it, and nothing more is sent', async () => {
  const routes = account(YEARS);
  routes[ORIGIN + exportPath('2025')] = (url) => respond(url, 'slow down', { status: 429 });
  const { code, stderr, asked } = await cli([], { routes });
  assert.equal(code, 1);
  assert.match(stderr, /HTTP 429.*Nothing more was sent; try again later\./);
  assert.equal(asked.at(-1).url, ORIGIN + exportPath('2025'));
});

test('download: an expired session says to paste a fresh one', async () => {
  const config = await mkdtemp(join(tmpdir(), 'xcb-config-'));
  await saveSession(config, { cookie: 'xc_session=expired', userAgent: UA, saved: '' });
  const { fetch } = server(account(YEARS));
  const stderr = [];
  const code = await run({
    argv: [],
    env: { XCONTEST_BACKUP_CONFIG: config },
    platform: process.platform,
    home: '/nonexistent',
    cwd: await mkdtemp(join(tmpdir(), 'xcb-out-')),
    version: '9.8.7',
    fetch,
    out: () => {},
    err: (line) => stderr.push(line),
    interactive: false,
    readPaste: async () => '',
  });
  assert.equal(code, 1);
  assert.match(stderr.join('\n'), /not logged in.*xcontest-backup session/);
});

test('download: without a session, a script is told what to run; a person is asked to paste', async () => {
  const script = await cli([], { session: false });
  assert.equal(script.code, 1);
  assert.match(script.stderr, /no saved session; run `xcontest-backup session` first/);
  assert.equal(script.asked.length, 0);

  const person = await cli([], { session: false, paste: CURL });
  assert.equal(person.code, 0);
  assert.match(person.stdout, /Copy as cURL/);
  assert.match(person.stdout, /^Session saved to /m);
  assert.equal((await loadSession(person.config))?.cookie, COOKIE);
});

test('session: checks the paste against my-flights before saving it; logout deletes it', async () => {
  const { code, stdout, config } = await cli(['session'], { session: false, paste: CURL });
  assert.equal(code, 0);
  assert.match(stdout, /^Logged in: 3 seasons on your account\. Saved to /m);
  assert.deepEqual(await loadSession(config), {
    cookie: COOKIE,
    userAgent: UA,
    saved: (await loadSession(config)).saved,
  });

  const wrong = await cli(['session'], {
    session: false,
    paste: CURL.replace(COOKIE, 'xc_session=other'),
  });
  assert.equal(wrong.code, 1);
  assert.equal(await loadSession(wrong.config), undefined, 'a session that fails is not saved');

  assert.equal(await deleteSession(config), true);
  assert.equal(await loadSession(config), undefined);
});

test('probe: the report, with no pilot name or token in it', async () => {
  const { code, stdout } = await cli(['probe']);
  assert.equal(code, 0);
  assert.match(stdout, /^seasons \(3\):$/m);
  assert.match(stdout, /token=<token>/);
  assert.ok(!stdout.includes(PILOT));
  assert.ok(!stdout.includes('fixture-signature'));
});

test('a stop in the middle leaves no half-written file that would pass for a season', async () => {
  const stop = new AbortController();
  const routes = account(YEARS);
  routes[ORIGIN + exportPath('2025')] = () => {
    stop.abort();
    return Promise.reject(new DOMException('aborted', 'AbortError'));
  };
  const config = await mkdtemp(join(tmpdir(), 'xcb-config-'));
  await saveSession(config, { cookie: COOKIE, userAgent: UA, saved: '' });
  const cwd = await mkdtemp(join(tmpdir(), 'xcb-out-'));
  const stderr = [];
  const code = await run({
    argv: [],
    env: { XCONTEST_BACKUP_CONFIG: config },
    platform: process.platform,
    home: '/nonexistent',
    cwd,
    version: '9.8.7',
    fetch: server(routes).fetch,
    out: () => {},
    err: (line) => stderr.push(line),
    interactive: false,
    readPaste: async () => '',
    signal: stop.signal,
    pause: async () => {},
  });
  assert.equal(code, 130);
  assert.match(stderr.join('\n'), /^Stopped\. Run it again to fetch the rest\.$/m);
  assert.deepEqual(await readdir(cwd), [`igc.${PILOT}.world2026.zip`]);
});

test('saveInto: a write that fails leaves neither the file nor its .part', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'xcb-out-'));
  // A folder where the ZIP should go: the write succeeds, the rename onto it fails.
  await mkdir(join(dir, 'season.zip', 'in-the-way'), { recursive: true });
  await assert.rejects(saveInto(dir)('season.zip', zipBytes()));
  assert.deepEqual(await readdir(dir), ['season.zip']);
  assert.deepEqual(await readdir(join(dir, 'season.zip')), ['in-the-way']);
});

test('sessionFromPaste: the cookie and User-Agent of a copy to xcontest.org, nothing else', () => {
  const now = new Date('2026-12-20T10:00:00Z');
  assert.deepEqual(sessionFromPaste(CURL, now), {
    cookie: COOKIE,
    userAgent: UA,
    saved: '2026-12-20T10:00:00.000Z',
  });
  assert.throws(
    () => sessionFromPaste(CURL.replace('www.xcontest.org', 'example.org')),
    /went to example\.org/,
  );
  assert.throws(() => sessionFromPaste("curl 'https://www.xcontest.org/'"), /no cookie/);
  assert.equal(
    sessionFromPaste('curl ^"https://www.xcontest.org/world/^" ^\n -b ^"a=b^"').cookie,
    'a=b',
  );
  assert.equal(sessionFromPaste(COOKIE).cookie, COOKIE, 'a bare cookie names no host');
});

test('sessionFromPaste: a copy to another host is refused wherever its address sits', () => {
  for (const paste of [
    "curl -X GET 'https://evil.example/' -b 'a=b'",
    "curl --location 'https://evil.example/' -H 'cookie: a=b'",
    "curl $'https://evil.example/' -b 'a=b'",
    "curl -H 'origin: https://www.xcontest.org' 'https://evil.example/' -b 'a=b'",
  ]) {
    assert.throws(() => sessionFromPaste(paste), /went to evil\.example/, paste);
  }
  assert.throws(() => sessionFromPaste("curl -b 'a=b'"), /names no address/);
  assert.equal(
    sessionFromPaste(
      "curl 'https://www.xcontest.org/' -H 'referer: https://www.google.com/' -b 'a=b'",
    ).cookie,
    'a=b',
    'an address inside a header is not where the request went',
  );
});

test('sessionFromPaste: a cookie cut short by the terminal is refused without showing it', () => {
  const cut = `curl 'https://www.xcontest.org/' -b 'xc_session=SECRET; cf=xx\n  -H 'user-agent: ${UA}'`;
  assert.throws(
    () => sessionFromPaste(cut),
    (err) => /line break/.test(err.message) && !err.message.includes('SECRET'),
  );
});

test(
  'saveSession: readable by the pilot only',
  { skip: process.platform === 'win32' },
  async () => {
    const dir = join(await mkdtemp(join(tmpdir(), 'xcb-config-')), 'nested');
    const path = await saveSession(dir, { cookie: COOKIE, userAgent: undefined, saved: '' });
    assert.equal((await stat(path)).mode & 0o777, 0o600);
    assert.equal((await stat(dir)).mode & 0o777, 0o700);
    assert.equal(JSON.parse(await readFile(path, 'utf8')).cookie, COOKIE);
    await writeFile(path, '{"cookie":""}');
    assert.equal(await loadSession(dir), undefined, 'an empty cookie is no session');
  },
);

test('configDir: the per-user config folder of each OS', () => {
  assert.equal(configDir('linux', {}, '/home/p'), '/home/p/.config/xcontest-backup');
  assert.equal(configDir('linux', { XDG_CONFIG_HOME: '/x' }, '/home/p'), '/x/xcontest-backup');
  assert.equal(
    configDir('darwin', {}, '/Users/p'),
    '/Users/p/Library/Application Support/xcontest-backup',
  );
  assert.equal(
    configDir('win32', { APPDATA: 'C:\\Users\\p\\AppData\\Roaming' }, 'C:\\Users\\p'),
    'C:\\Users\\p\\AppData\\Roaming\\xcontest-backup',
  );
  assert.equal(configDir('linux', { XCONTEST_BACKUP_CONFIG: '/c' }, '/home/p'), '/c');
});

test('parse: commands, --year in either form, and what is wrong', () => {
  assert.deepEqual(parse([]), {
    command: 'download',
    years: [],
    out: undefined,
    clean: false,
    upload: false,
  });
  assert.deepEqual(parse(['--year', '2024,2025', '--year', '2026', '--out', 'x']), {
    command: 'download',
    years: ['2024', '2025', '2026'],
    out: 'x',
    clean: false,
    upload: false,
  });
  assert.equal(parse(['logout']).command, 'logout');
  assert.equal(parse(['-v']).command, 'version');
  assert.match(parse(['--year', '25']).error, /not "25"/);
  assert.match(parse(['frobnicate']).error, /no command "frobnicate"/);
  assert.match(parse(['--colour']).error, /--colour/);
});

test('parse: --clean, and nothing more to choose', () => {
  assert.equal(parse(['--clean']).clean, true);
  assert.match(parse(['--clean-radius', '500']).error, /--clean-radius/);
});

test('download --clean: cleaned seasons, said to be pseudonymous, with one contributor ID', async () => {
  const routes = account(YEARS, { zip: () => exportZip() });
  const { code, stdout, cwd, config } = await cli(['--clean', '--year', '2025'], { routes });
  assert.equal(code, 0);
  assert.match(stdout, /pseudonymous, not anonymous/);
  assert.match(
    stdout,
    new RegExp(
      `^2025  saved igc\\.${PILOT}\\.world2025\\.zip, 2 files, .+; xcontest-2025-clean\\.zip, 2 flights, `,
      'm',
    ),
  );
  assert.deepEqual((await readdir(cwd)).sort(), [
    `igc.${PILOT}.world2025.zip`,
    'xcontest-2025-clean.zip',
  ]);
  const files = unzipSync(await readFile(join(cwd, 'xcontest-2025-clean.zip')));
  for (const file of Object.values(files)) {
    assert.ok(!new TextDecoder().decode(file).includes(PILOT));
  }
  const id = (await readFile(join(config, 'contributor-id'), 'utf8')).trim();
  assert.match(stdout, new RegExp(`Contributor ID ${id}`));
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']));
  assert.equal(manifest.contributor, id);
  assert.match(manifest.tool, /^xcontest-backup /);
  if (process.platform !== 'win32') {
    assert.equal((await stat(join(config, 'contributor-id'))).mode & 0o777, 0o600);
  }
});

test('contributorId: made once, then the same on every run; a damaged file gets a new one', async () => {
  const dir = join(await mkdtemp(join(tmpdir(), 'xcb-config-')), 'new');
  const id = await contributorId(dir);
  assert.match(id, /^[0-9a-f]{16}$/);
  assert.equal(await contributorId(dir), id);
  await writeFile(join(dir, 'contributor-id'), 'not an id\n');
  assert.notEqual(await contributorId(dir), id);
});

test('myFlights: XContest, or the fixture server on localhost and nowhere else', () => {
  assert.equal(myFlights({}), 'https://www.xcontest.org/world/en/my-flights/');
  assert.equal(
    myFlights({ XCONTEST_BACKUP_FIXTURES: 'http://localhost:8787' }),
    'http://localhost:8787/world/en/my-flights/',
  );
  assert.throws(() => myFlights({ XCONTEST_BACKUP_FIXTURES: 'https://evil.example' }), /localhost/);
});
