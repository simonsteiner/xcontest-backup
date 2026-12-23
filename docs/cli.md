# The command-line tool (checkpoint 5)

`xcontest-backup` downloads every season into a folder, with a session the pilot pastes ([ADR 0004](adr/0004-the-cli-takes-a-pasted-session.md)). The pilot's steps are in the [README](../README.md#the-command-line-tool).

## How it fits together

- **`src/cli/main.ts`** holds `run(io)`: the commands, with the terminal, the network, the pause and Ctrl-C all passed in, so `test/cli.test.mjs` runs it whole against the fixture account. **`src/cli/bin.ts`** passes the real ones.
- **The session** (`src/cli/session.ts`): `parsePaste` (`src/cli/paste.ts`) takes the cookie and the User-Agent out of a "Copy as cURL" from Chrome (bash or cmd), Firefox or Safari. A copy of a request to any host but xcontest.org is refused, so no other site's cookies go to XContest. `session` checks it with one request to my-flights before saving it as `session.json`, mode 600, in a folder it creates with mode 700 (one that exists already keeps its mode): `~/.config/xcontest-backup/` (or `$XDG_CONFIG_HOME`), `~/Library/Application Support/xcontest-backup/`, `%APPDATA%\xcontest-backup\`, or `$XCONTEST_BACKUP_CONFIG`.
- **Downloading** is `downloadSeasons` from `src/core`, as in the bookmarklet: one request at a time, a 1 to 3 s pause before each, a stop at the first refusal. `get` is plain `fetch` with the cookie and the browser's User-Agent. Without a saved session, a person at the terminal is asked to paste one (saved once my-flights answers logged in); a script is told to run `session`.
- **The folder** (`src/cli/folder.ts`) is `--out`, or the current folder. Each ZIP is written as `<name>.part` and renamed when complete. Skipping works as in the bookmarklet's folder: a past season whose export is there, written after the season closed and naming the pilot's login, is skipped without a request.
- **`--clean`** passes `clean` to `downloadSeasons`, which saves each season's export as it came and, beside it, `xcontest-<year>-clean.zip` with a `manifest.json` ([ADR 0005](adr/0005-what-cleaning-removes.md)). The contributor ID in it is made once and kept as `contributor-id` in the config folder (`src/cli/contributor.ts`); the run prints it, and says the result is pseudonymous, not anonymous.
- **`--upload --cc0`** passes `upload` to `downloadSeasons`, which sends each season's flights, cleaned, to Free Flight Database and saves their links ([ADR 0006](adr/0006-publishing-on-free-flight-database.md)). Without `--cc0` it prints what publishing means and sends nothing. With `XCONTEST_BACKUP_FIXTURES`, uploads go to the fixture server.
- **`probe`** prints the same redacted report as the panel's "Copy report" (`src/core/report.ts`).

## How a run ends

| What happened | Exit code | It says |
|---|---|---|
| Every season saved, skipped or empty | 0 | `Done: …` |
| A season failed (an odd status, not a ZIP), the rest went on | 1 | that season's line, and `run again to retry them` |
| An upload failed; every season is still saved | 1 | why, on that season's line, and `run again to send them` |
| 401 or a bounce to the login form | 1 | the session isn't logged in: run `session` with a fresh copy |
| 403 or 429 | 1 | nothing more was sent; try again later |
| The network drops, or a write fails | 1 | why, and that running it again fetches the rest |
| `--year` names a season the account lacks, a bad option, or `--upload` without `--cc0` | 2 | the seasons there are, or the usage |
| Ctrl-C | 130 | stopped; running it again fetches the rest |

## The executables

`npm run build:cli` (`scripts/build-cli.mjs`) makes one for the OS and CPU it runs on, in `_build/cli/`:

1. esbuild bundles `src/cli/bin.ts` into one CommonJS file. Node 24's single executable applications run CommonJS only.
2. `node --experimental-sea-config` turns it into a blob, without the experimental-feature warning, code cache or snapshot.
3. postject injects the blob into a copy of the running `node`. On macOS the copy is unsigned first and ad-hoc signed after, which Apple silicon requires to run it at all.
4. It runs the result with `--version`, and writes `<file>.sha256`.

`.github/workflows/cli.yml` does that on ubuntu, macos (arm64) and windows runners. `ci.yml` calls it on every PR, so the artifacts of a PR's run (`cli-<runner>`) hold executables to try before a release. `release.yml` attaches them to the tag's release ([release.md](release.md)). Each is about 120 MB, since it is a whole Node.js. They are unsigned: SmartScreen and Gatekeeper warn once, and the README says how to get past each. On Windows postject warns "The signature seems corrupted!": injecting breaks node.exe's own signature, as Node's docs expect, and the file runs unsigned. The first CI run (2026-12-20) built all three, and each answered `--version` on its own runner. Intel Macs aren't built: Node tests single executables on arm64 macOS only.

## Smoke run without XContest

```bash
npm run serve:fixtures
export XCONTEST_BACKUP_CONFIG=/tmp/xcb-config XCONTEST_BACKUP_FIXTURES=http://localhost:8787
echo "curl 'https://www.xcontest.org/world/en/my-flights/' -b 'xc_session=fixture' -H 'user-agent: Fixture/1.0'" | npm run cli -- session
npm run cli -- --out /tmp/xcb-out          # or the built _build/cli/xcontest-backup-<os>-<arch>
```

`XCONTEST_BACKUP_FIXTURES` sends the requests to the fixture server instead of XContest, and only to a localhost address. The run on 2026-12-20, from source and then the built Linux executable:

- `session` with that paste: `Logged in: 4 seasons on your account`, `session.json` at mode 600. The same paste with a localhost URL was refused (`that request went to localhost`).
- A download into an empty folder: 2026, 2025 and 2023 saved (3 files each), 2024 `nothing to export`, `Done: 3 saved, 1 with nothing to export.` The 7 requests took 14 s.
- Ctrl-C during the second season: `Stopping…`, `Stopped. Run it again to fetch the rest.`, exit 130, only 2026 in the folder and no `.part` left.
- The executable: `--year 2025` saved one season; `probe` printed the redacted report; `--year 2019` named the seasons there are.

## The maintainer's run on XContest

With the executable from a PR's `cli-<runner>` artifact, or the release:

1. `xcontest-backup session`, then paste a "Copy as cURL" of My flights from each browser you use. Expect `Logged in: 8 seasons`.
2. `xcontest-backup --out <new folder>`: every season with flights saved, as in the bookmarklet's run.
3. Run it again: past seasons `already there`, only the current one fetched.
4. `xcontest-backup probe`: no name or token in the report.
5. `xcontest-backup --clean --year <a past season> --out <another folder>`: the export as it came and `xcontest-<year>-clean.zip`, every flight opening in a viewer with no name in its headers, and a `manifest.json` with the contributor ID the run printed.
6. On macOS and Windows, note what Gatekeeper or SmartScreen asked, and whether the README's steps got past it.
