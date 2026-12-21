# xcontest-backup

Unofficial tool that downloads every season of a pilot's own XContest flights as IGC files, from a bookmarklet (no install) or a CLI. Both share `src/core`, which takes the request (`get`) and the storage (`save`) as functions. The plan and checkpoints are in `docs/plan/261219-xcontest-backup.md`; domain terms in `GLOSSARY.md`; decisions in `docs/adr/`.

## Commands

```bash
npm install  # dev tools and the lefthook pre-commit hook
npm test  # all tests (node --test)
node --test test/download.test.mjs  # one file
npm run typecheck  # tsc, no emit; src/core and src/bookmarklet a second time without Node types
npm run build  # _site/: the install page and v/<version>/backup.js (docs/release.md)
npm run serve:fixtures  # a stand-in for XContest on http://localhost:8787, install page at /site/ (docs/bookmarklet.md)
npm run cli -- --help  # the CLI from source; XCONTEST_BACKUP_FIXTURES=http://localhost:8787 points it at the fixtures (docs/cli.md)
npm run build:cli  # _build/cli/: the CLI as one executable for this OS (docs/cli.md)
npm run lint  # oxlint and prettier --check
npm run format  # prettier --write
npx rumdl check README.md  # lint Markdown; the hook runs it with --fix on staged .md
```

## Conventions

- **`src/core` runs in the browser too**, and `src/bookmarklet` only there. No Node built-ins in either, `node:` or bare (oxlint enforces the imports, `tsc -p tsconfig.browser.json` the globals such as `Buffer`); take what you need as a parameter, as `downloadSeasons` takes `get` and `save`.
- **Node runs the `.ts` sources directly.** Imports name the `.ts` file, and only erasable TypeScript is allowed: no enums, namespaces or parameter properties.
- **Tests are `node --test` files in `test/*.test.mjs`** that import `src/` directly. Page fixtures are hand-written in `test/fixtures.mjs`. The panel's tests run in happy-dom (`test/panel.test.mjs`).
- **Every guess about XContest's markup lives in `src/core/xcontest.ts`** as a pure function over HTML, with a test.
- **Say pilot, not user**, in prose and UI copy.
- **A published `backup.js` never changes.** Bookmarks pin it by hash; a change ships as a new version in `package.json` and a new tag ([docs/release.md](docs/release.md)).
- **Write build output to `_site/` (the site) or `_build/` (the CLI), never clean `dist/`.** `dist/` may hold a maintainer's real export.

## Hard constraints

- **Never automate the XContest login** or try to pass its Turnstile check ([ADR 0001](docs/adr/0001-a-person-logs-in.md)). A person logs in; the tool uses the session afterwards.
- **Only the pilot's own my-flights and exports.** No crawling of other pilots, rankings or flight lists.
- **One request at a time, paused, and stop on a refusal** (401, 403, 429). Never add retries for those.
- **Never commit real XContest pages, exports, IGC files, cookies or pilot names.** Fixtures are invented; `examplePilot` is the pilot.
- **Unofficial:** don't use XContest's logo or colours, and keep the "not affiliated" line in the README and on the install page.
