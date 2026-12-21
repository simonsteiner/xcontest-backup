# Glossary

- **my-flights**: XContest's page listing the logged-in pilot's own flights for one season. `https://www.xcontest.org/world/en/my-flights/` is the current season.
- **Season**: one year of XContest's world contest, with its own my-flights URL. Season 2026 ran from 1 October 2025 to 30 September 2026. Older seasons prefix the year: `/2025/world/en/my-flights/`.
- **Current season**: the season my-flights shows without a year in its path. It is still open and gains flights, so it is always downloaded again, never skipped.
- **Season picker**: the unnamed `<select>` on my-flights whose options are every season the account has. It is the source of truth for which seasons exist; the tool never guesses a year.
- **Export**: the ZIP of every IGC file in a season, linked from my-flights, typically `igc.<pilot>.world<year>.zip`. A season with no flights has no export.
- **Session**: the cookies a logged-in browser holds for xcontest.org. The only credential the tool uses; never a password.
- **Handover**: how the CLI gets a session from a browser the pilot logged in to: the pilot pastes a DevTools "Copy as cURL" of any XContest request ([ADR 0004](docs/adr/0004-the-cli-takes-a-pasted-session.md)).
- **Bookmark**: what the pilot drags from the install page and clicks on XContest. It loads one released version of the script, pinned by its hash.
- **Panel**: the box the bookmark opens on XContest: every season with a checkbox, and one button that downloads the ticked ones.
- **Folder**: where the panel saves on Chromium. A past season's export already in it is not fetched again, unless it was saved before that season closed or names another pilot.
- **Closed season**: a past season no more flights can join: from 1 November of its year, as a flight may be claimed up to 14 days after it was flown. Its export is final.
- **Cleaned export**: a season's export with the personal data out of every flight and the track kept whole, saved as `xcontest-<year>-clean.zip` with a manifest ([ADR 0005](docs/adr/0005-what-cleaning-removes.md)). A run that cleans saves it beside the season's export as it came, and is done with a season once both are saved. Pseudonymous, not anonymous.
- **Manifest**: the `manifest.json` in a cleaned export: the tool and version, the season, the flight count, what was removed and kept, and the contributor ID.
- **Contributor ID**: 16 random hex digits, made once per computer (CLI) or browser (panel), never derived from the login. It lets a project that receives cleaned exports group one pilot's flights and delete them on request.
- **Probe**: one request to my-flights that reports what the code would assume about it: the seasons, the export link and its rivals, and the headers that decide whether a script can be loaded into the page.
- **Refusal**: a 401, 403 or 429 from XContest. It ends the run; it is never retried, and the panel won't offer it again until the page is reloaded.
- **Pilot**: the person whose flights these are. Say pilot, not user, in prose and UI copy.
