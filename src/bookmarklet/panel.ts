/**
 * The panel the bookmark opens on XContest: every season on the account,
 * ticked, and one button that downloads them all, one paced request at a
 * time (src/core does the pacing and the stopping).
 *
 * Every request is same-origin, so the browser adds the session cookie by
 * itself; nothing here reads or stores it.
 */

import {
  downloadSeasons,
  isRefusal,
  message,
  seasonsOrPage,
  XContestError,
  type Get,
  type Save,
  type SavedFile,
  type SeasonResult,
} from '../core/download.ts';
import { probe } from '../core/probe.ts';
import { isCurrentSeason, zipEntries, type Season } from '../core/xcontest.ts';
import { FREE_FLIGHT_DB, postTo } from '../core/upload.ts';
import { CLEAN_FIELDSET, cleanChoice } from './clean-options.ts';
import { UPLOAD_FIELDSET, uploadChoice } from './upload-options.ts';
import { BUSY, REFUSED } from './host.ts';
import { fit } from './fit.ts';
import { STYLE } from './panel-style.ts';
import { formatProbe, formatResult, pilotNames, redact } from '../core/report.ts';
import { rowStatus } from './report.ts';
import {
  canPickFolder,
  filesIn,
  pickFolder,
  readFrom,
  saveAsDownload,
  saveToFolder,
  type Folder,
} from './save.ts';
import { isNewer, latestVersion } from './version.ts';

const ID = 'xcontest-backup';
const CLOSE_ICON = `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M4 4l10 10M14 4L4 14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;

const TEMPLATE = `
<section class="panel" role="dialog" aria-labelledby="title">
  <header>
    <h2 id="title">Backup for XContest</h2>
    <button class="close" type="button" aria-label="Close">${CLOSE_ICON}</button>
  </header>
  <p class="lead" role="status">Reading your seasons from My flights…</p>
  <ul hidden></ul>
  ${CLEAN_FIELDSET}
  ${UPLOAD_FIELDSET}
  <div class="actions" hidden>
    <button class="go" type="button"></button>
    <button class="alt" type="button" hidden>Save as downloads instead</button>
  </div>
  <p class="hint" hidden></p>
  <footer>
    <span>Unofficial, not affiliated with XContest.</span>
    <span><button class="copy" type="button" hidden>Copy report</button> <span class="version"></span></span>
    <a class="update" target="_blank" rel="noopener" hidden></a>
  </footer>
</section>`;

interface Row {
  season: Season;
  box: HTMLInputElement;
  status: HTMLElement;
}

export interface PanelOptions {
  /** The install page, where latest.json says which version is newest. */
  site: string;
  /** Where uploads go; Free Flight Database unless a test or the fixture server's build says otherwise. */
  database?: string;
  /** The wait before each request; downloadSeasons' 1 to 3 s unless a test passes another. */
  pause?: () => Promise<void>;
}

/** Open the panel, replacing one a previous click left open. */
export function openPanel(version: string, options: PanelOptions): void {
  document.getElementById(ID)?.remove();
  const host = document.createElement('div');
  host.id = ID;
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${STYLE}</style>${TEMPLATE}`;
  // Custom properties pass into the shadow root; :host's `all: initial` leaves them be.
  for (const [name, value] of Object.entries(fit(window.visualViewport) ?? {})) {
    host.style.setProperty(name, value);
  }
  document.body.append(host);
  void panel(root, host, version, options);
  void offerUpdate(root, version, options.site);
}

async function panel(
  root: ShadowRoot,
  host: HTMLElement,
  version: string,
  { pause, database = FREE_FLIGHT_DB }: PanelOptions,
): Promise<void> {
  const $ = <T extends HTMLElement>(selector: string): T => root.querySelector<T>(selector)!;
  const lead = $('.lead');
  const list = $('ul');
  const go = $<HTMLButtonElement>('.go');
  const alt = $<HTMLButtonElement>('.alt');
  const hint = $('.hint');
  const close = $<HTMLButtonElement>('.close');
  const copy = $<HTMLButtonElement>('.copy');
  const choice = cleanChoice(root, version);
  const publish = uploadChoice(root, () => update());
  $('.version').textContent = `v${version}`;

  const say = (text: string, tone?: 'error'): void => {
    lead.textContent = text;
    if (tone) lead.dataset.tone = tone;
    else delete lead.dataset.tone;
  };
  const folderPicker = canPickFolder();
  const report: string[] = [`version: ${version}`];
  let names: string[] = [];
  let rows: Row[] = [];
  let folder: Folder | undefined;
  let running: AbortController | undefined;
  let refused = false;

  close.onclick = () => host.remove();
  copy.onclick = () => {
    const text = redact(report.join('\n'), names);
    navigator.clipboard.writeText(text).then(
      () => (copy.textContent = 'Report copied'),
      () => (copy.textContent = 'Copy failed'),
    );
  };

  /** Run `work` with the page marked busy, so a second click can't send requests alongside it. */
  const exclusive = async <T>(work: () => Promise<T>): Promise<T> => {
    document.documentElement.dataset[BUSY] = '1';
    close.disabled = true;
    try {
      return await work();
    } finally {
      delete document.documentElement.dataset[BUSY];
      close.disabled = false;
    }
  };

  /** A stop the pilot can't undo by clicking again: a refusal or a lapsed session. */
  const refuse = (err: unknown): void => {
    refused = true;
    document.documentElement.dataset[REFUSED] = '1';
    const lapsed = err instanceof XContestError && err.code === 'not-logged-in';
    say(
      lapsed
        ? 'You are not logged in to XContest. Log in, reload the page, then click the bookmark again.'
        : `${message(err)}. Nothing more is sent; reload the page later to try again.`,
      'error',
    );
  };

  const update = (): void => {
    const n = rows.filter((r) => r.box.checked).length;
    const seasons = `${n} ${n === 1 ? 'season' : 'seasons'}`;
    const upload = publish.read();
    const also = upload === 'on' ? ', then upload the flights' : '';
    if (running) {
      go.textContent = 'Stop';
      go.dataset.stop = '';
    } else {
      delete go.dataset.stop;
      go.textContent =
        n === 0
          ? 'Tick a season to download'
          : upload === 'unagreed'
            ? 'Agree to CC0 to upload'
            : folderPicker && !folder
              ? `Choose a folder and download ${seasons}${also}`
              : folder
                ? `Download ${seasons} to ${folder.name}${also}`
                : `Download ${seasons}${also}`;
    }
    go.disabled = refused || (!running && (n === 0 || upload === 'unagreed'));
    alt.hidden = !folderPicker || !!running || !!folder;
    alt.disabled = go.disabled;
    for (const r of rows) r.box.disabled = !!running;
    choice.lock(!!running);
    publish.lock(!!running);
  };

  // One request: my-flights, for the season list and the report.
  try {
    const found = await exclusive(() => probe(fetchSameOrigin, myFlights()));
    names = pilotNames(found);
    report.push(formatProbe(found, { directoryPicker: folderPicker }));
    rows = seasonsOrPage(found.seasons, found.url).map((season) => addRow(list, season, update));
  } catch (err) {
    report.push(`stopped: ${message(err)}`);
    copy.hidden = false;
    if (isRefusal(err)) refuse(err);
    else
      say(
        `Could not read My flights: ${message(err)}. Click the bookmark again to retry.`,
        'error',
      );
    return;
  }

  say(
    rows.length === 1
      ? 'One season on your account.'
      : `${rows.length} seasons on your account. Untick any you don't want.`,
  );
  hint.textContent = folderPicker
    ? 'Your browser asks once for a folder and for permission to save in it. Seasons already in it are skipped, so running it again picks up where it stopped; the current season is always fetched fresh. One request at a time, with a short pause between them.'
    : 'Each season saves as a normal download, and your browser may ask once to allow several. One request at a time, with a short pause between them.';
  list.hidden = hint.hidden = copy.hidden = false;
  choice.show();
  publish.show();
  $('.actions').hidden = false;
  update();

  const run = async (toFolder: boolean): Promise<void> => {
    const picked = rows.filter((r) => r.box.checked);
    const upload = publish.read();
    if (running || !picked.length || upload === 'unagreed') return;
    // Taken before the first await, so a double-click can't start a second
    // run alongside this one, and Close and the bookmark wait for it.
    const stop = (running = new AbortController());
    update();
    const clean = choice.read();
    report.push(`clean: ${choice.describe()}`, `upload: ${upload}`);

    const files = new Map<string, number | undefined>();
    const results: SeasonResult[] = [];
    let current: Row | undefined;
    try {
      await exclusive(async () => {
        let save: Save = saveAsDownload;
        let saved: SavedFile[] = [];
        if (toFolder) {
          try {
            // First thing in the click: the picker needs the gesture.
            folder ??= await pickFolder();
            if (folder) saved = await filesIn(folder);
          } catch (err) {
            folder = undefined;
            throw new Error(`could not use that folder (${message(err)}); choose another one`);
          }
          if (!folder) return; // the pilot closed the picker
          save = saveToFolder(folder);
        }
        const from = folder;
        const counting: Save = async (name, bytes) => {
          files.set(name, zipEntries(bytes));
          await save(name, bytes);
        };
        for (const r of picked) setStatus(r, 'waiting');

        await downloadSeasons(
          picked.map((r) => r.season),
          {
            // Stop also cancels the request in flight; cancelling isn't a retry.
            get: (url) => fetch(url, { credentials: 'same-origin', signal: stop.signal }),
            save: counting,
            saved,
            signal: stop.signal,
            pause,
            clean,
            ...(upload === 'on' && {
              upload: {
                // Wrapped: a browser's fetch must be called on the window.
                post: postTo(database, (url, init) => fetch(url, init), stop.signal),
                read: (name: string) =>
                  from ? readFrom(from, name) : Promise.reject(new Error('no folder')),
              },
            }),
            onProgress: (p) => {
              if (p.type === 'start') {
                current = picked[p.index];
                if (current) setStatus(current, 'downloading…', 'busy');
                say(`Season ${p.season.year ?? 'shown'}, ${p.index + 1} of ${p.total}.`);
                return;
              }
              if (p.type === 'upload') {
                if (current) setStatus(current, `uploading ${p.flight} of ${p.total}…`, 'busy');
                return;
              }
              const { result } = p;
              const failed = result.status === 'failed' || result.upload?.reason !== undefined;
              results.push(result);
              report.push(formatResult(result, files));
              if (!current) return;
              const where = toFolder ? 'folder' : 'downloads';
              setStatus(current, rowStatus(result, files, where), failed ? 'error' : 'done');
              // Done with it: a second click only sends what is left.
              if (!failed) current.box.checked = false;
              current = undefined;
            },
          },
        );
        say(summary(results, toFolder ? folder : undefined));
      });
    } catch (err) {
      const byPilot = stop.signal.aborted;
      report.push(`stopped: ${byPilot ? 'by the pilot' : message(err)}`);
      if (current) setStatus(current, 'stopped', byPilot ? undefined : 'error');
      if (isRefusal(err)) refuse(err);
      else if (byPilot) say('Stopped. Click Download to fetch the rest.');
      else say(`Stopped: ${message(err)}. Click Download to try the rest again.`, 'error');
    } finally {
      for (const r of picked) if (r.status.textContent === 'waiting') setStatus(r, '');
      running = undefined;
      update();
    }
  };

  go.onclick = (event) => {
    if (running) {
      // The second click of a double-click on Download is not a Stop.
      if (event.detail > 1) return;
      running.abort();
      go.disabled = true;
      go.textContent = 'Stopping…';
      return;
    }
    void run(folderPicker);
  };
  alt.onclick = () => void run(false);
}

/** A link to the install page in the footer, when a newer version is out. */
async function offerUpdate(root: ShadowRoot, version: string, site: string): Promise<void> {
  const latest = await latestVersion(new URL('latest.json', site).href);
  if (!latest || !isNewer(latest, version)) return;
  const link = root.querySelector<HTMLAnchorElement>('.update')!;
  link.href = site;
  link.textContent = `Version ${latest} is out: get the new bookmark`;
  link.hidden = false;
}

function addRow(list: HTMLElement, season: Season, onChange: () => void): Row {
  const li = document.createElement('li');
  const label = document.createElement('label');
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = true;
  box.onchange = onChange;
  const year = document.createElement('span');
  year.className = 'year';
  year.textContent = season.year ?? 'This season';
  label.append(box, year);
  if (isCurrentSeason(season)) {
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = 'current';
    label.append(tag);
  }
  const status = document.createElement('span');
  status.className = 'status';
  li.append(label, status);
  list.append(li);
  return { season, box, status };
}

function setStatus(row: Row, text: string, tone?: 'busy' | 'done' | 'error'): void {
  row.status.textContent = text;
  if (tone) row.status.dataset.tone = tone;
  else delete row.status.dataset.tone;
}

/** `folder` is where the run saved, or undefined for plain downloads. */
function summary(results: readonly SeasonResult[], folder: Folder | undefined): string {
  const count = (status: SeasonResult['status']): number =>
    results.filter((r) => r.status === status).length;
  const parts = [
    count('saved') &&
      `${count('saved')} ${folder ? `saved to ${folder.name}` : 'sent to your downloads'}`,
    count('skipped') && `${count('skipped')} already there`,
    count('empty') && `${count('empty')} with nothing to export`,
    count('failed') && `${count('failed')} failed (still ticked: click Download to try again)`,
    ...uploadParts(results),
  ].filter(Boolean);
  // The browser may still block a download after we hand it over.
  const blocked =
    !folder && count('saved') > 1
      ? ' If your browser blocked some, tick those seasons and click Download again.'
      : '';
  return `Done: ${parts.join(', ')}.${blocked}`;
}

/** The uploads of a run in a few words, or nothing when none was asked for. */
function uploadParts(results: readonly SeasonResult[]): string[] {
  const uploads = results.flatMap((r) => (r.upload ? [r.upload] : []));
  if (!uploads.length) return [];
  const online = uploads.reduce((n, u) => n + u.added + u.known, 0);
  const failed = uploads.some((u) => u.reason !== undefined);
  return [
    `${online} ${online === 1 ? 'flight' : 'flights'} on Free Flight Database`,
    ...(failed ? ['some not uploaded (still ticked: click Download to try again)'] : []),
  ];
}

/** The session cookie rides along because the request is same-origin. */
const fetchSameOrigin: Get = (url) => fetch(url, { credentials: 'same-origin' });

/** The current season's my-flights on whichever XContest host the pilot is on. */
function myFlights(): string {
  return new URL('/world/en/my-flights/', location.origin).href;
}
