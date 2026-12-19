/**
 * Checkpoint 2's spike (docs/plan.md): an unstyled bookmarklet the maintainer
 * clicks on their own logged-in XContest page. It probes my-flights, shows
 * what it found, and downloads one season on request, so the guesses in
 * src/core meet the real page before the real panel is built.
 *
 * Every request is same-origin, so the browser adds the session cookie by
 * itself; nothing here reads or stores it.
 */

import { downloadSeasons, type Get, type Save } from '../core/download.ts';
import { probe } from '../core/probe.ts';
import { zipEntries, type Season } from '../core/xcontest.ts';
import { formatProbe, formatResult, redact } from './report.ts';

const ID = 'xcontest-backup-spike';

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
  void run();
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
  const show = (line: string): void => {
    lines.push(redact(line));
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
  try {
    const report = await probe(get, new URL('/world/en/my-flights/', location.origin).href);
    lines.length = 0;
    show(formatProbe(report, { directoryPicker: 'showDirectoryPicker' in window }));
    seasons = report.seasons.length
      ? report.seasons
      : [{ href: report.url, year: undefined, selected: true }];
  } catch (err) {
    show(`stopped: ${message(err)}`);
    return;
  }

  for (const s of seasons) {
    select.append(new Option(s.year ?? 'this season', s.href, false, s.selected));
  }
  select.disabled = false;
  button('download').disabled = false;

  button('download').onclick = async () => {
    const season = seasons[select.selectedIndex];
    if (!season) return;
    button('download').disabled = true;
    show(`download ${season.year ?? '?'}: started`);

    let entries: number | undefined;
    const save: Save = async (name, bytes) => {
      entries = zipEntries(bytes);
      download(name, bytes);
    };
    try {
      const [result] = await downloadSeasons([season], { get, save });
      if (result) show(formatResult(result, entries));
    } catch (err) {
      show(`stopped: ${message(err)}`);
    } finally {
      button('download').disabled = false;
    }
  };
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
