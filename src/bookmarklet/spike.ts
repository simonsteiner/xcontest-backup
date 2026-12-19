/**
 * Checkpoint 2's spike (docs/plan.md): an unstyled bookmarklet the maintainer
 * clicks on their own logged-in XContest page. It probes my-flights, shows
 * what it found, and downloads one season on request, so the guesses in
 * src/core meet the real page before the real panel is built.
 *
 * Every request is same-origin, so the browser adds the session cookie by
 * itself; nothing here reads or stores it.
 */

import { XContestError, downloadSeasons, type Get, type Save } from '../core/download.ts';
import { probe } from '../core/probe.ts';
import { zipEntries, type Season } from '../core/xcontest.ts';
import { formatProbe, formatResult, pilotNames, redact } from './report.ts';

const ID = 'xcontest-backup-spike';

/**
 * Set on <html> while a request to XContest is running. Each click on the
 * bookmark runs a fresh copy of this script, so the page is the only place
 * two runs can see each other.
 */
const BUSY = 'xcontestBackupBusy';

/** Where checkpoint 3's loader will fetch the script from. */
const PAGES = 'https://simonsteiner.github.io/xcontest-backup/';
/**
 * SHA-384 of an empty file. The check below only asks whether the page's CSP
 * lets the request out; whatever comes back never runs unless it is empty.
 */
const NOTHING = 'sha384-OLBgp1GsljhM2TJ+sbHjaiH9txEUvgdDTAzHv2P24donTt6/529l+9Ua0vFImLlb';

const STYLE = `
  .box { position: fixed; top: 12px; right: 12px; z-index: 2147483647; width: min(720px, 92vw);
    max-height: 85vh; overflow: auto; padding: 12px; background: #fff; color: #111;
    border: 1px solid #888; border-radius: 6px; box-shadow: 0 4px 16px rgb(0 0 0 / 0.25);
    font: 13px/1.4 system-ui, sans-serif; }
  pre { white-space: pre-wrap; word-break: break-all; font: 12px/1.4 ui-monospace, monospace; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
`;

function main(): void {
  // localhost: the smoke run against test/fixtures.mjs (docs/bookmarklet-spike.md).
  if (!/(^|\.)xcontest\.org$|^localhost$/.test(location.hostname)) {
    alert('Backup for XContest: open xcontest.org, log in, then click the bookmark again.');
    return;
  }
  if (document.documentElement.dataset[BUSY]) {
    alert(
      'Backup for XContest: the last click is still talking to XContest. Wait for it to finish.',
    );
    return;
  }
  void run();
}

/** Run `work` with the page marked busy, so a second click can't start requests alongside it. */
async function exclusive<T>(work: () => Promise<T>): Promise<T> {
  document.documentElement.dataset[BUSY] = '1';
  try {
    return await work();
  } finally {
    delete document.documentElement.dataset[BUSY];
  }
}

async function run(): Promise<void> {
  document.getElementById(ID)?.remove();
  const host = document.createElement('div');
  host.id = ID;
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${STYLE}</style>
    <div class="box">
      <strong>Backup for XContest: spike</strong>
      <pre>Reading my-flights...</pre>
      <div class="row">
        <select disabled></select>
        <button data-act="download" disabled>Download this season</button>
        <button data-act="copy">Copy report</button>
        <button data-act="close">Close</button>
      </div>
    </div>`;
  document.body.append(host);

  const pre = root.querySelector('pre')!;
  const select = root.querySelector('select')!;
  const button = (act: string): HTMLButtonElement =>
    root.querySelector<HTMLButtonElement>(`[data-act="${act}"]`)!;

  const lines: string[] = [];
  let names: string[] = [];
  const show = (line: string): void => {
    lines.push(redact(line, names));
    pre.textContent = lines.join('\n');
  };

  button('close').onclick = () => host.remove();
  button('copy').onclick = () => {
    navigator.clipboard.writeText(pre.textContent ?? '').then(
      () => show('(report copied)'),
      () => show('(copy failed: select the text above and copy it by hand)'),
    );
  };

  const get: Get = (url) => fetch(url, { credentials: 'same-origin' });
  let seasons: Season[] = [];
  button('close').disabled = true;
  try {
    const from = new URL('/world/en/my-flights/', location.origin).href;
    const report = await exclusive(() => probe(get, from));
    names = pilotNames(report);
    lines.length = 0;
    show(formatProbe(report, { directoryPicker: 'showDirectoryPicker' in window }));
    seasons = report.seasons.length
      ? report.seasons
      : [{ href: report.url, year: undefined, selected: true }];
  } catch (err) {
    show(`stopped: ${message(err)}`);
    return;
  } finally {
    button('close').disabled = false;
  }
  show(`script from GitHub Pages: ${await scriptCheck()}`);

  for (const s of seasons) {
    select.append(new Option(s.year ?? 'this season', s.href, false, s.selected));
  }
  select.disabled = false;
  button('download').disabled = false;

  button('download').onclick = async () => {
    const season = seasons[select.selectedIndex];
    if (!season) return;
    button('download').disabled = true;
    button('close').disabled = true;
    show(`download ${season.year ?? '?'}: started`);

    let entries: number | undefined;
    const save: Save = async (name, bytes) => {
      entries = zipEntries(bytes);
      download(name, bytes);
    };
    let again = true;
    try {
      const [result] = await exclusive(() => downloadSeasons([season], { get, save }));
      if (result) show(formatResult(result, entries));
    } catch (err) {
      show(`stopped: ${message(err)}`);
      // A refusal or a lapsed session: never offer the same request again.
      if (err instanceof XContestError) {
        again = false;
        show('Reload the page later to try again.');
      }
    } finally {
      button('download').disabled = !again;
      button('close').disabled = false;
    }
  };
}

/**
 * Whether the page lets a <script> from GitHub Pages in, which checkpoint 3's
 * loader needs. A bookmarklet often runs even where the page's CSP would stop
 * the scripts it adds, so this asks the browser rather than reading headers.
 */
function scriptCheck(): Promise<string> {
  return new Promise((done) => {
    const script = document.createElement('script');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (answer: string): void => {
      document.removeEventListener('securitypolicyviolation', onViolation);
      clearTimeout(timer);
      script.remove();
      done(answer);
    };
    const onViolation = (e: SecurityPolicyViolationEvent): void => {
      if (e.blockedURI.startsWith(PAGES)) finish(`blocked by CSP (${e.effectiveDirective})`);
    };
    document.addEventListener('securitypolicyviolation', onViolation);
    // A violation is reported alongside the error event, so give it a moment to arrive.
    script.onerror = () => {
      timer = setTimeout(() => finish('allowed (the file is not there yet, as expected)'), 500);
    };
    script.onload = () => finish('allowed');
    timer = setTimeout(() => finish('no answer within 10 s'), 10_000);
    script.crossOrigin = 'anonymous';
    script.integrity = NOTHING;
    script.src = `${PAGES}csp-check.js`;
    document.head.append(script);
  });
}

/** A plain download: checkpoint 3 adds the folder picker. */
function download(name: string, bytes: Uint8Array): void {
  const url = URL.createObjectURL(new Blob([bytes.slice()], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

main();
