/**
 * The spike's report as plain text, for the maintainer to read and paste back.
 *
 * It is redacted on the way out: flight links and export names carry the
 * pilot's XContest name, export links carry a signed download token with the
 * pilot's id in it, and a pasted report ends up in issues and PRs.
 */

import type { SeasonResult } from '../core/download.ts';
import type { ProbeReport } from '../core/probe.ts';

export interface Browser {
  /** Chromium's folder picker, which checkpoint 3 saves with when it exists. */
  directoryPicker: boolean;
}

/**
 * The pilot's XContest login, as the page itself spells it in flight links
 * (`/flights/detail:<login>/...`). Shorter than 3 characters is ignored, so
 * masking can't eat ordinary words.
 */
export function pilotNames(report: ProbeReport): string[] {
  const names = new Set<string>();
  for (const { href } of report.exportLinks) {
    const login = /detail:([^/?#]+)/.exec(href)?.[1];
    if (login && login.length >= 3) names.add(decode(login));
  }
  return [...names];
}

/**
 * Mask the pilot: every spelling of the logins in `names`, whatever the case,
 * the places XContest puts one (flight links, export names), and tokens. An
 * export link's `?token=` is a JWT that names the pilot's id and downloads
 * their flights until it expires.
 */
export function redact(text: string, names: readonly string[] = []): string {
  let out = text;
  for (const name of names) {
    out = out.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '<pilot>');
  }
  return out
    .replace(/([?&](?:token|key|sig|signature|auth)=)[^&#\s"'<>]+/gi, '$1<token>')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '<token>')
    .replace(/detail:[^/\s"'<>]+/g, 'detail:<pilot>')
    .replace(/\bigc\.[^\s/"'<>]+?\.world/gi, 'igc.<pilot>.world');
}

function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

export function formatProbe(report: ProbeReport, browser: Browser): string {
  const origin = new URL(report.url).origin;
  const path = (href: string): string =>
    href.startsWith(origin) ? href.slice(origin.length) : href;

  const headers = Object.entries(report.headers).map(([name, value]) => `  ${name}: ${value}`);
  const seasons = report.seasons.map(
    (s) => `  ${s.year ?? '?'}${s.selected ? ' (shown)' : ''}  ${path(s.href)}`,
  );
  const links = report.exportLinks
    .slice(0, 8)
    .map((l) => `  ${String(l.score).padStart(2)}  ${path(l.href)}  "${l.text}"`);

  return [
    'Backup for XContest, spike report. Check it holds no name before you paste it.',
    `page: ${path(report.url)}`,
    'headers:',
    ...(headers.length ? headers : ['  (no CSP, framing or cross-origin headers)']),
    `meta CSP: ${report.metaCsp ?? 'none'}`,
    `seasons (${report.seasons.length}):`,
    ...(seasons.length ? seasons : ['  (no year picker)']),
    `export link: ${report.exportLink ? path(report.exportLink.href) : 'none found'}`,
    `candidates (${report.exportLinks.length}, score first):`,
    ...(links.length ? links : ['  (none)']),
    `browser: folder picker ${browser.directoryPicker ? 'yes' : 'no'}`,
  ].join('\n');
}

export function formatResult(result: SeasonResult, entries: number | undefined): string {
  const year = result.season.year ?? '?';
  switch (result.status) {
    case 'saved': {
      const files = entries === undefined ? 'no ZIP directory found' : `${entries} files inside`;
      return `download ${year}: saved ${result.name}, ${result.size} bytes, ${files}`;
    }
    case 'skipped':
      return `download ${year}: already saved as ${result.name}`;
    case 'empty':
      return `download ${year}: no export link on that season's page`;
    case 'failed':
      return `download ${year}: failed, ${result.reason}`;
  }
}
