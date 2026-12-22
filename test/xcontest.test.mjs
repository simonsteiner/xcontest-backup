import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  allIgc,
  DEFAULT_NAME,
  exportLink,
  exportLinks,
  exportName,
  filename,
  flightLogin,
  flightTime,
  isCurrentSeason,
  seasonClosed,
  isZip,
  sanitize,
  seasonLinks,
  wentToLogin,
} from '../src/core/xcontest.ts';
import { PILOT, exportPath, seasonPicker, zipBytes } from './fixtures.mjs';

const BASE = 'https://www.xcontest.org/world/en/my-flights/';

test('exportLinks: the season export outranks a single flight track', () => {
  const html = `
    <a href="/world/en/flights/detail:${PILOT}/1.8.2026/09:28">IGC</a>
    <a href="${exportPath('2026')}">IGC</a>
    <a href="/world/en/rules/">Rules</a>`;

  const links = exportLinks(html, BASE);
  assert.equal(links.length, 2);
  assert.equal(links[0].href, `https://www.xcontest.org${exportPath('2026')}`);
  assert.equal(links[0].text, 'IGC');
});

test('exportLinks: a ZIP link still outranks one named only IGC', () => {
  const html = `<a href="${exportPath('2026')}">IGC</a>
    <a href="/util/igc-zip/season:2026">download all flights (IGC, zip)</a>`;
  assert.equal(
    exportLinks(html, BASE)[0].href,
    'https://www.xcontest.org/util/igc-zip/season:2026',
  );
});

test('exportLink: never an ALL IGC, beside the plain IGC in either order or alone', () => {
  const igc = `<a href="/util/export/igc/?token=a">IGC</a>`;
  const all = `<a href="/util/export/igc/?token=b&amp;all=1">ALL IGC</a>`;
  for (const html of [`${igc} | ${all}`, `${all} | ${igc}`]) {
    assert.equal(exportLink(html, BASE)?.text, 'IGC');
  }
  assert.equal(exportLink(all, BASE), undefined);
});

test('exportLinks: resolves relative hrefs and decodes entities', () => {
  const html = `<a href="?do=igcZip&amp;year=2026" title="IGC archive">export</a>`;
  assert.equal(exportLinks(html, BASE)[0].href, `${BASE}?do=igcZip&year=2026`);
});

test('exportLinks: ignores links that are not about tracks', () => {
  const html = `<a href="#top">top</a><a href="javascript:void(0)">igc</a><a href="/world/en/">home</a>`;
  assert.deepEqual(exportLinks(html, BASE), []);
});

test('seasonLinks: reads every season off the year picker', () => {
  const seasons = seasonLinks(seasonPicker(['2026', '2025', '2024', '2021'], '2026'), BASE);

  assert.deepEqual(
    seasons.map((s) => s.year),
    ['2026', '2025', '2024', '2021'],
  );
  // The current season is the one with no year in its path.
  assert.equal(seasons[0].href, 'https://www.xcontest.org/world/en/my-flights/');
  assert.equal(seasons[0].selected, true);
  assert.equal(seasons[1].href, 'https://www.xcontest.org/2025/world/en/my-flights/');
  assert.equal(seasons[1].selected, false);
});

test('seasonLinks: marks the season the page is showing', () => {
  const seasons = seasonLinks(seasonPicker(['2026', '2025'], '2025'), BASE);
  assert.deepEqual(
    seasons.map((s) => s.selected),
    [false, true],
  );
});

test('seasonLinks: aria-selected and data-selected are not selected', () => {
  const html = `<select>
    <option value="/world/en/my-flights/" aria-selected="false">2026</option>
    <option value="/2025/world/en/my-flights/" data-selected>2025</option>
  </select>`;
  assert.deepEqual(
    seasonLinks(html, BASE).map((s) => s.selected),
    [false, false],
  );
});

test('seasonLinks: ignores options that are not seasons, and duplicates', () => {
  const html = `<select><option value="/world/en/flights/">All flights</option>
    <option value="">pick one</option><option>no value</option>
    <option data-value="/2020/world/en/my-flights/">no real value</option></select>
    <select><option value="/2025/world/en/my-flights/">2025</option>
    <option value="/2025/world/en/my-flights/">2025 again</option></select>`;
  assert.deepEqual(
    seasonLinks(html, BASE).map((s) => s.year),
    ['2025'],
  );
});

test('wentToLogin: the login and registration forms, not my-flights', () => {
  assert.equal(wentToLogin(BASE), false);
  assert.equal(wentToLogin('https://www.xcontest.org/world/en/login/'), true);
  assert.equal(wentToLogin('https://www.xcontest.org/registration/'), true);
});

test('isZip: checks the local file header magic', () => {
  assert.equal(isZip(zipBytes()), true);
  assert.equal(isZip(new TextEncoder().encode('<!DOCTYPE html>')), false);
  assert.equal(isZip(new Uint8Array()), false);
});

test('filename: prefers the name the server chose', () => {
  const url = `https://www.xcontest.org${exportPath('2026')}`;
  const name = `igc.${PILOT}.world2026.zip`;
  assert.equal(filename(`attachment; filename="${name}"`, url), name);
  assert.equal(filename(`attachment; filename*=UTF-8''${name}`, url), name);
});

test('filename: malformed percent-encoding falls back to the plain name', () => {
  const disposition = `attachment; filename*=UTF-8''bad%E0%A4%A.zip; filename="plain.zip"`;
  assert.equal(filename(disposition, 'https://x.org/'), 'plain.zip');
});

test('filename: falls back to the URL, then to a default', () => {
  assert.equal(filename(null, 'https://x.org/a/igc.me.world2026.zip'), 'igc.me.world2026.zip');
  assert.equal(filename(null, 'https://x.org/util/export/igc/?token=abc'), DEFAULT_NAME);
  assert.equal(filename(undefined, 'not a url'), DEFAULT_NAME);
  assert.equal(
    filename(null, 'https://x.org/util/export/igc/?token=abc', 'xcontest-2025.zip'),
    'xcontest-2025.zip',
  );
});

test('filename: a remote server does not get to pick the path', () => {
  assert.equal(
    filename('attachment; filename="../../.ssh/id_ed25519"', 'https://x.org/a.zip'),
    'id_ed25519',
  );
  assert.equal(sanitize('/etc/passwd'), 'passwd');
  assert.equal(sanitize('C:\\Windows\\win.ini'), 'win.ini');
  assert.equal(sanitize('..'), DEFAULT_NAME);
  assert.equal(sanitize('a b?.zip'), 'a_b_.zip');
});

test('exportLink: a flight detail link is never the season export', () => {
  const detail = `<a href="/world/en/flights/detail:${PILOT}/1.8.2026/09:28">download IGC</a>`;
  assert.equal(exportLink(detail, BASE), undefined);
  const both = `${detail}<a href="${exportPath('2026')}">IGC</a>`;
  assert.equal(exportLink(both, BASE)?.href, `https://www.xcontest.org${exportPath('2026')}`);
});

test('flightTime: the date and time in the name of an export entry, or nothing', () => {
  assert.deepEqual(flightTime(`${PILOT}.2026-05-01.12-30-00.igc`), {
    date: '2026-05-01',
    time: '12-30-00',
  });
  assert.equal(flightTime(`${PILOT}.2026-05-01.igc`), undefined);
  assert.equal(flightTime('track.igc'), undefined);
});

test('exportName: season and pilot of a saved export, by the names we and XContest give', () => {
  assert.deepEqual(exportName(`igc.${PILOT}.world2025.zip`), {
    year: '2025',
    pilot: PILOT,
    clean: false,
  });
  assert.deepEqual(exportName('IGC.example.Pilot.World2024.ZIP'), {
    year: '2024',
    pilot: 'example.Pilot',
    clean: false,
  });
  assert.deepEqual(exportName('xcontest-2023.zip'), {
    year: '2023',
    pilot: undefined,
    clean: false,
  });
  assert.deepEqual(exportName('xcontest-2023-clean.zip'), {
    year: '2023',
    pilot: undefined,
    clean: true,
  });
  assert.equal(exportName('igc.x.cz2025.zip'), undefined, 'another league is not this export');
  assert.equal(exportName('holiday-2025.zip'), undefined);
  assert.equal(exportName(DEFAULT_NAME), undefined);
});

test('isCurrentSeason: no year in the path, whatever the page showed', () => {
  const [current, past] = seasonLinks(seasonPicker(['2026', '2025'], '2025'), BASE);
  assert.equal(isCurrentSeason(current), true);
  assert.equal(isCurrentSeason(past), false);
});

test('seasonClosed: after the season ends on 30 September and its 14 days of claims', () => {
  assert.equal(new Date(seasonClosed('2025')).toISOString(), '2025-11-01T00:00:00.000Z');
});

test('flightLogin: the login in a flight detail link, URL-decoded', () => {
  assert.equal(flightLogin(`/world/en/flights/detail:${PILOT}/1.8.2026/09:28`), PILOT);
  assert.equal(
    flightLogin('https://www.xcontest.org/flights/detail:examplePil%C3%B6t/1'),
    'examplePilöt',
  );
  assert.equal(
    flightLogin('/flights/detail:bad%E0/1'),
    'bad%E0',
    'kept as is when it will not decode',
  );
  assert.equal(flightLogin('/util/export/igc/?token=abc'), undefined);
});

test('allIgc: where ALL IGC leads, without the values of its parameters', () => {
  const link = (attrs) =>
    `<a href="${exportPath('2026')}">IGC</a> | <a ${attrs}><b>ALL</b> IGC</a>`;
  assert.equal(
    allIgc(link('href="/util/export/igc/?token=secret&amp;all=1"'), BASE),
    '/util/export/igc/ (token, all)',
  );
  assert.equal(allIgc(link('href="/all-igc/"'), BASE), '/all-igc/');
  for (const attrs of ['href="#"', 'href="javascript:all(12345)"', 'onclick="all(12345)"']) {
    assert.equal(allIgc(link(attrs), BASE), 'a script');
  }
  assert.equal(allIgc('<button type="submit">All IGC</button>', BASE), 'a script');
});

test('allIgc: nothing on a page without one', () => {
  assert.equal(allIgc(`<a href="${exportPath('2026')}">IGC</a>`, BASE), undefined);
});
