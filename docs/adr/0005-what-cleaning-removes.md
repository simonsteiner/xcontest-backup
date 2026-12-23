# What cleaning removes, and what a cleaned export says about itself

"Also save a copy without personal data" (the panel's toggle, "Remove personal data" in 0.3.0; the CLI's `--clean`) is for a pilot who wants to share their flights, for research or an analysis project, without their name on them. It is off by default: a backup keeps the files exactly as XContest sent them, and a run that cleans keeps them too.

A cleaned file has to stay a valid IGC file that every viewer opens, and stay worth analysing: takeoffs, landings, climbs and glides are what such a project looks at. Core does the cleaning (`src/core/igc.ts`, `src/core/clean.ts`), so the bookmarklet and the CLI write the same bytes. The pilot's export of the 2026 season, read on 2026-12-20 (165 flights from several loggers, read locally and never committed), showed what is actually in the files: besides the plan's table, a site header (`HOSIT`) and task declarations (C records).

0.5.0 closed the gaps that a public flight database's anonymiser had found in a corpus of 186,592 uploaded flights (free-flight-db, `src/lib/anonymize.ts`, read on 2026-12-21; no licence, so the ideas only): a logger ID in the competition class, a serial after `SN:` in a header, lines that are no IGC record, and spaces before a record letter. Up to 0.4.0, cleaned files kept all four.

## Decisions

- **One choice, on or off.** No levels and no further options: what goes is what names or numbers a person, and the track stays whole.
- **Headers that name someone keep their label and lose the value**: pilot (`PLT`), co-pilot (`CM2`), competition ID (`CID`), glider registration (`GID`) and site (`SIT`). Some readers expect `HFPLT…:` to be there. The code is matched after the source letter, so `HOPLT` counts like `HFPLT`.
- **The A record keeps the logger's maker and loses its serial**: `AXCT000`. Parsers want three characters of ID after the maker.
- **A serial elsewhere goes too.** Some loggers (Aircotec) write it in a header, `HFGPS:Aircotec,XC-Trainer SN:004711`: the header is cut after `SN:`. Others (maker code XSR) write an ID that stays the same on every flight as the competition class, in about 5% of that corpus: a class value with six digits or more in a row is blanked, and `FAI-3` or `Sport` stays.
- **L, G and C records go**: free-text comments and app IDs, where instruments put a pilot profile with the full name (Stodeus), the phone's Android ID (XCTrack) or a copy of the pilot header; the security signature; the declared task, whose points can name or place a home. The signature goes for two reasons: it no longer holds after any edit, and it covers the original headers, so anyone could put a guessed name back and check it against the signature. The track (B records), the date, the time zone, the glider model and class, the logger make, firmware and the I record stay.
- **A line that is no IGC record goes**: one that starts with no capital letter, as some apps write a copy of the pilot's profile on a line of its own. Spaces, tabs and byte order marks before a record letter are dropped first, so a pilot header or a comment with a space before it is cleaned like any other line and can't slip through as an unknown record.
- **Each flight is renamed** `<date>.<time>.<12 hex>.igc`: the date and time from XContest's name, which otherwise begins with the login, then the start of the SHA-256 of the cleaned file. Never hash anything into a name that the cleaned file doesn't hold: a hash over the login or a serial would let anyone check a guess against it. Every entry is dated 1980-01-01 at local noon (fflate writes an entry's time from the local fields), so the same flights make the same archive in every time zone.
- **Only `.igc` files go into a cleaned archive**, plus the manifest. Anything else was not checked for personal data. None was seen in a real export.
- **A `manifest.json` in every cleaned archive** says which tool and version cleaned it, the season, the number of flights, what was removed and kept, that the result is pseudonymous, and the contributor ID.
- **The contributor ID** is 16 random hex digits, made once on the pilot's machine and never derived from the login: the CLI keeps it in its config folder (`contributor-id`, mode 600), the panel in the browser's storage for xcontest.org. It lets whoever gets the files group one pilot's flights, which an analysis of self-selected data needs, and delete them when the pilot asks, which the GDPR requires of pseudonymous data. It stays out of "Copy report", as reports get posted.
- **A clean run also saves the export as it came** (since 0.4.0; 0.3.0 saved only the cleaned one). A cleaned ZIP on its own is no backup, and the run holds the original anyway before it cleans it, so keeping it costs no request. Cleaning stays one choice: it adds a copy to share and never changes the backup. The toggle says so: "Also save a copy without personal data".
- **The archive is `xcontest-<year>-clean.zip`**, not a content hash as the plan first said: the season in the name lets a second run skip a closed season already cleaned, as it does for raw exports. A raw run is done with a season once its export is saved; a clean run once both are, and saves only the one missing, so a folder of cleaned seasons from 0.3.0 gains their originals without being cleaned again.
- **fflate** (MIT, no dependencies) reads and writes the archives, pinned to an exact version because it ships inside the hashed `backup.js`. Deflating a season takes seconds, so `cleanExport` works one flight at a time and gives the page a turn after each, and the panel stays responsive.

## Considered options

- **A privacy radius** that cuts the track near takeoff and landing, for a garden. Dropped before release: most flights start from official takeoffs, clustering a pilot's flights finds their usual launches and landings anyway, and an analysis of takeoffs and landings needs the whole track. It would have promised a protection it doesn't give, and added a choice to explain.
- **An option to remove the glider model.** Dropped for the same reason: the model and class matter to an analysis and rarely single anyone out.
- **A clean run that saves only the cleaned export**, as 0.3.0 did. A pilot who wanted both ran twice and downloaded every season twice; one who ticked the box only had files they had to share with care.
- **Delete the personal headers outright.** Simpler, but a file without `HFPLT` trips some readers, and a blank value says the same thing.
- **Name the archive after a content hash.** Nothing could be skipped without downloading it first, and the name would change whenever a flight was added.
- **A hash of the login as the ID, or in the archive name.** XContest logins are public next to every flight, so the hash would point straight back to the pilot.

## Consequences

- The result is pseudonymous, not anonymous: each flight can be matched to its public XContest flight by its date and track, and a competition flight to its task on the competition's site. The panel, the CLI, the manifest, the README and the install page say so. What the tool does and doesn't do is stated; how shared data is used is for the project that receives it.
- The panel and the CLI keep separate IDs, and so does each browser, so one pilot may show up under more than one. The ID is shown where cleaning is chosen, for the pilot to quote.
- XContest's own page can read what the panel keeps in the browser's storage for xcontest.org. That tells XContest nothing it doesn't know: it knows the pilot, and their flights.
- A cleaned season saved before still counts as done. To clean it again, move the old file out of the folder. A `-clean` ZIP from 0.4.0 or before may still hold a serial or a profile line; its manifest names the version that cleaned it.
- The B records stay byte for byte, so a project that spots duplicates by the fixes alone (free-flight-db hashes the first 35 characters of each B record) recognises a cleaned flight and its original as one.
- A folder from a clean run holds the pilot's name in the original exports. Only the `-clean` ZIPs are for sharing, and the README and the install page say so.
- A pilot can also have the cleaned flights published ([ADR 0006](0006-publishing-on-free-flight-database.md)). The contributor ID stays out of that.
- `backup.js` grows from about 20 kB to about 40 kB.
