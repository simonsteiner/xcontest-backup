// The CLI's login window: finding a browser, starting it, and reading what it reports.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  bare,
  browserCandidates,
  cookieHeader,
  cookiesFor,
  launchArgs,
  parseActivePort,
} from '../src/cli/chrome.ts';

test('browserCandidates: Chrome first, then Edge, Brave, Chromium, per OS', () => {
  const linux = browserCandidates('linux', { PATH: '/usr/local/bin:/usr/bin' });
  assert.deepEqual(linux.slice(0, 3), [
    '/usr/local/bin/google-chrome',
    '/usr/bin/google-chrome',
    '/usr/local/bin/google-chrome-stable',
  ]);
  assert.ok(linux.includes('/usr/bin/chromium'));

  const mac = browserCandidates('darwin', {});
  assert.equal(mac[0], '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');

  const win = browserCandidates('win32', {
    PROGRAMFILES: 'C:\\Program Files',
    LOCALAPPDATA: 'C:\\Users\\examplePilot\\AppData\\Local',
  });
  assert.deepEqual(win.slice(0, 2), [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Users\\examplePilot\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  ]);
  assert.ok(win.some((p) => p.endsWith('msedge.exe')));
});

test('browserCandidates: XCONTEST_BROWSER wins', () => {
  assert.deepEqual(browserCandidates('linux', { XCONTEST_BROWSER: '/opt/b', PATH: '/usr/bin' }), [
    '/opt/b',
  ]);
});

test('launchArgs: own profile, a free debugging port, and nothing that marks it automated', () => {
  const args = launchArgs('/tmp/p', 'https://www.xcontest.org/world/en/my-flights/');
  assert.deepEqual(args, [
    '--user-data-dir=/tmp/p',
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    'https://www.xcontest.org/world/en/my-flights/',
  ]);
  assert.ok(!args.some((a) => /automation|headless|webdriver/.test(a)));
});

test('parseActivePort: port and browser path, or nothing while it is half written', () => {
  assert.deepEqual(parseActivePort('39811\n/devtools/browser/0b5e-fixture\n'), {
    port: 39811,
    path: '/devtools/browser/0b5e-fixture',
  });
  assert.deepEqual(parseActivePort('39811\r\n/devtools/browser/x'), {
    port: 39811,
    path: '/devtools/browser/x',
  });
  assert.equal(parseActivePort(''), undefined);
  assert.equal(parseActivePort('39811'), undefined);
  assert.equal(parseActivePort('0\n/devtools/browser/x'), undefined);
});

test('bare: no query or fragment, where an export token would sit', () => {
  assert.equal(
    bare('https://www.xcontest.org/util/export/igc/?token=eyJ.x.y#top'),
    'https://www.xcontest.org/util/export/igc/',
  );
  assert.equal(bare('about:blank'), 'about:blank');
});

test('cookiesFor: the host and its parent domains, not look-alikes', () => {
  const cookies = [
    { name: 'a', value: '1', domain: '.xcontest.org' },
    { name: 'b', value: '2', domain: 'www.xcontest.org' },
    { name: 'c', value: '3', domain: 'notxcontest.org' },
    { name: 'd', value: '4', domain: '.google.com' },
  ];
  assert.deepEqual(
    cookiesFor(cookies, 'www.xcontest.org').map((c) => c.name),
    ['a', 'b'],
  );
  assert.equal(cookieHeader(cookiesFor(cookies, 'www.xcontest.org')), 'a=1; b=2');
});
