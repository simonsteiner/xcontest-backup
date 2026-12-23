/** The command line: `xcontest-backup [command] [--year YYYY ...] [--out DIR] [--clean] [--upload --cc0]`. */

import { parseArgs } from 'node:util';

export type Command = 'download' | 'session' | 'probe' | 'logout' | 'help' | 'version';

export interface Args {
  command: Command;
  /** Seasons asked for with --year; empty means every season. */
  years: string[];
  out: string | undefined;
  /** Also save a copy without personal data (--clean). */
  clean: boolean;
  /** Also publish on Free Flight Database (--upload, which wants --cc0). */
  upload: boolean;
}

const COMMANDS: readonly Command[] = ['download', 'session', 'probe', 'logout', 'help'];

export const USAGE = `Usage: xcontest-backup [command] [options]

Download every season of your own XContest flights as IGC exports.
Unofficial, not affiliated with XContest.

Commands:
  download (default)   download every season into a folder; seasons already
                       there are skipped, the current one is always fetched
  session              paste a new session (a request copied "as cURL" from
                       your browser's developer tools, logged in to XContest)
  probe                print a redacted report of your My flights page
  logout               delete the saved session

Options:
  --year YYYY          only this season; repeat it, or give 2024,2025
  --out DIR            where the ZIPs go (default: the current folder)
  --clean              also save a copy with personal data out of every
                       flight: pilot, co-pilot, competition ID, glider
                       registration, site, logger serial, comments, task
                       and signature; the track stays whole. Saved as
                       xcontest-<year>-clean.zip, beside the export
  --upload             also publish every flight on free-flight-db.org, a public
                       database, with the same personal data out; needs --cc0
  --cc0                you have the right to share these flights, and release
                       them into the public domain (CC0)
  -h, --help           this help
  -v, --version        the version
`;

/** What --upload does that can't be undone, said when --cc0 is missing. */
const UPLOAD_TERMS = `--upload publishes every flight of the seasons you download on https://free-flight-db.org, for anyone to use, flights that aren't public on XContest included. Personal data comes out first, but the whole track stays, so a flight can still be matched to you by its date and track.
If you have the right to share them and release them into the public domain (https://creativecommons.org/publicdomain/zero/1.0/), add --cc0.`;

/** The parsed arguments, or a message saying what is wrong with them. */
export function parse(argv: readonly string[]): Args | { error: string } {
  let values;
  let positionals;
  try {
    ({ values, positionals } = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        year: { type: 'string', multiple: true },
        out: { type: 'string' },
        clean: { type: 'boolean' },
        upload: { type: 'boolean' },
        cc0: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    }));
  } catch (err) {
    return { error: (err as Error).message };
  }

  const years = (values.year ?? []).flatMap((y) => y.split(',')).map((y) => y.trim());
  const bad = years.find((y) => !/^20\d{2}$/.test(y));
  if (bad !== undefined) return { error: `--year takes a season such as 2025, not "${bad}"` };

  const parsed = { years, out: values.out, clean: !!values.clean, upload: !!values.upload };

  if (values.help) return { command: 'help', ...parsed };
  if (values.version) return { command: 'version', ...parsed };
  if (positionals.length > 1)
    return { error: `one command at a time, not "${positionals.join(' ')}"` };
  const command = (positionals[0] ?? 'download') as Command;
  if (!COMMANDS.includes(command)) return { error: `no command "${command}"` };
  if (parsed.upload && command !== 'download') return { error: '--upload goes with download only' };
  if (parsed.upload && !values.cc0) return { error: UPLOAD_TERMS };
  return { command, ...parsed };
}
