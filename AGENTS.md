# xcontest-backup

Unofficial tool that downloads every season of a pilot's own XContest flights as IGC files, from a bookmarklet (no install) or a CLI. Both front ends share `src/core`, which takes the request (`get`) and the storage (`save`) as functions: the bookmarklet (`src/bookmarklet`) passes a same-origin `fetch` and a folder or download, the CLI (`src/cli`) a `fetch` with the pasted session and a folder on disk. The bookmarklet ships as a hashed `backup.js` on GitHub Pages, the CLI as single executables on GitHub Releases.
Domain terms are in `GLOSSARY.md`; decisions and their trade-offs are in `docs/adr/`.

## Commands

```bash
npm install  # dev tools and the lefthook pre-commit hook
npm test  # all tests (node --test)
node --test test/download.test.mjs  # one test file
npm run typecheck  # tsc, no emit; src/core and src/bookmarklet a second time without Node types
npm run lint  # oxlint and prettier --check
npm run format  # prettier --write
npx rumdl check .  # lint Markdown; npx rumdl check README.md for one file
npm run build  # _site/: the install page, latest.json and v/<version>/backup.js
npm run serve:fixtures  # a stand-in for XContest on http://localhost:8787, install page at /site/
npm run cli -- --help  # the CLI from source; XCONTEST_BACKUP_FIXTURES=http://localhost:8787 points it at the fixtures
npm run build:cli  # _build/cli/: the CLI as one executable for this OS
```

## Conventions

### Code

- **`src/core` runs in the browser too**, and `src/bookmarklet` only there. No Node built-ins in either; take what you need as a parameter, as `downloadSeasons` (`src/core/download.ts`) takes `get` and `save`.
- **Node runs the `.ts` sources directly.** Imports name the `.ts` file, and only erasable TypeScript is allowed: no enums, namespaces or parameter properties.
- **Every guess about XContest's markup lives in `src/core/xcontest.ts`** as a pure function over HTML, with a test.
- **Cleaning lives only in core** (`src/core/igc.ts`, `src/core/clean.ts`), so the bookmarklet and the CLI write the same bytes. What it removes and keeps is [ADR 0005](docs/adr/0005-what-cleaning-removes.md).

### Tests

- **Tests are `node --test` files in `test/*.test.mjs`** that import `src/` directly.
- **Fixtures are hand-written**: my-flights pages in `test/fixtures.mjs`, IGC flights in `test/igc-fixtures.mjs`. `examplePilot` is the pilot.
- **The panel's tests run in happy-dom** (`test/panel.test.mjs`); the CLI's run `run(io)` whole against the fixture account (`test/cli.test.mjs`).

### Copy

- **Say pilot, not user**, in prose and UI copy.

## Hard constraints

- **Never automate the XContest login** or try to pass its Turnstile check ([ADR 0001](docs/adr/0001-a-person-logs-in.md)). A person logs in; the tool uses the session afterwards.
- **Only the pilot's own my-flights and exports.** No crawling of other pilots, rankings or flight lists.
- **One request at a time, paused, and stop on a refusal** (401, 403, 429). Never add retries for those.
- **Never send the session anywhere but XContest.** The CLI's `get` only goes to my-flights' own origin, and `XCONTEST_BACKUP_FIXTURES` only takes a localhost address. Uploads go through their own `postTo` (`src/core/upload.ts`), without cookies.
- **Never upload unless the pilot asked for it and agreed to CC0**, never a flight that wasn't cleaned, and nothing but flights ([ADR 0006](docs/adr/0006-publishing-on-free-flight-database.md)). Try uploads against the fixture server only: Free Flight Database is public.
- **Never commit real XContest pages, exports, IGC files, cookies or pilot names.** Fixtures are invented.
- **A published `backup.js` never changes.** Bookmarks pin it by hash; a change ships as a new version in `package.json` and a new tag ([docs/release.md](docs/release.md)).
- **Never delete a GitHub Release or its `backup.js`.** The next Pages deploy would drop that version, and every bookmark that loads it stops working ([ADR 0002](docs/adr/0002-old-versions-live-on-releases.md)).
- **Unofficial:** don't use XContest's logo or colours, and keep the "not affiliated" line in the README and on the install page.

For coding agents, `.claude/settings.json` enforces the constraints a single tool call can break. Its deny rules keep agents out of `dist/`, exports and the saved session, and off xcontest.org. Its hook, `.claude/hooks/guard.mjs` (tests in `test/claude-guard.test.mjs`), blocks Bash and browser calls that would read, move or delete `dist/`, force-add ignored files, change or delete a release, contact XContest, or run the CLI without the fixtures and a throwaway session folder. It doesn't read heredoc bodies that are only text, so put a commit message or PR body that names those paths or hosts in one (`git commit -F - <<'EOF'`). If it blocks a call, the constraint is what's in the way: change the approach, not the guard.

## Gotchas

- **Write build output to `_site/` (the site) or `_build/` (the CLI), never clean `dist/`.** `dist/` is git-ignored and may hold a maintainer's real export.
- **`npm run lint` skips Markdown.** Prettier ignores `*.md`; rumdl owns it, and CI runs `npx rumdl check .`.
- **`npm run build:cli` wraps the `node` running it.** The executable is that binary, so build with the Node 24 the release uses.

## Docs

- `README.md`: what the tool does for a pilot, install and use, removing personal data.
- `docs/plan/`: plans and spike records, one per file named `yymmdd-<name>.md`; nothing dated goes in `docs/` itself. `261219-xcontest-backup.md` holds the goals, non-goals, design and checkpoints: read it before adding a feature. The spike records are historical, not current code.
- `docs/bookmarklet.md`: how the bookmarklet fits together, how a run ends, the smoke run against the fixtures.
- `docs/cli.md`: how the CLI fits together, its exit codes, the executables, the smoke run.
- `docs/release.md`: cutting a release: a `v*` tag runs `.github/workflows/release.yml`, which puts `backup.js` and the CLI executables on the GitHub Release and deploys GitHub Pages. CI (`ci.yml`) runs lint, types, tests and builds on every PR.
- `docs/adr/`: decisions and their trade-offs.
