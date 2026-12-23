# Plan: Backup for XContest

Download every season of your own XContest flights (unofficial, not affiliated with XContest) as IGC files, in one click or one command, and optionally strip personal data before you share them.

Pilots own their flight data. This tool gets it out of XContest for the pilot, in the pilot's own logged-in session, so they can keep it, move it, or donate it to research.

## Goals

- **One click in the browser** (bookmarklet): no install, no login handling, works wherever the pilot is already logged in to XContest.
- **One command on the computer** (CLI): `xcontest-backup` downloads every season, `xcontest-backup --year 2024` one season. The pilot logs in in their own browser and pastes a DevTools "Copy as cURL" once per session ([ADR 0004](../adr/0004-the-cli-takes-a-pasted-session.md)).
- **Optional personal data removal**, shared by both front ends.
- One public repo, MIT licensed. The install page and bookmarklet ship on GitHub Pages; CLI binaries ship as GitHub Releases.

## Non-goals

- **Automating the XContest login.** The login form is guarded by Cloudflare Turnstile on purpose. A person always logs in; the tool never sees a password and never tries to pass the check itself.
- **Other pilots' flights.** Only the pilot's own my-flights exports, one request per season. No crawling, no ranking scrapes.
- **Hosting donated data.** This repo produces clean files, and since [ADR 0006](../adr/0006-publishing-on-free-flight-database.md) can send them to Free Flight Database when the pilot asks; it stores nothing itself.

## How it works

### The one seam

Both front ends share `src/core`. They differ only in how a request carries the session and where a file lands, so core takes those as functions:

```ts
const seasons = await listSeasons(get);           // also the session check
const picked = pickSeasons(seasons, 'all');       // or 'current', or ['2024', '2025']
await downloadSeasons(picked, { get, save, onProgress });

get:  (url) => Promise<Response>                  // bookmarklet: same-origin fetch; CLI: fetch with cookie + UA
save: (name, bytes) => Promise<void>              // bookmarklet: folder picker or download; CLI: write to --out
```

Core reads the season picker on my-flights (every season the account has, so no year is ever guessed), finds each season's export link (`Download: IGC`; the page's notes say its table holds every claimed flight, non-public and rejected ones included, and some accounts also see an `ALL IGC` beside it while others don't, for a reason nobody has found yet; what it holds hasn't been checked either, so `exportLink` never picks it, see [ALL IGC](#all-igc)), checks the ZIP magic bytes, sanitizes the server's filename, and optionally cleans the archive. Seasons are fetched one after another with a short random pause. On a 401, 403 or 429 it stops instead of retrying. A `get` or `save` that throws (the network, a full disk) also ends the run, as an `XContestError` with code `network` or `save`, since the next season would most likely meet the same cause; a front end may offer to run again, which skips what was saved. Only a refusal is never offered again.

### ALL IGC

Known on 2026-12-22, all of it second-hand: free-flight-db's upload page tells pilots to click `ALL IGC` and shows a cropped picture of `Download: IGC | ALL IGC`. The maintainer's account has never shown it.

- **What it holds isn't known.** The best guess, from its name: every season at once.
- **When it shows isn't known.** The best guess: only below some number of flights, because one ZIP of everything grows too big. The maintainer's account, with 810 flights over 7 seasons, doesn't show it. If both guesses hold, each season's `IGC` is complete and nothing is missed.
- **It is never fetched**, not even on a page without a plain `IGC`: every season at once would be saved as that one. "Copy report" and `probe` say when a page has it and where it leads (`allIgc`), with parameter names and no values.
- **No warning to the pilot.** If the guesses hold, most accounts show the link and lack nothing, so a warning would be a false alarm for them.
- **What would settle it:** from an account that shows it, whether its ZIP spans seasons. If it does, it could be a single download for a first backup. If it holds one season with more flights than `IGC`, use it instead.

### Bookmarklet

- The install page has a "Backup for XContest" link the pilot drags to the bookmarks bar once.
- The bookmark is a short loader: it adds a `<script>` from `https://simonsteiner.github.io/xcontest-backup/v/<version>/backup.js` with an `integrity="sha384-..."` hash. XContest's my-flights sent no Content-Security-Policy header to a logged-out request (checked 2026-12-19), and checkpoint 2 confirmed the logged-in page has none either.
- The script runs inside the pilot's logged-in session, so fetches to xcontest.org carry the session cookie automatically. No token handling at all.
- A panel in a shadow root (isolated from XContest's CSS) lists every season with checkboxes, all ticked, and an "Also save a copy without personal data" toggle ("Remove personal data" in 0.3.0), off until ticked.
- Saving: on Chromium, `showDirectoryPicker` writes all ZIPs into one folder and skips files already there, so a re-run resumes. Elsewhere each ZIP is a normal download (the browser asks once to allow multiple downloads).
- Security: the script runs with the pilot's XContest session, so the hash pins the exact released file. Old versions stay published under `v/<version>/` ([ADR 0002](../adr/0002-old-versions-live-on-releases.md)); a new release means re-dragging the bookmark. The panel says when a newer version is out, from one cookieless request for `latest.json` on the install site ([ADR 0003](../adr/0003-ask-pages-for-the-latest-version.md)); otherwise the script talks only to xcontest.org.
- Phones: bookmarklets work but are fiddly to install, and Chrome on Android only runs one picked from the address bar's suggestions, not from the bookmarks list (found on 2026-12-20; the install page says so). XContest has no mobile layout, so a phone shows the page zoomed out; the panel undoes that zoom (`src/bookmarklet/fit.ts`). A browser extension with the same panel is the fallback if it matters.

### CLI

1. Load the saved session (cookie and User-Agent, mode 600 in the config dir) and try my-flights.
2. If it is missing or expired, ask for a paste: the pilot logs in to XContest in their own browser, opens DevTools, copies any request to xcontest.org "as cURL" and pastes it. `parsePaste` (`src/cli/paste.ts`) keeps the cookie and the User-Agent; the tool checks them against my-flights and saves them.
3. Download with plain `fetch`, as the original script does.

A browser window of the CLI's own, with the cookies read over its debugging port, was the first plan; Turnstile refused that window in checkpoint 4 ([the spike record](261220-cli-login-spike.md)).

Commands: `xcontest-backup [--year YYYY ...] [--out DIR] [--clean]`, `xcontest-backup session` (paste a new session), `xcontest-backup probe`, `xcontest-backup logout` (deletes the saved session).

Packaging: Node 24 single executable applications (a CommonJS bundle injected with postject), built on a three-OS matrix (Linux x64, macOS arm64, Windows x64) and attached to the release. Unsigned binaries trigger Windows SmartScreen and macOS Gatekeeper; the README shows how to get past each. Signing is a later decision.

### Removing personal data

Pseudonymous, not anonymous: a public XContest flight can be matched by its date and track. The UI says so. One choice, on or off; the track stays whole, for analysis of takeoffs and landings ([ADR 0005](../adr/0005-what-cleaning-removes.md)).

| Where | Holds | Default |
|---|---|---|
| `HFPLT`, `HFCM2`, `HFCID` headers | pilot, co-pilot, competition ID | removed |
| `HFGID` header, A record serial | glider registration, logger serial | removed |
| `SN:` in any header, `HFCCL` with 6+ digits | a logger serial or ID kept outside the A record | removed |
| `HOSIT` header | site, which can be a home | removed |
| `HFGTY` header | glider model | kept |
| L records | free-text comments, app IDs | removed |
| lines that start with no capital letter (no IGC record) | a copy of the pilot's profile | removed |
| G record | security signature, invalid after any edit | removed |
| C records | declared task, whose points can be a home | removed |
| file names | XContest username | renamed to date, time and a content hash |
| archive name | XContest username | `xcontest-<year>-clean.zip` |
| B records | the track, with takeoff and landing | kept whole |
| `manifest.json` | what was done, and a random contributor ID | added |

Cleaning runs in core (`src/core/igc.ts`, `src/core/clean.ts`), so the bookmarklet and the CLI produce identical files. Archives are rewritten with fflate. A header keeps its label and loses its value; the details and the reasons are in [ADR 0005](../adr/0005-what-cleaning-removes.md).

## What we borrow

### From our reference project (our own code, relicensed MIT)

| Piece | Becomes |
|---|---|
| The XContest download script: `seasonLinks`, `exportLinks`, `filename`, `sanitize`, the logged-in check, the ZIP magic check | `src/core/xcontest.ts`, with its existing tests |
| The script's `parsePaste` | `src/cli/paste.ts`, as only the CLI reads a paste |
| The ADR on manual login and Turnstile | `docs/adr/0001-a-person-logs-in.md` |
| The IGC parser (`parseIgc`) | not needed: cleaning works line by line on the bytes ([ADR 0005](../adr/0005-what-cleaning-removes.md)) |
| `sha256Hex` | not needed: `crypto.subtle` names the cleaned flights |
| Dependency-free ZIP reader and its tests | only if we drop fflate for reading |
| Tooling | `node --test` on `test/*.test.mjs`, `.ts` specifiers run directly by Node, lefthook with the shared token-budget and dash hooks and rumdl, oxlint, prettier, AGENTS.md, GLOSSARY.md, ADRs |

### From other projects (none has a license, so ideas only, our own code)

| Project | Idea |
|---|---|
| d542east/paraglider-hours-tracker | A bookmarklet as the no-install path, built from source and unit-tested; a drag-to-bookmarks install page |
| rappakos/paraglider-stats | `showDirectoryPicker` with resume by skipping files already saved; random pauses between requests |
| o-kazmir/xcontest-saver | A "what it does not do" section in the README; only acts on a click |
| cjessett/xcontest-pipeline | Stop on errors, never hammer an access denial |

### Libraries

- `fflate` (MIT): read and write ZIPs in the browser and in Node.
- `esbuild`: bundle the bookmarklet.
- Nothing else at runtime. The CLI uses Node's built-in `fetch`.

## Layout

```text
src/core/        html.ts, xcontest.ts, download.ts, probe.ts, report.ts, igc.ts, clean.ts (isomorphic: no Node built-ins, enforced by oxlint and a type check without Node types)
src/bookmarklet/ loader.ts, backup.ts, host.ts, panel.ts, panel-style.ts, fit.ts, clean-options.ts, save.ts, report.ts, version.ts (browser only, same rule)
scripts/         build.mjs (the site into _site/), build-cli.mjs (the executables into _build/), serve-fixtures.mjs (a local stand-in for XContest)
src/cli/         paste.ts, session.ts, contributor.ts, folder.ts, args.ts, main.ts, bin.ts
site/            index.html and de/index.html (install page, how it works, privacy), style.css
test/            *.test.mjs, with hand-written my-flights fixtures (fixtures.mjs) and invented IGC flights (igc-fixtures.mjs)
docs/            bookmarklet.md, cli.md, release.md, plan/ (this plan and the two spike records), adr/
```

## Release

- A `v*` tag runs one workflow: test, build the bookmarklet, compute its SRI hash, render the install page with that hash, attach `backup.js` to the GitHub Release, deploy Pages with every release's `backup.js` put back under `v/` ([docs/release.md](../release.md)), and attach the three CLI executables with their `.sha256` to the same release.
- Workflows pin actions by SHA and grant the least permissions (Pages: `pages: write`, `id-token: write`; release: `contents: write`).

## Checkpoints

Each one ends with a pushed PR, a short summary, and a stop until told to continue.

1. **Skeleton and core** (done). Repo, tooling, core ported from the reference script with its tests, `downloadSeasons` against fixtures. No network.
2. **Bookmarklet spike (gate).** An unstyled bookmarklet the maintainer clicks on their own account: list seasons, download one ZIP, confirm it opens. If XContest blocks it, rethink before going further. Passed on 2026-12-19; the answers are in [the spike record](261219-bookmarklet-spike.md).
3. **Bookmarklet for real.** Panel, folder picker and download fallback, install page, Pages deploy on tag. Built and smoke-run against the fixtures on 2026-12-19 ([bookmarklet.md](../bookmarklet.md)), released as v0.1.0 and run by the maintainer on XContest on 2026-12-20: all 8 seasons listed, the 7 with flights saved.
4. **CLI login spike (gate).** Does an XContest login pass in a Chrome window started with a debugging port and no client attached? Yes: build automatic pickup. No: ship the paste flow only. Failed on 2026-12-20: Turnstile answered "Verification failed" in Chrome on Linux, so the CLI takes a pasted session ([the spike record](261220-cli-login-spike.md), [ADR 0004](../adr/0004-the-cli-takes-a-pasted-session.md)).
5. **CLI and binaries.** Commands above with the paste handover, release matrix, README install and "Copy as cURL" steps per OS and browser. Built and smoke-run against the fixtures on 2026-12-20 ([cli.md](../cli.md)) and released as v0.2.0 the same day. The maintainer's run on XContest, macOS and Windows is still to come.
6. **Personal data removal.** `clean.ts`, the toggle and `--clean`, fixtures proving every row of the table above. Built on 2026-12-20 ([ADR 0005](../adr/0005-what-cleaning-removes.md)): one choice, the track kept whole, a manifest with a contributor ID. Checked on the maintainer's real 2026 export locally (165 flights, every fix kept, no login or pilot name left, 3 s), and smoke-run in Chrome and with the built executable against the fixtures.

## Open questions

- Publish to npm as well, for `npx xcontest-backup`? Cheap to add after checkpoint 5.
- Sign the binaries? Costs money every year; decide once people use them.
- Write to XContest about the project before or after the first release?
