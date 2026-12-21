# Glossary

- **Pilot**: the person whose flights these are. Avoid: user.
- **my-flights**: XContest's page listing the logged-in pilot's own flights for one season. Without a year it shows the current season.
- **Season**: one year of XContest's world contest, with its own my-flights page. Season 2026 ran from 1 October 2025 to 30 September 2026.
- **Current season**: the season my-flights shows without a year. It is still open and gains flights, so it is always downloaded again, never skipped.
- **Closed season**: a past season no more flights can join: from 1 November of its year, as a flight may be claimed up to 14 days after it was flown. Its export is final.
- **Season picker**: the year dropdown on my-flights, listing every season the account has. It is the source of truth for which seasons exist; the tool never guesses a year.
- **Export**: the ZIP of every IGC file in a season, linked from my-flights and named after the pilot's login. A season with no flights has no export.
- **Session**: the cookies a logged-in browser holds for xcontest.org. The only credential the tool uses; never a password.
- **Handover**: how the CLI gets a session from a browser the pilot logged in to: the pilot pastes a DevTools "Copy as cURL" of an XContest request ([ADR 0004](docs/adr/0004-the-cli-takes-a-pasted-session.md)).
- **Bookmarklet**: the browser front end, as opposed to the CLI: the bookmark, the script it loads, and the panel.
- **Bookmark**: what the pilot drags from the install page and clicks on XContest. It loads one released version of the script, pinned by its hash.
- **Panel**: the box the bookmark opens on XContest: every season with a checkbox, and one button that downloads the ticked ones.
- **Folder**: where a run saves: the one the pilot picks in the panel on Chromium, or the CLI's output folder. A past season's export already in it is not fetched again, unless it was saved before that season closed or names another pilot.
- **Cleaned export**: a season's export with the personal data out of every flight and the track kept whole, saved with a manifest beside the export as it came ([ADR 0005](docs/adr/0005-what-cleaning-removes.md)). A run that cleans is done with a season once both are saved. Pseudonymous, not anonymous. Avoid: anonymised.
- **Manifest**: the file in a cleaned export that names the tool and version, the season, the flight count, what was removed and kept, and the contributor ID.
- **Contributor ID**: a random ID made once per computer (CLI) or browser (panel), never derived from the login. It lets a project that receives cleaned exports group one pilot's flights and delete them on request.
- **Probe**: one request to my-flights that reports what the code would assume about it: the seasons, the export link and its rivals, and the headers that decide whether a script can be loaded into the page.
- **Refusal**: a 401, 403 or 429 from XContest, or a bounce to its login form. It ends the run; it is never retried, and the panel won't offer it again until the page is reloaded.
