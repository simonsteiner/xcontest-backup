# Bookmarklet (checkpoint 3)

The bookmark a pilot drags from the install page. It replaced the [checkpoint 2 spike](plan/261219-bookmarklet-spike.md).

## How it fits together

- **The bookmark** (`src/bookmarklet/loader.ts`) is a short `javascript:` URL. On xcontest.org it adds one `<script>` for `https://simonsteiner.github.io/xcontest-backup/v/<version>/backup.js`, with `crossorigin` and the file's SHA-384 `integrity`, so the browser runs that exact file or nothing. Anywhere else it only says where to go.
- **backup.js** (`src/bookmarklet/backup.ts`) refuses to run off xcontest.org, while another click is at work, or after a refusal, and otherwise opens the panel.
- **The panel** (`src/bookmarklet/panel.ts`) sits in a shadow root. One request to the current season's my-flights lists every season, all ticked. One button downloads the ticked ones through `downloadSeasons`: one request at a time, a 1 to 3 s pause before each, a stop at the first refusal.
- **Saving** (`src/bookmarklet/save.ts`): on Chromium the pilot picks a folder once and every ZIP is written there. A past season whose export is already in the folder is skipped without a request, so a second click resumes. The current season is always fetched again, and so is a past season whose file was written before the season closed (on 1 November of its year: a World XContest season runs 1 October to 30 September and takes claims for 14 days after a flight, `seasonClosed`), since it may lack the last flights. An empty file, which an unfinished write leaves, doesn't count, nor does another pilot's export in a shared folder: once the run has saved one export it knows the pilot's login from the name, and before that a saved export counts only if every export in the folder names the same login (`doneAlready`). Elsewhere, or with "Save as downloads instead", each ZIP is a normal download, and a season counts as sent to the browser, which may still block it.
- **Also save a copy without personal data** (`src/bookmarklet/clean-options.ts`; "Remove personal data" in 0.3.0), off until ticked. Ticking it shows what goes, that the result is pseudonymous, and the contributor ID this browser keeps in its storage for xcontest.org. A ticked run saves each export as it came and, beside it, the cleaned `xcontest-<year>-clean.zip` with a `manifest.json` ([ADR 0005](adr/0005-what-cleaning-removes.md)); a season is done for it once both are in the folder. "Copy report" says `clean: on` and leaves the ID out.
- **Also publish on Free Flight Database** (`src/bookmarklet/upload-options.ts`), off until ticked; the button then waits for the CC0 box too. After a season is saved, its flights are cleaned and sent one by one (`src/core/upload.ts`), and their links saved as `xcontest-<year>-free-flight-db.csv`. A season already in the folder is read from there ([ADR 0006](adr/0006-publishing-on-free-flight-database.md)). "Copy report" says `upload: on` and holds no links.
- **Newer version**: the panel asks the install site for `latest.json` (`src/bookmarklet/version.ts`), without cookies, and links to the install page when a newer version is out ([ADR 0003](adr/0003-ask-pages-for-the-latest-version.md)). `LATEST=0.2.0 npm run serve:fixtures` fakes one.
- **Copy report** copies a redacted report (the probe of my-flights and a line per season) for a bug report.
- **ALL IGC**: a season's page may also offer one. It is never fetched, only noted in the report ([why](plan/261219-xcontest-backup.md#all-igc)). `ALL_IGC=2025 npm run serve:fixtures` shows one.

## How a run ends

| What happened | The run | The panel |
|---|---|---|
| A season page or export answers some other error, or isn't a ZIP | Goes on | That row says why; it stays ticked |
| 401, 403, 429, or a bounce to the login form | Stops | The button stays off, and another click on the bookmark only alerts until the page is reloaded |
| An upload fails | Goes on without uploading | That row says why; it stays ticked, as do the seasons not sent |
| The network drops, or a save fails | Stops | Says why; clicking again sends only what is left |
| The pilot presses Stop | Cancels the request in flight and sends nothing more | Clicking again sends only what is left |

Finished seasons are unticked as they complete, so "what is left" holds for plain downloads too.

## Tests

`test/panel.test.mjs` opens the panel in a [happy-dom](https://github.com/capricorn86/happy-dom) page on <https://www.xcontest.org> that answers with the fixture account: the season list, plain downloads, a refusal, a double-click, Stop, resuming into a fake folder, and the newer-version link. Only the native folder dialog and a real browser's download prompt are left to the smoke run below.

## Smoke run without XContest

```bash
npm run serve:fixtures                  # or FAIL=2025:429 npm run serve:fixtures
```

`UPLOAD=503 npm run serve:fixtures` makes every upload fail. The server stands in for Free Flight Database too, at `http://127.0.0.1:8787/flights`, so uploads are cross-origin as the real ones are and publish nothing.

The server builds the site in memory with a bookmark that loads `backup.js` from localhost. It serves the invented account from `test/fixtures.mjs` (2026, 2025 and 2023 with three invented flights each, personal data included, from `test/igc-fixtures.mjs`; 2024 with nothing to export) and the install page at <http://localhost:8787/site/>. Drag the bookmark from there, open <http://localhost:8787/world/en/my-flights/> and click it.

The run in Chrome on 2026-12-19, with the folder picker pointed at the origin's private file system (the native dialog can't be driven by a script):

- The bookmark added `/site/v/0.1.0/backup.js` with its `sha384-` integrity, and the panel listed 2026 (current), 2025, 2024 and 2023, all ticked.
- Download into the folder, then Stop during 2025: 2026 was saved (3 files), nothing more was sent, and the panel said "Stopped. Click Download to fetch the rest." (That run predates Stop cancelling the request in flight; then the 2025 request finished first.)
- With a 2025 export placed in the folder, Download again: 2025 "already in the folder" with no request for it, 2024 "nothing to export", 2023 saved. Requests went out 1.5 to 2.5 s apart.
- With `FAIL=2025:429` and "Save as downloads instead": 2026 saved as a download, then the 429 stopped the run with the button off, and a second click on the bookmark only raised the alert.
- The install page at 375 px wide, in dark mode, had no horizontal scroll.

With "Remove personal data" ticked, in Chrome on 2026-12-20 (0.3.0 from a local build): the note showed a contributor ID, kept in the page's storage, and "Save as downloads instead" sent `xcontest-2026-clean.zip`, `xcontest-2025-clean.zip` and `xcontest-2023-clean.zip`, each with 3 flights named like `2026-07-01.12-30-00.e3ce161c3008.igc` and a `manifest.json`.

## The maintainer's run on XContest

After the first release, or against a local build:

1. Drag the bookmark from the install page.
2. On xcontest.org, logged in, click it. Expect all 8 seasons, the current one marked.
3. Download into a new folder. Every season with flights should save as `igc.<pilot>.world<year>.zip` and open.
4. Click Download again with every season ticked: past seasons say "already in the folder", and only the current one is fetched. (The season before the current one is fetched again if its file was saved before that season closed.)
5. Note any refusal or surprise, and paste "Copy report" (it is redacted) into the PR or an issue.
6. Tick "Also save a copy without personal data" and download one season into another folder. The export should be there as it came, and its `xcontest-<year>-clean.zip` should open, every flight in a viewer with its whole track and no name in the headers, and its `manifest.json` should carry the contributor ID the panel showed.

The run on 2026-12-20, with v0.1.0 from the install page in a Chromium browser on Windows, steps 1 to 3 and 5:

- The panel listed 8 seasons: 2027 (current; season 2027 began on 1 October 2026), 2026 to 2021 and 2018. The picker leaves out years without flights.
- The browser asked for the folder, then for permission to edit files in it, once. Its site settings show that as "File editing: Ask", the default.
- All 7 seasons with flights saved and open: 810 IGC files, 59.3 MB in all, from 2027 (8 files, 0.5 MB) to 2026 (165 files, 15.9 MB). 2018 had no export link: listed in the picker, nothing to export.
- No refusal, no other surprise. The redacted report masked the pilot and every token.
- Step 4, the second run that resumes, wasn't reported.

## On a phone

On 2026-12-20, in Chrome on Android, the bookmark saved with its whole `javascript:` code, but opening it from the bookmarks list did nothing. Chrome on Android runs a bookmark's code only when it is picked from the address bar's suggestions (type its name there); the install page's phone steps now say so.

Run that way, v0.1.0 opened the panel on xcontest.org's home page and listed all 8 seasons. Chrome on Android has the folder picker (`browser: folder picker yes` in the report): 2027 saved into the chosen folder (8 files, 0.5 MB), and the pilot stopped the run during 2026. Not yet tried: Safari on iOS, where a bookmark runs from the bookmarks list and there is no folder picker.

XContest has no mobile layout, so a phone shows its 980 px page at about 0.42, and the panel shrank with it: 14 px text read at 6 px. `fit.ts` reads `visualViewport` when the panel opens and, when the page is zoomed out, sets CSS `zoom` to undo it and places the panel 12 px inside the visible part. In Chrome's phone emulation (412 px wide, 2.625 dpr) on the fixture page, the panel came out 388 px wide on screen with 12 px margins and full-size text and buttons, and on a desktop window it is unchanged. Safari's `zoom` may place it differently: untested.
