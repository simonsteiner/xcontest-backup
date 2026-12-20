/**
 * The xcontest-backup executable: main.ts with the real terminal, network
 * and Ctrl-C. Run from source with `node src/cli/bin.ts`; the release bundles
 * it into one file per OS (scripts/build-cli.mjs).
 */

import { homedir } from 'node:os';
import { createInterface } from 'node:readline';
import { text } from 'node:stream/consumers';

import { run } from './main.ts';

/** Set by the bundle (scripts/build-cli.mjs) from package.json. */
declare const __VERSION__: string | undefined;

const stop = new AbortController();
process.on('SIGINT', () => {
  // The first Ctrl-C cancels the request in flight and stops; a second one quits.
  if (stop.signal.aborted) process.exit(130);
  process.stderr.write('\nStopping…\n');
  stop.abort();
});

const interactive = !!process.stdin.isTTY;

// No top-level await: the bundle is CommonJS, as Node 24's single executables need.
void run({
  argv: process.argv.slice(2),
  env: process.env,
  platform: process.platform,
  home: homedir(),
  cwd: process.cwd(),
  version: typeof __VERSION__ === 'string' ? __VERSION__ : 'dev',
  fetch,
  out: (line) => process.stdout.write(`${line}\n`),
  err: (line) => process.stderr.write(`${line}\n`),
  interactive,
  readPaste: interactive ? pasteFromTerminal : () => text(process.stdin),
  signal: stop.signal,
}).then((code) => {
  process.exitCode = code;
});

/**
 * Lines until an empty one after something was pasted: a cURL copy spans many
 * lines. The terminal is in raw mode meanwhile (`terminal: true`), because in
 * its usual line mode it cuts each line at 1024 bytes on macOS and 4096 on
 * Linux, and Chrome puts every cookie on one line. Raw mode also turns Ctrl-C
 * into a keypress, so it ends the wait here; no request is in flight yet.
 */
function pasteFromTerminal(): Promise<string> {
  return new Promise((done, failed) => {
    const lines: string[] = [];
    const rl = createInterface({
      input: process.stdin,
      output: process.stderr,
      terminal: true,
      historySize: 0,
    });
    rl.on('line', (line) => {
      if (line.trim() === '' && lines.some((l) => l.trim())) rl.close();
      else lines.push(line);
    });
    rl.on('SIGINT', () => {
      stop.abort();
      failed(new DOMException('stopped while pasting', 'AbortError'));
      rl.close();
    });
    rl.on('close', () => done(lines.join('\n')));
  });
}
