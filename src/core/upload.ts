/**
 * Publish a season's flights on Free Flight Database (ADR 0006), a public
 * database under CC0, when the pilot asks for it.
 *
 * Each flight is cleaned first (cleanIgc) and sent alone, one request at a
 * time. A links file records what is online: a pilot without an account
 * there needs the links to have a flight removed.
 */

import { gzipSync } from 'fflate';

import { fileIn, igcPaths } from './clean.ts';
import { cleanIgc } from './igc.ts';
import { flightTime, seasonClosed } from './xcontest.ts';

export const FREE_FLIGHT_DB = 'https://free-flight-db.org';

/** Send one gzipped IGC file to the database. */
export type Post = (body: Uint8Array<ArrayBuffer>) => Promise<Response>;

/**
 * A `Post` to the database at `origin`. No cookies and no referrer: the
 * XContest session never goes there, nor a sign-in the pilot has there.
 */
export function postTo(origin: string, send: typeof fetch, signal?: AbortSignal): Post {
  return (body) =>
    send(`${origin}/flights`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      body,
      signal: signal ?? null,
    });
}

/** What became of a season's flights. */
export interface UploadResult {
  added: number;
  /** Already in the database, from an earlier run or from someone else. */
  known: number;
  /** Refused as no valid flight; sending it again would change nothing. */
  rejected: number;
  /** Why it ended before the last flight. */
  reason?: string;
  /** Whether that reason would meet the next season too, so nothing more should be sent. */
  down?: boolean;
}

/**
 * The links file of a season, `xcontest-2025-free-flight-db.csv`. One that
 * doesn't hold the whole season says so in its name, so that it never passes
 * for a finished upload.
 */
export function linksName(year: string | undefined, complete = true): string {
  return `xcontest-${year ? `${year}-` : ''}free-flight-db${complete ? '' : '-partial'}.csv`;
}

/** Whether `saved` holds the links file of a whole season, written after the season closed. */
export function uploadedAlready(
  saved: readonly { name: string; modified: number }[],
  year: string,
): boolean {
  return saved.some((f) => f.name === linksName(year) && f.modified >= seasonClosed(year));
}

export interface UploadOptions {
  post: Post;
  signal?: AbortSignal | undefined;
  onFlight?: (sent: number, total: number) => void;
}

/**
 * Send every flight in `zip`, an export as XContest sent it. Never throws: a
 * backup must not fail because of an upload, so `reason` says what went
 * wrong. `links` is the links file's text, or undefined when there is
 * nothing to put in one.
 */
export async function uploadExport(
  zip: Uint8Array,
  { post, signal, onFlight }: UploadOptions,
): Promise<{ result: UploadResult; links: string | undefined }> {
  const result: UploadResult = { added: 0, known: 0, rejected: 0 };
  const rows: string[][] = [];
  const end = (reason?: string, down = false) => {
    if (reason !== undefined) Object.assign(result, { reason, down });
    const text = [['flight', 'status', 'link'], ...rows].map((row) => row.map(csv).join(','));
    return { result, links: rows.length ? `${text.join('\r\n')}\r\n` : undefined };
  };

  let paths: string[];
  try {
    paths = igcPaths(zip);
  } catch {
    return end('could not read its ZIP');
  }

  for (const [index, path] of paths.entries()) {
    if (signal?.aborted) return end('stopped', true);
    onFlight?.(index + 1, paths.length);

    let body: Uint8Array<ArrayBuffer>;
    try {
      const data = fileIn(zip, path);
      if (!data) continue;
      // mtime 0: a gzip header otherwise carries the time of the upload.
      body = new Uint8Array(gzipSync(cleanIgc(data), { mtime: 0 }));
    } catch {
      return end('could not read its ZIP');
    }

    // The date and time only: XContest's file name begins with the login.
    const when = flightTime(path);
    const flight = when ? `${when.date} ${when.time.replaceAll('-', ':')}` : '';
    let res: Response;
    let answer: { id?: unknown; error?: unknown } | null;
    try {
      res = await post(body);
      answer = (await res.json().catch(() => null)) as typeof answer;
    } catch (err) {
      if (signal?.aborted) return end('stopped', true);
      return end(`no answer from Free Flight Database: ${String((err as Error).message)}`, true);
    }

    const id = answer?.id;
    if ((res.status === 201 || res.status === 409) && typeof id === 'string' && ID.test(id)) {
      const added = res.status === 201;
      result[added ? 'added' : 'known'] += 1;
      rows.push([flight, added ? 'added' : 'already there', `${FREE_FLIGHT_DB}/flight/${id}`]);
    } else if (res.status === 400 && typeof answer?.error === 'string') {
      result.rejected += 1;
      rows.push([flight, `refused: ${answer.error}`, '']);
    } else {
      return end(`Free Flight Database answered HTTP ${res.status}`, true);
    }
  }
  return end();
}

const ID = /^[a-z0-9]{1,64}$/;

/** A CSV field, quoted when it needs to be. */
function csv(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}
