/**
 * List a pilot's seasons and download their exports, one request at a time.
 *
 * The CLI and the bookmarklet differ only in how a request carries the
 * session and where a file lands, so they pass those in as `get` and `save`.
 * Everything else, including when to stop, lives here once.
 */

import { cleanExport, cleanName, type CleanOptions } from './clean.ts';
import {
  linksName,
  uploadExport,
  uploadedAlready,
  type Post,
  type UploadResult,
} from './upload.ts';
import {
  MY_FLIGHTS,
  allIgc,
  exportLink,
  exportName,
  filename,
  isCurrentSeason,
  isZip,
  seasonClosed,
  seasonLinks,
  wentToLogin,
  type ExportName,
  type Season,
} from './xcontest.ts';

/** GET with the pilot's session. The bookmarklet uses same-origin fetch; the CLI adds a cookie. */
export type Get = (url: string) => Promise<Response>;
/**
 * Store one export under the given (already sanitized) file name. The bytes
 * own a plain ArrayBuffer, so a browser can write them without a copy.
 */
export type Save = (name: string, bytes: Uint8Array<ArrayBuffer>) => Promise<void>;

export type ErrorCode =
  | 'not-logged-in'
  | 'blocked'
  | 'unavailable'
  | 'unknown-season'
  /** `get` threw: the network, or the request was cut off. */
  | 'network'
  /** `save` threw: a full disk, a folder the browser no longer may write to. */
  | 'save'
  /** The pilot stopped the run. */
  | 'stopped';

/** A reason to stop the whole run, as opposed to one season failing. */
export class XContestError extends Error {
  readonly code: ErrorCode;
  readonly status: number | undefined;

  constructor(code: ErrorCode, message: string, status?: number, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'XContestError';
    this.code = code;
    this.status = status;
  }
}

/**
 * XContest refused us (401, 403, 429) or the session lapsed. A front end must
 * not send the same requests again on its own, nor offer to: the pilot logs in
 * again or comes back later. Every other stop may be run again, and a run
 * into a folder then picks up where it left off.
 */
export function isRefusal(err: unknown): boolean {
  return err instanceof XContestError && (err.code === 'blocked' || err.code === 'not-logged-in');
}

/** 'all', 'current', or season years such as ['2024', '2025']. */
export type Selection = 'all' | 'current' | readonly string[];

/** One file a season saved: its export as it came, or the cleaned export. */
export interface SavedExport {
  name: string;
  size: number;
  /** Only for a cleaned export, whose ZIP also holds the manifest. */
  flights?: number;
}

/** Set when the season's page also had an ALL IGC, which is never fetched: where it leads (allIgc). */
interface Offer {
  allIgc?: string;
}

export type SeasonResult = SeasonOutcome & {
  /** What became of its flights on Free Flight Database, when they were sent this time. */
  upload?: UploadResult;
};

type SeasonOutcome =
  /** The original first, then the cleaned export; only the ones the destination didn't hold. */
  | ({ season: Season; status: 'saved'; exports: SavedExport[] } & Offer)
  /** A past season whose exports the destination already holds; no request was made. */
  | { season: Season; status: 'skipped'; names: string[] }
  /** No export link: a season without flights has nothing to export. */
  | ({ season: Season; status: 'empty' } & Offer)
  | { season: Season; status: 'failed'; reason: string };

export type Progress =
  | { type: 'start'; season: Season; index: number; total: number }
  | { type: 'upload'; season: Season; flight: number; total: number }
  | { type: 'done'; result: SeasonResult };

/** A file the destination already holds. */
export interface SavedFile {
  name: string;
  /** When it was last written, in ms since the epoch. */
  modified: number;
}

export interface DownloadOptions {
  get: Get;
  save: Save;
  /**
   * The files the destination already holds. A past season whose export is
   * among them, written after the season closed, is skipped without a
   * request, so a second run resumes. The current season is always fetched
   * again, and so is a past one saved while it was still open: both may have
   * gained flights since. See doneAlready for whose exports count.
   */
  saved?: Iterable<SavedFile>;
  /** Checked before every request: once aborted, the run stops with XContestError('stopped'). */
  signal?: AbortSignal;
  /**
   * Waited before every request: listSeasons has always just made one.
   * Defaults to 1 to 3 s at random.
   */
  pause?: () => Promise<void>;
  onProgress?: (progress: Progress) => void;
  /**
   * Also save each season with the personal data out of every flight
   * (clean.ts), as `xcontest-<year>-clean.zip` beside the export as it came.
   * A past season is then done once both are saved, and only the one missing
   * is saved again. Undefined saves the export as it comes, and nothing else.
   */
  clean?: CleanOptions;
  /**
   * Also publish each season's flights, cleaned, on Free Flight Database
   * (upload.ts), and save their links beside the export. A past season whose
   * links are in `saved` was sent whole and isn't sent again. The backup
   * comes first: a failed upload is said in the season's result and never
   * ends the run.
   */
  upload?: {
    post: Post;
    /** Read a file named in `saved`, to send a season the run doesn't download again. */
    read: (name: string) => Promise<Uint8Array>;
  };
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
  return seasonsOrPage(seasonLinks(page.html, page.url), page.url);
}

/** The picker's seasons, or with no picker (a new account, a redesign) the page itself as one. */
export function seasonsOrPage(seasons: Season[], url: string): Season[] {
  return seasons.length ? seasons : [{ href: url, year: undefined, selected: true }];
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
 * isn't a ZIP) is reported and the run goes on. Everything else throws an
 * XContestError and ends the run:
 *
 * - a refusal (401, 403, 429) or a lapsed session: retrying a block is how an
 *   account gets flagged, so see isRefusal;
 * - `get` or `save` throwing ('network', 'save'): the next season would most
 *   likely meet the same cause, so the run stops rather than failing every
 *   season in turn. The original error is the `cause`;
 * - the pilot aborting `signal` ('stopped').
 *
 * What the run saved so far stays saved, and `onProgress` has seen it.
 */
export async function downloadSeasons(
  seasons: readonly Season[],
  {
    get,
    save,
    saved = [],
    signal,
    pause = politePause,
    onProgress,
    clean,
    upload,
  }: DownloadOptions,
): Promise<SeasonResult[]> {
  const paced: Get = async (url) => {
    stopIfAborted(signal);
    await pause();
    stopIfAborted(signal);
    return get(url);
  };
  const files = [...saved];
  const exports = files.flatMap(({ name, modified }) => {
    const parsed = exportName(name);
    return parsed && modified >= seasonClosed(parsed.year) ? [{ name, ...parsed }] : [];
  });
  // Learned from the first export this run saves; the server names the pilot.
  let pilot: string | undefined;

  /** Send a season's flights and save their links. Throws only when the pilot stops, or a save fails. */
  const send = async (season: Season, zip: Uint8Array, post: Post): Promise<UploadResult> => {
    const { result, links } = await uploadExport(zip, {
      post,
      signal,
      onFlight: (flight, total) => onProgress?.({ type: 'upload', season, flight, total }),
    });
    if (links) {
      const name = linksName(season.year, result.reason === undefined);
      await saveAs(save, name, new TextEncoder().encode(links));
    }
    stopIfAborted(signal);
    return result;
  };
  // Set once the database can't be reached or refuses: the backup goes on without it.
  let down: string | undefined;

  const results: SeasonResult[] = [];
  for (const [index, season] of seasons.entries()) {
    onProgress?.({ type: 'start', season, index, total: seasons.length });
    const done = (cleaned: boolean): string | undefined =>
      season.year !== undefined && !isCurrentSeason(season)
        ? doneAlready(
            exports.filter((e) => e.clean === cleaned),
            season.year,
            pilot,
          )
        : undefined;
    const original = done(false);
    const cleaned = clean && done(true);
    let zip: Uint8Array | undefined;
    const result: SeasonResult =
      original && (!clean || cleaned)
        ? { season, status: 'skipped', names: cleaned ? [original, cleaned] : [original] }
        : await downloadSeason(season, paced, save, {
            original: !original,
            clean: cleaned ? undefined : clean,
            onZip: (bytes) => (zip = bytes),
          });
    const sent = original && season.year !== undefined && uploadedAlready(files, season.year);
    if (upload && !sent && (zip || result.status === 'skipped')) {
      if (down === undefined) {
        try {
          zip ??= await upload.read(original!);
        } catch (err) {
          result.upload = {
            ...NOTHING_SENT,
            reason: `could not read ${original}: ${message(err)}`,
          };
        }
        if (zip) result.upload = await send(season, zip, upload.post);
        if (result.upload?.down) down = result.upload.reason;
      } else {
        result.upload = { ...NOTHING_SENT, reason: `not sent, as ${down}` };
      }
    }
    if (result.status === 'saved') {
      for (const { name } of result.exports) pilot ??= exportName(name)?.pilot;
    }
    results.push(result);
    onProgress?.({ type: 'done', result });
  }
  return results;
}

/**
 * The name of a closed export for `year` that is the pilot's own, if any. A
 * folder may hold another pilot's exports too (two pilots sharing one), and
 * theirs must not pass for the pilot's. Once the run has saved one export
 * `pilot` is known, and only that login, or our fallback name, which names
 * none, counts. Before that, an export counts only while every export in the
 * folder names the same login.
 */
export function doneAlready(
  exports: readonly ({ name: string } & ExportName)[],
  year: string,
  pilot: string | undefined,
): string | undefined {
  const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
  const logins = exports.flatMap((e) => (e.pilot ? [e.pilot] : []));
  const ours = ({ pilot: login }: ExportName): boolean => {
    if (login === undefined) return true;
    if (pilot !== undefined) return same(login, pilot);
    return logins.every((other) => same(other, login));
  };
  return exports.find((e) => e.year === year && ours(e))?.name;
}

const NOTHING_SENT = { added: 0, known: 0, rejected: 0 };

/** Which of a season's exports to save: the original, the cleaned one, or both. */
interface Wanted {
  original: boolean;
  clean: CleanOptions | undefined;
  /** Called with the export as it came, once it is known to be a ZIP. */
  onZip: (bytes: Uint8Array) => void;
}

async function downloadSeason(
  season: Season,
  get: Get,
  save: Save,
  wanted: Wanted,
): Promise<SeasonResult> {
  const label = season.year ? `the ${season.year} season` : 'the season';
  const page = await getPage(get, season.href, `${label} page`);
  if ('status' in page) return { season, status: 'failed', reason: `HTTP ${page.status}` };
  const link = exportLink(page.html, page.url);
  const all = allIgc(page.html, page.url);
  const offer: Offer = all ? { allIgc: all } : {};
  if (!link) return { season, status: 'empty', ...offer };

  // Never name the link in a message: it carries a download token.
  const what = `${label} export`;
  const res = await request(get, link.href, what);
  if (!res.ok) return { season, status: 'failed', reason: `HTTP ${res.status}` };

  const bytes = new Uint8Array(await body(res.arrayBuffer(), what));
  if (!isZip(bytes)) {
    return { season, status: 'failed', reason: `not a ZIP (${bytes.length} bytes)` };
  }

  wanted.onZip(bytes);
  const exports: SavedExport[] = [];
  if (wanted.original) {
    const fallback = season.year ? `xcontest-${season.year}.zip` : undefined;
    const name = filename(res.headers.get('content-disposition'), res.url || link.href, fallback);
    await saveAs(save, name, bytes);
    exports.push({ name, size: bytes.length });
  }
  if (wanted.clean) {
    let cleaned: Awaited<ReturnType<typeof cleanExport>>;
    try {
      cleaned = await cleanExport(bytes, wanted.clean, season.year);
    } catch (err) {
      const kept = exports.length ? '; saved the original only' : '';
      return { season, status: 'failed', reason: `could not clean it: ${message(err)}${kept}` };
    }
    const name = cleanName(season.year);
    await saveAs(save, name, cleaned.bytes);
    exports.push({ name, size: cleaned.bytes.length, flights: cleaned.flights });
  }
  return { season, status: 'saved', exports, ...offer };
}

/** `save`, whose failure ends the run: the next season would most likely fail the same way. */
async function saveAs(save: Save, name: string, bytes: Parameters<Save>[1]): Promise<void> {
  try {
    await save(name, bytes);
  } catch (err) {
    throw new XContestError('save', `could not save ${name}: ${message(err)}`, undefined, {
      cause: err,
    });
  }
}

export interface Page {
  url: string;
  html: string;
  headers: Headers;
}

/**
 * A my-flights page, or the status it failed with. Not being logged in, a
 * refusal, or `get` throwing, throws. `what` names the page in messages.
 */
export async function getPage(
  get: Get,
  url: string,
  what = 'my-flights',
): Promise<Page | { status: number }> {
  const res = await request(get, url, what);
  if (wentToLogin(res.url)) {
    throw new XContestError('not-logged-in', 'XContest sent us to its login form', res.status);
  }
  if (!res.ok) return { status: res.status };
  return { url: res.url || url, html: await body(res.text(), what), headers: res.headers };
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

/** `get`, with a throw turned into XContestError('network') and a refusal into a stop. */
async function request(get: Get, url: string, what: string): Promise<Response> {
  const res = await body(get(url), what);
  stopIfRefused(res);
  return res;
}

/** A response, or its body, that may fail halfway: the connection drops. */
async function body<T>(promise: Promise<T>, what: string): Promise<T> {
  try {
    return await promise;
  } catch (err) {
    if (err instanceof XContestError) throw err;
    throw new XContestError('network', `no answer for ${what}: ${message(err)}`, undefined, {
      cause: err,
    });
  }
}

function stopIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new XContestError('stopped', 'stopped before the next request');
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

/** An error's message, or the thrown value itself when it isn't an Error. */
export function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function politePause(): Promise<void> {
  return new Promise((done) => setTimeout(done, 1000 + Math.random() * 2000));
}
