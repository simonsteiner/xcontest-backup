# Publishing on Free Flight Database is a choice, off by default

A pilot who wants to give their flights to research had to download, find the cleaned ZIPs and upload them by hand. [Free Flight Database](https://free-flight-db.org) is a public database of flights under CC0, with an upload API that needs no key. The panel's "Also publish on Free Flight Database" and the CLI's `--upload --cc0` send each season's flights there. Until now this tool uploaded nothing and said so; it still sends nothing unless the pilot asks.

## Decisions

- **Two yeses.** The choice itself, then the release under CC0, which the database asks of everyone. The panel's button stays off until both are ticked, and neither is remembered; the CLI refuses `--upload` without `--cc0` and prints what it means.
- **The text says what publishing means**: anyone can use the flights, a flight can be matched to the pilot by its date and track, copies can't be taken back, and flights that aren't public on XContest go too, as the export holds them.
- **Always cleaned** ([ADR 0005](0005-what-cleaning-removes.md)), whether or not a cleaned copy is saved, so names never leave the computer. The database cleans what it gets again and lists the pilot as Anonymous. The contributor ID isn't sent: the database has no use for it, and it would link a pilot's flights in public.
- **The XContest session never goes there.** Uploads have their own request function (`postTo` in `src/core/upload.ts`), with no cookies and no referrer.
- **The backup comes first.** A season is saved before its flights are sent. A failed upload is said on its season and ends the uploads, never the run.
- **One flight per request, one at a time**, which is what the API takes. The pauses between requests are for XContest and don't apply here. Any answer that is no verdict on the flight (a 429, a 5xx, no answer) ends the uploads without a retry.
- **A links file per season**, `xcontest-<year>-free-flight-db.csv`. Nothing links an anonymous flight to its pilot, so they need the links to have one removed. It holds the date and time of each flight, never the login.
- **The links file also marks a season as sent.** A past season whose file was written after the season closed isn't sent again. An upload that ended early saves what it has as `…-free-flight-db-partial.csv`, which marks nothing: the next run sends the season again, and the database answers with the existing link for each flight it holds, as it compares the fixes.
- **A season already in the folder is read from there**, not fetched from XContest again.

## Considered options

- **Point pilots to the database's upload page**, which takes several ZIPs. No code here, but more steps, and on a phone hard to do.
- **A separate `upload` command** that sends a folder. Works for the CLI only, and the panel would need its own way.
- **Ask for the pilot's name to be published too.** The database can, but cleaning is what this project stands for; a pilot who wants their name there can use its upload page.

## Consequences

- The README and the install page no longer say "No uploading", but that nothing is uploaded unless the pilot asks.
- The panel depends on the database allowing requests from other sites (CORS), which it does since 2026-12-23.
- A folder shared by two pilots: the links file names no login, so the second pilot's past seasons would count as sent. Use a folder each.
- `XCONTEST_BACKUP_FIXTURES` and the fixture server's build send uploads to the fixture server, so trying things out publishes nothing.
