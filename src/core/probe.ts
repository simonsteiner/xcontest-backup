/**
 * What the code assumes about my-flights, as one report: the seasons the
 * picker offers, every link that could be the export, and the headers that
 * decide whether a bookmarklet can load a script into the page.
 *
 * The bookmarklet spike shows it, and the CLI's `probe` will print it, so a
 * markup change on XContest's side can be read off rather than guessed.
 */

import { getMyFlights, type Get } from './download.ts';
import { MY_FLIGHTS, exportLink, exportLinks, seasonLinks } from './xcontest.ts';
import type { ExportLink, Season } from './xcontest.ts';

export interface ProbeReport {
  url: string;
  /** Headers that govern injected scripts and framing; absent ones are left out. */
  headers: Record<string, string>;
  /** A <meta http-equiv="Content-Security-Policy"> in the page, which applies like the header. */
  metaCsp: string | undefined;
  seasons: Season[];
  /** Every candidate, best first, so a wrong guess shows what the right one was. */
  exportLinks: ExportLink[];
  /** What downloadSeasons would use for the season shown. */
  exportLink: ExportLink | undefined;
}

const HEADERS = [
  'content-security-policy',
  'content-security-policy-report-only',
  'x-frame-options',
  'cross-origin-opener-policy',
  'cross-origin-embedder-policy',
];

/** One request: my-flights. Throws like listSeasons when the session doesn't work. */
export async function probe(get: Get, from: string = MY_FLIGHTS): Promise<ProbeReport> {
  const page = await getMyFlights(get, from);

  const headers: Record<string, string> = {};
  for (const name of HEADERS) {
    const value = page.headers.get(name);
    if (value !== null) headers[name] = value;
  }

  return {
    url: page.url,
    headers,
    metaCsp: metaCsp(page.html),
    seasons: seasonLinks(page.html, page.url),
    exportLinks: exportLinks(page.html, page.url),
    exportLink: exportLink(page.html, page.url),
  };
}

function metaCsp(html: string): string | undefined {
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    if (!/http-equiv\s*=\s*["']?content-security-policy["'\s>]/i.test(tag)) continue;
    return /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag)?.slice(1).find(Boolean) ?? '';
  }
  return undefined;
}
