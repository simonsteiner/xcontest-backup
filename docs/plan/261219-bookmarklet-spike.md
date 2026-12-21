# Bookmarklet spike (checkpoint 2)

A throwaway bookmarklet that puts the guesses in `src/core` in front of the real, logged-in my-flights page before the real panel is built. It is the gate in [the plan](261219-xcontest-backup.md): if XContest blocks it, rethink before checkpoint 3.

**Retired in checkpoint 3.** The [bookmarklet](../bookmarklet.md) replaced it, and its report lives on behind the panel's "Copy report". `spike.ts` and `npm run build:spike` are gone; this page stays as the record of what the gate found. The code it describes is at commit `df7121c`.

## What it does

`src/bookmarklet/spike.ts`, bundled whole into a `javascript:` URL by `scripts/build-spike.mjs`, so nothing has to be hosted yet.

1. It refuses to run anywhere but xcontest.org (and localhost, for the smoke run below).
2. It calls `probe` (`src/core/probe.ts`): one same-origin request to my-flights. The panel shows:
   - the seasons on the picker;
   - the export link `downloadSeasons` would use, and every other candidate with its score;
   - the response headers that would stop checkpoint 3's loader from adding a `<script>` (CSP, framing, cross-origin);
   - a `<meta>` CSP if there is one;
   - whether the browser has the folder picker.
3. It asks the browser whether the page lets in a `<script>` from GitHub Pages, as checkpoint 3's loader needs. It adds one and listens for a CSP violation; a 404 still counts as allowed. Reading the headers isn't enough, because a bookmarklet often runs even where the page's CSP stops the scripts it adds. The script carries the SRI hash of an empty file, so whatever comes back never runs.
4. On request, it downloads one season through `downloadSeasons`, saves the ZIP as a normal download, and reports the file name, size and how many files the ZIP's directory lists.
5. The report masks the pilot before it is shown, so it can be pasted into an issue or PR. It masks the login read off the page's flight links, in any case, and also the shapes XContest uses (`detail:<login>/`, `igc.<login>.world`). It also masks tokens: the real export link carries a `?token=` JWT that names the pilot's XContest id and downloads their flights until it expires.
6. It holds to the politeness rules:
   - One run talks to XContest at a time: a second click on the bookmark while requests are running only shows an alert.
   - After a refusal or a lapsed session, the download button stays off until the page is reloaded.

## Running it on XContest (the maintainer)

```bash
npm run build:spike  # writes dist/spike.html and dist/spike.js
```

Open `dist/spike.html` in the browser you use for XContest and follow its steps: drag the link to the bookmarks bar, open My flights logged in, click it, download one season with flights, open the ZIP, copy the report.

If the click does nothing, the page blocks bookmarklets. Paste `dist/spike.js` into the DevTools console on xcontest.org instead, and note it: checkpoint 3 then needs another way in.

## Smoke run without XContest

```bash
npm run build:spike && npm run serve:fixtures
```

This serves the invented account from `test/fixtures.mjs` on `http://localhost:8787/world/en/my-flights/`: 2026 and 2025 have exports, 2024 is empty. Click the bookmark there, or add `/spike.js` as a script from DevTools. Download 2025, then 2024. The fixture ZIP is only a magic number, so "no ZIP directory found" is expected.

The smoke runs in Chrome on 2026-12-19 gave:

- all three seasons, 2026 shown;
- `/util/igc-zip/season:2026` picked over the flight's own IGC link;
- 2025 saved as `igc.<pilot>.world2025.zip`;
- 2024 reported as having no export link;
- the script check: `allowed (the file is not there yet, as expected)`, and `blocked by CSP (script-src-elem)` once a `<meta>` CSP of `script-src 'self'` was added;
- a 429 faked on the 2025 export stopped the run and left the button off;
- a second click during the probe only raised the alert.

## What the gate needs answered

Record the answers here from the maintainer's run on the real page. The run on 2026-12-19 (Chrome, logged in) passed the gate: the probe on the current season, then one download of 2026.

What the real page showed:

- Headers: only `x-frame-options: SAMEORIGIN`. There is no CSP header and no `<meta>` CSP. Framing doesn't matter here, because nothing frames the page.
- Seasons: 8 on the picker. The shown one is the current season at `/world/en/my-flights/`, and the older ones are at `/<year>/world/en/my-flights/`. Years where the pilot didn't fly are missing.
- The export link is not a ZIP path like the fixtures' `/util/igc-zip/season:<year>`. It is `/util/export/igc/?token=<JWT>`, with the link text `IGC`. It was the only candidate, scored 6. The JWT's claims name the target (`export.igc`), the league, the season (`volume`) and the pilot's id, and the one seen expired about an hour after the report was taken. So each season page has to be fetched right before its export, which is what `downloadSeasons` already does. Never paste the raw token anywhere: it is a working download credential until it expires.
- The folder picker exists.
- The 2026 download saved under the server's name, `igc.<pilot>.world2026.zip`: 15.9 MB holding 165 `.IGC` files (61 MB unpacked), and it opens. The server sends that name, because the token URL has none in it.
- There were no refusals and no other surprises.
- The first report showed the token in full. `redact` now masks it.

| Question | Why it matters | Answer |
|---|---|---|
| Does the bookmark run on the logged-in page? | Checkpoint 3 is a bookmarklet | Yes, the panel came up and probed |
| What does the `script from GitHub Pages` line say, and is there a CSP header or `<meta>`? | The loader adds a script from Pages, pinned by SRI | `allowed`; no CSP header or `<meta>` |
| Does the season list match the picker? | `seasonLinks` | Yes, 8 seasons |
| Is the export link the season's ZIP, and not a flight's IGC? | `exportLink` | Yes: `/util/export/igc/?token=`, a token whose claims name the season and the pilot, not one flight |
| Does the download save under the server's name, and does the ZIP open with the season's flights? | `filename`, `isZip` | Yes: `igc.<pilot>.world2026.zip`, 165 IGC files |
| Any refusal (401, 403, 429) or other surprise? | The politeness rules | None |
