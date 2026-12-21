// The bookmark, backup.js and the install page, as scripts/build.mjs makes them.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

import { PAGES, buildSite, render } from '../scripts/build.mjs';

const site = await buildSite({ version: '9.8.7' });
const backup = site.files.get('v/9.8.7/backup.js');

/** Run `code` against a fake page on `hostname`; returns its alerts and the scripts it added. */
function runOn(hostname, code, dataset = {}) {
  const alerts = [];
  const added = [];
  vm.runInNewContext(code, {
    location: { hostname, origin: `https://${hostname}` },
    alert: (m) => alerts.push(m),
    document: {
      documentElement: { dataset },
      createElement: () => ({}),
      head: { append: (el) => added.push(el) },
    },
  });
  return { alerts, added };
}

test('bookmark: a short loader that pins backup.js by its SHA-384', () => {
  assert.ok(site.bookmark.startsWith('javascript:'));
  assert.equal(decodeURIComponent(site.bookmark.slice('javascript:'.length)), site.loader);
  assert.ok(site.bookmark.length < 2000, `${site.bookmark.length} bytes`);

  const { alerts, added } = runOn('www.xcontest.org', site.loader);
  assert.deepEqual(alerts, []);
  assert.equal(added.length, 1);
  assert.equal(added[0].src, `${PAGES}v/9.8.7/backup.js`);
  assert.equal(added[0].crossOrigin, 'anonymous');
  const digest = createHash('sha384').update(backup).digest('base64');
  assert.equal(added[0].integrity, `sha384-${digest}`);
});

test('bookmark: off xcontest.org it loads nothing and says where to go', () => {
  const { alerts, added } = runOn('example.org', site.loader);
  assert.deepEqual(added, []);
  assert.deepEqual(alerts, [
    'Backup for XContest: open xcontest.org, log in, then click the bookmark again.',
  ]);
});

test("localhost: only the fixture server's build runs there", async () => {
  assert.match(runOn('localhost', site.loader).alerts[0] ?? '', /open xcontest\.org/);
  assert.match(runOn('localhost', backup).alerts[0] ?? '', /open xcontest\.org/);

  const local = await buildSite({
    version: '9.8.7',
    base: 'http://localhost:8787/site/',
    local: true,
  });
  const { alerts, added } = runOn('localhost', local.loader);
  assert.deepEqual(alerts, []);
  assert.equal(added[0].src, 'http://localhost:8787/site/v/9.8.7/backup.js');
});

test('backup.js: off xcontest.org, or while another click runs, it only alerts', () => {
  assert.match(runOn('evil.example', backup).alerts[0], /open xcontest\.org/);
  assert.match(
    runOn('www.xcontest.org', backup, { xcontestBackupBusy: '1' }).alerts[0],
    /still talking to XContest/,
  );
  assert.match(
    runOn('www.xcontest.org', backup, { xcontestBackupRefused: '1' }).alerts[0],
    /refused a request/,
  );
});

test('build: the same source gives the same bytes, so a hash stays valid', async () => {
  const again = await buildSite({ version: '9.8.7' });
  assert.equal(again.integrity, site.integrity);
  assert.equal(again.bookmark, site.bookmark);
});

test('install page: the bookmark, the version, the hash and the not-affiliated line', () => {
  const page = site.files.get('index.html');
  assert.ok(page.includes(`href="${site.bookmark.replaceAll("'", '&#39;')}"`));
  assert.ok(page.includes(site.integrity));
  assert.match(page, /Version 9\.8\.7\./);
  assert.match(page, /not made by, affiliated with or endorsed by XContest/);
  assert.doesNotMatch(page, /\{\{|ff7901/i, 'every placeholder filled, no XContest orange');
});

test('install page in German: the same bookmark, version and hash, and the not-affiliated line', () => {
  const page = site.files.get('de/index.html');
  assert.match(page, /<html lang="de">/);
  assert.ok(page.includes(`href="${site.bookmark.replaceAll("'", '&#39;')}"`));
  assert.ok(page.includes(site.integrity));
  assert.match(page, /Version 9\.8\.7\./);
  assert.match(page, /nicht von XContest gemacht, nicht mit XContest verbunden/);
  assert.doesNotMatch(page, /\{\{|ff7901/i, 'every placeholder filled, no XContest orange');
});

test('install pages: each links the other and the shared stylesheet', () => {
  const en = site.files.get('index.html');
  const de = site.files.get('de/index.html');
  assert.match(en, /<a href="de\/" hreflang="de" lang="de">Deutsch<\/a>/);
  assert.match(de, /<a href="\.\.\/" hreflang="en" lang="en">English<\/a>/);
  assert.match(en, /<link rel="stylesheet" href="style\.css" \/>/);
  assert.match(de, /<link rel="stylesheet" href="\.\.\/style\.css" \/>/);
  assert.match(site.files.get('style.css'), /--accent:/);
  assert.doesNotMatch(en, /lang="de">(?!Deutsch)/, 'no German left on the English page');
});

test('install pages: hreflang alternates name both pages by their absolute URL', () => {
  for (const page of [site.files.get('index.html'), site.files.get('de/index.html')]) {
    assert.ok(page.includes(`<link rel="alternate" hreflang="en" href="${PAGES}" />`));
    assert.ok(page.includes(`<link rel="alternate" hreflang="de" href="${PAGES}de/" />`));
  }
});

test('latest.json: the version this site was built for, and backup.js asks the same site', () => {
  assert.deepEqual(JSON.parse(site.files.get('latest.json')), { version: '9.8.7' });
  assert.ok(backup.includes(JSON.stringify(PAGES)), 'the install page is the update link');
});

test('render: a placeholder without a value fails the build', () => {
  assert.equal(render('<a href="{{A}}">', { A: 'x"y' }), '<a href="x&#34;y">');
  assert.throws(() => render('{{MISSING}}', {}), /no value for \{\{MISSING\}\}/);
});

test('CLI bundle: one CommonJS file with the version in it, named per OS', async () => {
  const { binaryName, bundleCli } = await import('../scripts/build-cli.mjs');
  const code = await bundleCli('9.8.7');
  assert.doesNotMatch(code, /^\s*(import|export)\s/m, 'CommonJS, as Node 24 SEA needs');
  assert.doesNotMatch(code, /__VERSION__/);
  assert.match(code, /"9\.8\.7"/);
  assert.equal(binaryName('linux', 'x64'), 'xcontest-backup-linux-x64');
  assert.equal(binaryName('darwin', 'arm64'), 'xcontest-backup-macos-arm64');
  assert.equal(binaryName('win32', 'x64'), 'xcontest-backup-windows-x64.exe');
});
