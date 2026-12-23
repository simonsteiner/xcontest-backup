/**
 * The CLI: download every season into a folder with a pasted session
 * (ADR 0004). Everything it touches comes in through `Io`, so the tests run
 * it whole against the fixture account; bin.ts passes the real ones.
 */

import { resolve } from 'node:path';

import {
  downloadSeasons,
  isRefusal,
  listSeasons,
  message,
  pickSeasons,
  XContestError,
  type Get,
  type SeasonResult,
} from '../core/download.ts';
import { probe } from '../core/probe.ts';
import {
  formatProbe,
  formatSize,
  pilotNames,
  redact,
  savedCount,
  uploadStatus,
} from '../core/report.ts';
import { MY_FLIGHTS, zipEntries } from '../core/xcontest.ts';
import { FREE_FLIGHT_DB, postTo } from '../core/upload.ts';
import { USAGE, parse, type Args } from './args.ts';
import { contributorId } from './contributor.ts';
import { readFrom, savedIn, saveInto } from './folder.ts';
import {
  configDir,
  deleteSession,
  loadSession,
  saveSession,
  sessionFromPaste,
  type Session,
} from './session.ts';

export interface Io {
  argv: readonly string[];
  env: Record<string, string | undefined>;
  platform: NodeJS.Platform;
  home: string;
  cwd: string;
  version: string;
  fetch: typeof fetch;
  out: (line: string) => void;
  err: (line: string) => void;
  /** Whether a person is at the terminal, to be asked for a paste. */
  interactive: boolean;
  /** Everything pasted: up to an empty line at a terminal, else all of stdin. */
  readPaste: () => Promise<string>;
  /** Ctrl-C: stops before the next request and cancels the one in flight. */
  signal?: AbortSignal;
  /** The wait before each request; downloadSeasons' 1 to 3 s unless a test passes another. */
  pause?: () => Promise<void>;
}

export const PASTE_HELP = `To give xcontest-backup your session:
  1. Log in to https://www.xcontest.org in your browser and open My flights.
  2. Open the developer tools (F12, or Cmd+Option+I on a Mac), Network tab, and reload.
  3. Right-click the first request (my-flights), then Copy, then "Copy as cURL"
     ("Copy as cURL (bash)" or "(cmd)" on Windows; Safari: "Copy as cURL").
  4. Paste it here and press Enter on an empty line.
It holds your login, not your password: keep it to yourself.`;

export const CLEAN_NOTE =
  'Also saving each season with personal data out of every flight, as xcontest-<year>-clean.zip; the track stays whole. The result is pseudonymous, not anonymous: each flight can still be matched to its public XContest flight by its date and track.';

export const UPLOAD_NOTE =
  'Also publishing every flight on https://free-flight-db.org, as Anonymous and with personal data out. Each season saves its links as xcontest-<year>-free-flight-db.csv: keep them, you need them to ask for a removal (https://free-flight-db.org/privacy).';

/** Runs one command; the exit code. */
export async function run(io: Io): Promise<number> {
  const args = parse(io.argv);
  if ('error' in args) {
    io.err(`xcontest-backup: ${args.error}\n\n${USAGE}`);
    return 2;
  }
  const dir = configDir(io.platform, io.env, io.home);

  try {
    switch (args.command) {
      case 'help':
        io.out(USAGE);
        return 0;
      case 'version':
        io.out(io.version);
        return 0;
      case 'logout':
        io.out(
          (await deleteSession(dir))
            ? 'Deleted the saved session.'
            : 'There was no saved session to delete.',
        );
        return 0;
      case 'session': {
        const session = await askForSession(io);
        const seasons = await listSeasons(getWith(session, io), myFlights(io.env));
        const path = await saveSession(dir, session);
        io.out(`Logged in: ${seasons.length} seasons on your account. Saved to ${path}.`);
        return 0;
      }
      case 'probe': {
        const { session } = await sessionToUse(io, dir);
        const report = await probe(getWith(session, io), myFlights(io.env));
        io.out(redact(formatProbe(report), pilotNames(report)));
        return 0;
      }
      case 'download':
        return await download(io, dir, args, resolve(io.cwd, args.out ?? '.'));
    }
  } catch (err) {
    return fail(io, err, args.command === 'download');
  }
}

async function download(
  io: Io,
  dir: string,
  { years, clean, upload }: Pick<Args, 'years' | 'clean' | 'upload'>,
  out: string,
): Promise<number> {
  const { session, pasted } = await sessionToUse(io, dir);
  const get = getWith(session, io);
  const all = await listSeasons(get, myFlights(io.env));
  if (pasted) io.out(`Session saved to ${await saveSession(dir, session)}.`);
  const seasons = pickSeasons(all, years.length ? years : 'all');
  const saved = await savedIn(out);

  io.out(
    `${seasons.length} of ${all.length} seasons, into ${out}. One request at a time with a short pause; Ctrl-C stops.`,
  );
  const cleaning = clean
    ? { contributor: await contributorId(dir), tool: `xcontest-backup ${io.version}` }
    : undefined;
  if (cleaning) {
    io.out(CLEAN_NOTE);
    io.out(
      `Contributor ID ${cleaning.contributor}, in each manifest.json: it lets whoever you share the files with delete them on request, and names no one.`,
    );
  }
  if (upload) io.out(UPLOAD_NOTE);
  const files = new Map<string, number | undefined>();
  const save = saveInto(out);
  const results = await downloadSeasons(seasons, {
    get,
    save: async (name, bytes) => {
      files.set(name, zipEntries(bytes));
      await save(name, bytes);
    },
    saved,
    signal: io.signal,
    pause: io.pause,
    clean: cleaning,
    ...(upload && {
      upload: { post: postTo(database(io.env), io.fetch, io.signal), read: readFrom(out) },
    }),
    onProgress: (p) => {
      if (p.type === 'done') io.out(line(p.result, files));
    },
  });
  io.out(summary(results));
  return results.some((r) => r.status === 'failed' || r.upload?.reason !== undefined) ? 1 : 0;
}

/**
 * XContest's my-flights, or with XCONTEST_BACKUP_FIXTURES=http://localhost:8787
 * the fixture server's (npm run serve:fixtures). Only localhost, so with
 * getWith the session cookie never goes anywhere but XContest and the
 * pilot's own machine.
 */
export function myFlights(env: Record<string, string | undefined>): string {
  const fixtures = env.XCONTEST_BACKUP_FIXTURES;
  if (!fixtures) return MY_FLIGHTS;
  const url = new URL('/world/en/my-flights/', fixtures);
  if (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
    throw new Error('XCONTEST_BACKUP_FIXTURES must be a localhost address');
  }
  return url.href;
}

/** Free Flight Database, or the fixture server standing in for it: a try-out must publish nothing. */
function database(env: Record<string, string | undefined>): string {
  return env.XCONTEST_BACKUP_FIXTURES ? new URL(myFlights(env)).origin : FREE_FLIGHT_DB;
}

/** The saved session, or one pasted now when there is none and someone is at the terminal. */
async function sessionToUse(io: Io, dir: string): Promise<{ session: Session; pasted: boolean }> {
  const saved = await loadSession(dir);
  if (saved) return { session: saved, pasted: false };
  if (!io.interactive) {
    throw new Error('no saved session; run `xcontest-backup session` first');
  }
  io.out('No saved session yet.');
  return { session: await askForSession(io), pasted: true };
}

async function askForSession(io: Io): Promise<Session> {
  if (io.interactive) io.out(PASTE_HELP);
  const session = sessionFromPaste(await io.readPaste());
  if (!session.userAgent) {
    io.err(
      'The paste had no User-Agent, so xcontest-backup sends its own; if XContest doesn\'t take the session, paste a whole "Copy as cURL".',
    );
  }
  return session;
}

/**
 * A GET with the session's cookie and User-Agent, cancelled by Ctrl-C. Only
 * to my-flights' own origin, as the bookmarklet's same-origin fetch: core
 * takes the season and export links from the page, and the cookie must not
 * follow one anywhere else.
 */
function getWith(session: Session, io: Io): Get {
  const origin = new URL(myFlights(io.env)).origin;
  const headers = {
    cookie: session.cookie,
    'user-agent': session.userAgent ?? `xcontest-backup/${io.version}`,
  };
  return async (url) => {
    const to = new URL(url);
    if (to.origin !== origin) throw new Error(`the session is not sent to ${to.host}`);
    return io.fetch(url, { headers, signal: io.signal });
  };
}

function line(result: SeasonResult, files: Map<string, number | undefined>): string {
  const upload = result.upload ? `; ${uploadStatus(result.upload)}` : '';
  return `${outcome(result, files)}${upload}`;
}

function outcome(result: SeasonResult, files: Map<string, number | undefined>): string {
  const year = (result.season.year ?? 'this season').padEnd(4);
  switch (result.status) {
    case 'saved': {
      const each = result.exports.map((saved) =>
        [saved.name, savedCount(saved, files.get(saved.name)), formatSize(saved.size)]
          .filter(Boolean)
          .join(', '),
      );
      return `${year}  saved ${each.join('; ')}`;
    }
    case 'skipped':
      return `${year}  already there: ${result.names.join(', ')}`;
    case 'empty':
      return `${year}  nothing to export`;
    case 'failed':
      return `${year}  failed: ${result.reason}`;
  }
}

function summary(results: readonly SeasonResult[]): string {
  const count = (status: SeasonResult['status']): number =>
    results.filter((r) => r.status === status).length;
  const parts = [
    count('saved') && `${count('saved')} saved`,
    count('skipped') && `${count('skipped')} already there`,
    count('empty') && `${count('empty')} with nothing to export`,
    count('failed') && `${count('failed')} failed (run again to retry them)`,
    results.some((r) => r.upload?.reason !== undefined) &&
      'some flights not uploaded (run again to send them)',
  ].filter(Boolean);
  return `Done: ${parts.join(', ') || 'nothing to do'}.`;
}

/** The message for a run that ended early, and its exit code. */
function fail(io: Io, err: unknown, downloading: boolean): number {
  const again = downloading ? ' Run it again to fetch the rest.' : '';
  // Ctrl-C also cancels the request in flight, which then fails like a dropped connection.
  if (io.signal?.aborted) {
    io.err(`Stopped.${again}`);
    return 130;
  }
  if (err instanceof XContestError) {
    switch (err.code) {
      case 'unknown-season':
        io.err(`xcontest-backup: ${message(err)}`);
        return 2;
      case 'not-logged-in':
        io.err(
          'XContest says this session is not logged in: it has expired, or the paste was from a logged-out page. Run `xcontest-backup session` with a fresh copy.',
        );
        return 1;
      default:
        io.err(
          isRefusal(err)
            ? `${sentence(err)} Nothing more was sent; try again later.`
            : `Stopped: ${sentence(err)}${again}`,
        );
        return 1;
    }
  }
  io.err(`xcontest-backup: ${message(err)}`);
  return 1;
}

/** The error's message with one full stop at the end, whatever it came with. */
function sentence(err: unknown): string {
  return `${message(err).replace(/\.+$/, '')}.`;
}
