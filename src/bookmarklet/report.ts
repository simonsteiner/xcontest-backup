/**
 * The spike's report as plain text, for the maintainer to read and paste back.
 *
 * It is redacted on the way out: export and flight links carry the pilot's
 * XContest name, and a pasted report ends up in issues and PRs.
 */

import type { SeasonResult } from '../core/download.ts';
import type { ProbeReport } from '../core/probe.ts';

export interface Browser {
  /** Chromium's folder picker, which checkpoint 3 saves with when it exists. */
  directoryPicker: boolean;
}

/** Mask the pilot's name where XContest puts it: flight links and export file names. */
export function redact(text: string): string {
  return text
    .replace(/detail:[^/\s"'<>]+/g, 'detail:<pilot>')
    .replace(/\bigc\.[^.\s/"'<>]+\.world/g, 'igc.<pilot>.world');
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
    case 'empty':
      return `download ${year}: no export link on that season's page`;
    case 'failed':
      return `download ${year}: failed, ${result.reason}`;
  }
}
