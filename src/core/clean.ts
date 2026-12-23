/**
 * A season's export with the personal data out of every flight (ADR 0005):
 * each IGC cleaned by cleanIgc and renamed after its content, a manifest
 * that says what was done, and the archive named after the season only. The
 * bookmarklet and the CLI both call this, so with the same contributor ID
 * they write the same files.
 */

import { unzipSync, Zip, ZipDeflate } from 'fflate';

import { KEPT, REMOVED, cleanIgc } from './igc.ts';
import { flightTime } from './xcontest.ts';

export interface CleanOptions {
  /**
   * The pilot's contributor ID (newContributorId), written into the
   * manifest. Random, kept on the pilot's own machine, and never derived
   * from the login, so whoever gets the files can group a pilot's flights
   * and delete them on request without learning who flew them.
   */
  contributor: string;
  /** The tool and version that cleaned it, `xcontest-backup 0.3.0`. */
  tool: string;
}

/** A cleaned export's name: the season, and nothing of the pilot's. */
export function cleanName(year: string | undefined): string {
  return year ? `xcontest-${year}-clean.zip` : 'xcontest-clean.zip';
}

/** 16 random hex digits, from the platform's cryptographic source. */
export function newContributorId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function isContributorId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{16}$/.test(value);
}

/** The manifest's name inside a cleaned archive. */
export const MANIFEST = 'manifest.json';

/** What a cleaned archive says about itself, in `manifest.json`. */
export interface Manifest {
  /** This layout's version; a change that breaks a reader raises it. */
  manifest: 1;
  tool: string;
  contributor: string;
  season: string | undefined;
  flights: number;
  removed: readonly string[];
  kept: readonly string[];
  note: string;
}

export const NOTE =
  'Pseudonymous, not anonymous: each flight can still be matched to its public XContest flight by its date and track.';

export interface CleanExport {
  bytes: Uint8Array<ArrayBuffer>;
  /** How many flights it holds. */
  flights: number;
}

/** The names of the IGC files in `zip`. Throws on an archive fflate can't read. */
export function igcPaths(zip: Uint8Array): string[] {
  const paths: string[] = [];
  unzipSync(zip, {
    filter: ({ name }) => {
      if (/\.igc$/i.test(name)) paths.push(name);
      return false;
    },
  });
  return paths;
}

/** One file of `zip`, inflated alone, so a season is never in memory whole. */
export function fileIn(zip: Uint8Array, path: string): Uint8Array | undefined {
  return unzipSync(zip, { filter: ({ name }) => name === path })[path];
}

/**
 * Every IGC file in `zip`, cleaned, then the manifest. Anything else in the
 * archive (none was seen in a real export) is left out, as it was not
 * checked for personal data. Throws on an archive fflate can't read.
 *
 * One flight at a time, with a turn for the page after each: a season of a
 * few hundred flights takes seconds to compress, and the panel stays
 * responsive meanwhile.
 */
export async function cleanExport(
  zip: Uint8Array,
  { contributor, tool }: CleanOptions,
  season?: string,
): Promise<CleanExport> {
  const paths = igcPaths(zip);
  const chunks: Uint8Array[] = [];
  let failed: Error | null = null;
  const archive = new Zip((err, chunk) => {
    failed ??= err;
    if (chunk) chunks.push(chunk);
  });
  const add = (name: string, data: Uint8Array): void => {
    const entry = new ZipDeflate(name, { level: 6 });
    entry.mtime = fixedDate();
    archive.add(entry);
    entry.push(data, true);
  };

  const names = new Set<string>();
  for (const path of paths) {
    const data = fileIn(zip, path);
    if (!data) continue;
    const cleaned = cleanIgc(data);
    const name = await flightName(path, cleaned);
    // Two flights with the same cleaned bytes are one file.
    if (!names.has(name)) {
      names.add(name);
      add(name, cleaned);
    }
    await nextTurn();
  }
  const manifest: Manifest = {
    manifest: 1,
    tool,
    contributor,
    season,
    flights: names.size,
    removed: REMOVED,
    kept: KEPT,
    note: NOTE,
  };
  add(MANIFEST, new TextEncoder().encode(`${JSON.stringify(manifest, null, 2)}\n`));
  archive.end();
  if (failed) throw failed;

  const bytes = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return { bytes, flights: names.size };
}

/**
 * 1980-01-01 at local noon, not UTC: fflate stores the entry's time from
 * the local fields, so a UTC instant would come out as another hour in
 * another time zone, and the same flights would make different archives.
 */
function fixedDate(): Date {
  return new Date(1980, 0, 1, 12);
}

/**
 * Let the page paint and take clicks. A message, not a timer: a browser
 * slows a chain of timers in a hidden tab to one a second or one a minute,
 * which would stretch a few seconds of cleaning into minutes or hours.
 * Both the browser and Node have MessageChannel.
 */
function nextTurn(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(undefined);
  });
}

/**
 * `2026-05-01.12-30-00.<12 hex>.igc`: the date and time XContest's name
 * carries (flightTime), when it has them, then the start of the cleaned
 * file's SHA-256. XContest's own name begins with the pilot's login.
 */
async function flightName(path: string, cleaned: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', cleaned));
  const hash = Array.from(digest.subarray(0, 6), (b) => b.toString(16).padStart(2, '0')).join('');
  const when = flightTime(path);
  return when ? `${when.date}.${when.time}.${hash}.igc` : `${hash}.igc`;
}
