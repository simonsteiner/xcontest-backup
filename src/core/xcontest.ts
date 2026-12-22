/**
 * What we know about XContest's my-flights pages, as pure functions over HTML.
 *
 * Nothing here makes a request. The CLI and the bookmarklet fetch pages their
 * own way (see download.ts) and hand the HTML in, so every guess about the
 * markup can be tested against a fixture.
 */

import { attr, decodeEntities, text } from './html.ts';

/** The current season's my-flights. Older seasons prefix the year: /2025/world/en/my-flights/. */
export const MY_FLIGHTS = 'https://www.xcontest.org/world/en/my-flights/';

/** The label of the export only some accounts see; see allIgc. */
const ALL_IGC = /^all igc$/i;

/** Used when neither the server nor the URL offers a usable file name. */
export const DEFAULT_NAME = 'xcontest-export.zip';

export interface Season {
  /** my-flights for that season, absolute. */
  href: string;
  /** "2026", or undefined when neither the label nor the path names a year. */
  year: string | undefined;
  /** The season the page is showing. */
  selected: boolean;
}

export interface ExportLink {
  href: string;
  text: string;
  score: number;
}

/**
 * Every season the account can see, from the year picker on my-flights.
 *
 * The picker is an unnamed `<select>` of plain URLs; the current season has no
 * year in its path, so the year is read from the option's label ("World
 * XContest 2026") and only falls back to the path. Newest first, as the page
 * lists them.
 */
export function seasonLinks(html: string, base: string): Season[] {
  const seen = new Set<string>();
  const out: Season[] = [];

  for (const [, attrs = '', label = ''] of html.matchAll(
    /<option\b([^>]*)>([\s\S]*?)<\/option>/gi,
  )) {
    const value = attr(attrs, 'value');
    if (!value || !/my-flights/.test(value)) continue;

    const href = resolve(value, base);
    if (!href || seen.has(href)) continue;
    seen.add(href);

    const year = /\b(20\d{2})\b/.exec(text(label))?.[1] ?? /\/(20\d{2})\//.exec(value)?.[1];
    out.push({ href, year, selected: /(?:^|\s)selected\b/i.test(attrs) });
  }

  return out;
}

/**
 * Rank a page's links by how much they look like the season's IGC export.
 *
 * The export control isn't marked up as anything in particular, so this
 * scores on what survives a redesign: the archive extension and the word IGC.
 * Everything found is returned, best first, so `probe` can show the whole
 * list when the best guess is wrong.
 */
export function exportLinks(html: string, base: string): ExportLink[] {
  const found: ExportLink[] = [];

  for (const [tag, attrs = '', inner = ''] of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const raw = attr(attrs, 'href');
    if (!raw || /^(#|javascript:|mailto:)/i.test(raw)) continue;

    const href = resolve(raw, base);
    if (!href) continue;

    const hay = tag.toLowerCase();
    if (!/igc|\.zip/.test(hay)) continue;

    let score = 1;
    if (/\.zip/.test(hay)) score += 4;
    if (/igc/.test(hay)) score += 2;
    // "download all", "export": the bulk one, not a single flight's track.
    if (/\ball\b|export|archiv/.test(hay)) score += 2;
    if (/\bdownload\b/.test(hay)) score += 1;
    // A flight detail page is one track, not the season.
    if (/detail:/.test(hay)) score -= 3;
    found.push({ href, text: text(inner), score });
  }

  return found.sort((a, b) => b.score - a.score);
}

/**
 * The season's export link, or undefined when the page has none.
 *
 * A flight detail link is never the export, however well it scores: on a
 * page whose export is missing, it would otherwise win and download one track.
 * Nor is an ALL IGC (allIgc): it may hold every season at once, which would
 * then be saved as this one.
 */
export function exportLink(html: string, base: string): ExportLink | undefined {
  return exportLinks(html, base).find((l) => !/detail:/.test(l.href) && !ALL_IGC.test(l.text));
}

/**
 * Where the page's ALL IGC control leads, when it has one: a path and the
 * names of its parameters, never their values, which hold a download token.
 * "a script" when it is no link.
 *
 * Only some accounts see it, and nobody has checked what it holds, so it is
 * only put in the report.
 */
export function allIgc(html: string, base: string): string | undefined {
  for (const [, , attrs = '', inner = ''] of html.matchAll(
    /<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>/gi,
  )) {
    if (!ALL_IGC.test(text(inner))) continue;
    const raw = attr(attrs, 'href');
    const href = raw && !/^(#|javascript:)/i.test(raw) ? resolve(raw, base) : undefined;
    if (!href) return 'a script';
    const { pathname, searchParams } = new URL(href);
    const names = [...new Set(searchParams.keys())];
    return names.length ? `${pathname} (${names.join(', ')})` : pathname;
  }
  return undefined;
}

/**
 * The pilot's XContest login, as a flight detail link spells it
 * (`/flights/detail:<login>/1.8.2026/09:28`), URL-decoded. Undefined for any
 * other link.
 */
export function flightLogin(href: string): string | undefined {
  const login = /detail:([^/?#]+)/.exec(href)?.[1];
  if (!login) return undefined;
  try {
    return decodeURIComponent(login);
  } catch {
    return login;
  }
}

/**
 * Whether a request for my-flights ended up on the login or registration form.
 *
 * my-flights answers 401 to strangers; a lapsed session may instead be
 * redirected to one of those forms, which answer 200.
 */
export function wentToLogin(url: string): boolean {
  return /\/(login|registration)\b/.test(url);
}

/** PK\x03\x04: cheap proof that we got an archive and not an error page. */
export function isZip(bytes: Uint8Array): boolean {
  return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/**
 * How many files the archive says it holds, from its end-of-central-directory
 * record, or undefined when there is none (a truncated download). A ZIP64
 * archive reports 0xffff here; that count is returned as is.
 */
export function zipEntries(bytes: Uint8Array): number | undefined {
  // The record is 22 bytes plus a comment of at most 65535.
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      return (bytes[i + 10] ?? 0) | ((bytes[i + 11] ?? 0) << 8);
    }
  }
  return undefined;
}

/**
 * Prefer the name the server chose: it carries the pilot and the season.
 * `fallback` should differ per season, or seasons overwrite each other.
 */
export function filename(
  disposition: string | null | undefined,
  url: string,
  fallback: string = DEFAULT_NAME,
): string {
  const utf8 = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(disposition ?? '');
  if (utf8?.[1]) {
    try {
      return sanitize(decodeURIComponent(utf8[1]));
    } catch {
      // Malformed percent-encoding: fall through to the plain parameter.
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(disposition ?? '');
  if (plain?.[1]) return sanitize(plain[1]);

  let path = '';
  try {
    path = basename(new URL(url).pathname);
  } catch {
    // Not a URL: the default below.
  }
  return /\.zip$/i.test(path) ? sanitize(path) : sanitize(fallback);
}

/** What a saved export's file name says about it. */
export interface ExportName {
  /** The season, "2025". */
  year: string;
  /** The XContest login the server put in the name, or undefined in our own names. */
  pilot: string | undefined;
  /** Whether it is a cleaned export, `xcontest-2026-clean.zip` (src/core/clean.ts). */
  clean: boolean;
}

/**
 * The season and pilot of a saved export, read off its file name, or
 * undefined when the name is not one ours or XContest's: the server's
 * `igc.<pilot>.world2026.zip`, our fallback `xcontest-2026.zip`, or a
 * cleaned `xcontest-2026-clean.zip`. Used to skip seasons a folder already
 * holds.
 */
export function exportName(name: string): ExportName | undefined {
  const server = /^igc\.(.+)\.world(20\d{2})\.zip$/i.exec(name);
  if (server?.[1] && server[2]) return { year: server[2], pilot: server[1], clean: false };
  const ours = /^xcontest-(20\d{2})(-clean)?\.zip$/i.exec(name);
  return ours?.[1] ? { year: ours[1], pilot: undefined, clean: !!ours[2] } : undefined;
}

/**
 * When a flight in an export was flown, read off its entry's name:
 * XContest names them `<login>.<YYYY-MM-DD>.<HH-MM-SS>.igc` (seen in a real
 * export on 2026-12-20). Undefined for a name without both, so a cleaned
 * flight is then named by its content alone.
 */
export function flightTime(entry: string): { date: string; time: string } | undefined {
  const when = /(\d{4}-\d{2}-\d{2})[._ ](\d{2}-\d{2}-\d{2})/.exec(entry);
  return when?.[1] && when[2] ? { date: when[1], time: when[2] } : undefined;
}

/**
 * Whether this is the current season: its my-flights has no year in its path
 * (/world/en/my-flights/, where older ones are /2025/world/en/my-flights/).
 * Not `selected`, which is only the season the fetched page happened to show.
 */
export function isCurrentSeason(season: Season): boolean {
  try {
    return !/^\/20\d{2}\//.test(new URL(season.href).pathname);
  } catch {
    return true;
  }
}

/**
 * When a season's export stops changing, in ms since the epoch. World
 * XContest season 2026 ran from 1 October 2025 to 30 September 2026, and a
 * flight may be claimed up to 14 days after it was flown (rules 2.2 and 3.1,
 * https://www.xcontest.org/world/en/rules/, read 2026-12-20). So the last
 * flights of a season arrive by 14 October; 1 November leaves room. An export
 * saved before then may be missing flights, so it doesn't count as done.
 */
export function seasonClosed(year: string): number {
  return Date.UTC(Number(year), 10, 1);
}

/** The name comes from a remote server, so it does not get to pick the path. */
export function sanitize(name: string): string {
  const base = basename(name).replace(/[^\w.@-]+/g, '_');
  // '..' would resolve out of the output directory; '.' is the directory.
  return base === '' || base === '.' || base === '..' ? DEFAULT_NAME : base;
}

/** The last path segment, splitting on either slash (a Windows name may arrive). */
function basename(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? '';
}

function resolve(raw: string, base: string): string | undefined {
  try {
    return new URL(decodeEntities(raw), base).toString();
  } catch {
    return undefined;
  }
}
