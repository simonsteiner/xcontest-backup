/** The command line: `xcontest-backup [command] [--year YYYY ...] [--out DIR]`. */

import { parseArgs } from 'node:util';

export type Command = 'download' | 'session' | 'probe' | 'logout' | 'help' | 'version';

export interface Args {
  command: Command;
  /** Seasons asked for with --year; empty means every season. */
  years: string[];
  out: string | undefined;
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
  -h, --help           this help
  -v, --version        the version
`;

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

  if (values.help) return { command: 'help', years, out: values.out };
  if (values.version) return { command: 'version', years, out: values.out };
  if (positionals.length > 1)
    return { error: `one command at a time, not "${positionals.join(' ')}"` };
  const command = (positionals[0] ?? 'download') as Command;
  if (!COMMANDS.includes(command)) return { error: `no command "${command}"` };
  return { command, years, out: values.out };
}
