/**
 * List a pilot's seasons and download their exports, one request at a time.
 *
 * The CLI and the bookmarklet differ only in how a request carries the
 * session and where a file lands, so they pass those in as `get` and `save`.
 * Everything else, including when to stop, lives here once.
 */

import {
  MY_FLIGHTS,
  exportLink,
  filename,
  isZip,
  seasonLinks,
  wentToLogin,
  type Season,
} from './xcontest.ts';

/** GET with the pilot's session. The bookmarklet uses same-origin fetch; the CLI adds a cookie. */
export type Get = (url: string) => Promise<Response>;
/** Store one export under the given (already sanitized) file name. */
export type Save = (name: string, bytes: Uint8Array) => Promise<void>;

export type ErrorCode = 'not-logged-in' | 'blocked' | 'unavailable' | 'unknown-season';

/** A reason to stop the whole run, as opposed to one season failing. */
export class XContestError extends Error {
  readonly code: ErrorCode;
  readonly status: number | undefined;

  constructor(code: ErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'XContestError';
    this.code = code;
    this.status = status;
  }
}

/** 'all', 'current', or season years such as ['2024', '2025']. */
export type Selection = 'all' | 'current' | readonly string[];

export type SeasonResult =
  | { season: Season; status: 'saved'; name: string; size: number }
  /** No export link: a season without flights has nothing to export. */
  | { season: Season; status: 'empty' }
  | { season: Season; status: 'failed'; reason: string };

export type Progress =
  | { type: 'start'; season: Season; index: number; total: number }
  | { type: 'done'; result: SeasonResult };

export interface DownloadOptions {
  get: Get;
  save: Save;
  /**
   * Waited before every request: listSeasons has always just made one.
   * Defaults to 1 to 3 s at random.
   */
  pause?: () => Promise<void>;
  onProgress?: (progress: Progress) => void;
}

/**
 * Every season the account has, from the year picker on my-flights.
 *
 * Throws XContestError('not-logged-in') when the session doesn't work, so
 * this doubles as the session check, and 'unavailable' when my-flights
 * answers with some other error.
 */
export async function listSeasons(get: Get, from: string = MY_FLIGHTS): Promise<Season[]> {
  const page = await getMyFlights(get, from);
  const seasons = seasonLinks(page.html, page.url);
  if (seasons.length) return seasons;
  // No picker (a new account, or a redesign): the page itself is still a season.
  return [{ href: page.url, year: undefined, selected: true }];
}

/** Narrow the listed seasons to the ones asked for; an unknown year is an error, not a skip. */
export function pickSeasons(seasons: readonly Season[], which: Selection): Season[] {
  if (which === 'all') return [...seasons];
  if (which === 'current') {
    const current = seasons.find((s) => s.selected) ?? seasons[0];
    return current ? [current] : [];
  }

  const picked = seasons.filter((s) => s.year !== undefined && which.includes(s.year));
  const missing = which.filter((year) => !picked.some((s) => s.year === year));
  if (missing.length) {
    const have = seasons.map((s) => s.year ?? '?').join(', ');
    throw new XContestError(
      'unknown-season',
      `no season ${missing.join(', ')}; this account has ${have}`,
    );
  }
  return picked;
}

/**
 * Download each season's export in turn and hand it to `save`.
 *
 * A season that fails (an odd status on its page or its export, a body that
 * isn't a ZIP) is reported and the run goes on. A refusal (401, 403, 429)
 * throws and ends the run: retrying a block is how an account gets flagged.
 * So does an error thrown by `get` or `save` (the network, a full disk);
 * what the run saved so far stays saved, and `onProgress` has seen it.
 */
export async function downloadSeasons(
  seasons: readonly Season[],
  { get, save, pause = politePause, onProgress }: DownloadOptions,
): Promise<SeasonResult[]> {
  const paced: Get = async (url) => {
    await pause();
    return get(url);
  };

  const results: SeasonResult[] = [];
  for (const [index, season] of seasons.entries()) {
    onProgress?.({ type: 'start', season, index, total: seasons.length });
    const result = await downloadSeason(season, paced, save);
    results.push(result);
    onProgress?.({ type: 'done', result });
  }
  return results;
}

async function downloadSeason(season: Season, get: Get, save: Save): Promise<SeasonResult> {
  const page = await getPage(get, season.href);
  if ('status' in page) return { season, status: 'failed', reason: `HTTP ${page.status}` };
  const link = exportLink(page.html, page.url);
  if (!link) return { season, status: 'empty' };

  const res = await get(link.href);
  stopIfRefused(res);
  if (!res.ok) return { season, status: 'failed', reason: `HTTP ${res.status}` };

  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!isZip(bytes)) {
    return { season, status: 'failed', reason: `not a ZIP (${bytes.length} bytes)` };
  }

  const fallback = season.year ? `xcontest-${season.year}.zip` : undefined;
  const name = filename(res.headers.get('content-disposition'), res.url || link.href, fallback);
  await save(name, bytes);
  return { season, status: 'saved', name, size: bytes.length };
}

export interface Page {
  url: string;
  html: string;
  headers: Headers;
}

/**
 * A my-flights page, or the status it failed with. Not being logged in, or a
 * refusal, throws.
 */
export async function getPage(get: Get, url: string): Promise<Page | { status: number }> {
  const res = await get(url);
  stopIfRefused(res);
  if (wentToLogin(res.url)) {
    throw new XContestError('not-logged-in', 'XContest sent us to its login form', res.status);
  }
  if (!res.ok) return { status: res.status };
  return { url: res.url || url, html: await res.text(), headers: res.headers };
}

/** my-flights as the session check: any failure throws, as listSeasons documents. */
export async function getMyFlights(get: Get, from: string = MY_FLIGHTS): Promise<Page> {
  const page = await getPage(get, from);
  if ('status' in page) {
    throw new XContestError(
      'unavailable',
      `XContest answered HTTP ${page.status} for my-flights`,
      page.status,
    );
  }
  return page;
}

function stopIfRefused(res: Response): void {
  if (res.status === 401) {
    throw new XContestError(
      'not-logged-in',
      'XContest says the session is not logged in (HTTP 401)',
      401,
    );
  }
  if (res.status === 403 || res.status === 429) {
    throw new XContestError(
      'blocked',
      `XContest refused the request (HTTP ${res.status}); stopping instead of retrying`,
      res.status,
    );
  }
}

function politePause(): Promise<void> {
  return new Promise((done) => setTimeout(done, 1000 + Math.random() * 2000));
}
