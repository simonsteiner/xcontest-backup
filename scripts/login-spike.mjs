// Checkpoint 4's gate (docs/cli-login-spike.md): does an XContest login pass
// in a browser window started with a debugging port, while nothing is
// attached to it? And do the cookies it ends up with work from plain fetch?
//
//   node scripts/login-spike.mjs [--url URL]
//
// Opens your Chrome, Edge, Brave or Chromium (XCONTEST_BROWSER=path to pick
// one) with a fresh profile in a temporary folder. You log in there yourself.
// The script prints cookie names and counts, never their values, makes one
// request to your my-flights with them, closes the window and deletes the
// profile.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';

import { listSeasons, message } from '../src/core/download.ts';
import { MY_FLIGHTS } from '../src/core/xcontest.ts';
import {
  activePort,
  bare,
  connect,
  cookieHeader,
  cookiesFor,
  findBrowser,
  launch,
  tabs,
} from '../src/cli/chrome.ts';

const { values } = parseArgs({ options: { url: { type: 'string', default: MY_FLIGHTS } } });
const url = values.url;
const host = new URL(url).hostname;
const report = [`page: ${bare(url)}`, `platform: ${process.platform}`];

const browser = await findBrowser();
if (!browser) {
  console.error('No Chrome, Edge, Brave or Chromium found. Set XCONTEST_BROWSER to its path.');
  process.exit(1);
}
report.push(`browser: ${browser}`);

const profile = await mkdtemp(join(tmpdir(), 'xcontest-login-spike-'));
const child = launch(browser, profile, url);
const exited = new Promise((done) => child.once('exit', done));
let cleaned = false;
async function cleanUp() {
  if (cleaned) return;
  cleaned = true;
  if (child.exitCode === null) child.kill();
  await Promise.race([exited, new Promise((r) => setTimeout(r, 5000))]);
  // The profile holds a logged-in session: it must not outlive the spike.
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
process.once('SIGINT', () => void cleanUp().then(() => process.exit(130)));

try {
  const { port, path } = await activePort(profile);
  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  report.push(`browser version: ${version.Browser}`);

  // Watch the tab's address over HTTP only, to learn what a login looks like.
  const seen = [];
  const watch = setInterval(async () => {
    const urls = await tabs(port).then(
      (list) => list.map((t) => bare(t.url)),
      () => [],
    );
    for (const u of urls) {
      if (seen.at(-1) !== u && !seen.includes(u)) {
        seen.push(u);
        console.log(`  tab: ${u}`);
      }
    }
  }, 1000);

  console.log(`
A ${version.Browser} window opened on ${bare(url)}.
Log in there as you always do. Nothing is attached to that window meanwhile.
When My flights shows your flights, come back and press Enter.
If the login fails (a Turnstile error, or it keeps asking), type n and press Enter.
`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question('> ')).trim().toLowerCase();
  rl.close();
  clearInterval(watch);
  report.push(`login passed (the pilot says): ${answer.startsWith('n') ? 'no' : 'yes'}`);
  report.push(`tab addresses seen: ${seen.join('  ->  ') || 'none'}`);

  // Only now attach, to the browser, not to the page: read the cookies.
  const cdp = await connect(`ws://127.0.0.1:${port}${path}`);
  const { cookies } = await cdp.send('Storage.getCookies');
  const ours = cookiesFor(cookies, host);
  report.push(
    `cookies for ${host}: ${ours.length}`,
    ...ours.map(
      (c) =>
        `  ${c.name} (${c.domain}${c.httpOnly ? ', HttpOnly' : ''}${
          c.session ? ', session' : `, expires ${new Date(c.expires * 1000).toISOString()}`
        })`,
    ),
  );

  // One request, as the CLI would make it: plain fetch, the cookies, the browser's User-Agent.
  const headers = { cookie: cookieHeader(ours), 'user-agent': version['User-Agent'] };
  try {
    const seasons = await listSeasons((u) => fetch(u, { headers }), url);
    report.push(`plain fetch of my-flights: logged in, ${seasons.length} seasons`);
  } catch (err) {
    report.push(`plain fetch of my-flights: ${err.code ?? 'error'}, ${message(err)}`);
  }

  await cdp.send('Browser.close').catch(() => {});
  cdp.close();
} catch (err) {
  report.push(`stopped: ${message(err)}`);
} finally {
  await cleanUp();
}

console.log(
  `\nPaste this into docs/cli-login-spike.md (no cookie values in it):\n\n${report.join('\n')}\n`,
);
process.exit(0);
