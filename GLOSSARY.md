# Glossary

- **my-flights**: XContest's page listing the logged-in pilot's own flights for one season. `https://www.xcontest.org/world/en/my-flights/` is the current season.
- **Season**: one year of XContest's world contest, with its own my-flights URL. Older seasons prefix the year: `/2025/world/en/my-flights/`.
- **Season picker**: the unnamed `<select>` on my-flights whose options are every season the account has. It is the source of truth for which seasons exist; the tool never guesses a year.
- **Export**: the ZIP of every IGC file in a season, linked from my-flights, typically `igc.<pilot>.world<year>.zip`. A season with no flights has no export.
- **Session**: the cookies a logged-in browser holds for xcontest.org. The only credential the tool uses; never a password.
- **Handover**: how the CLI gets a session from a browser the pilot logged in to: picked up from its own Chrome window, or pasted from a DevTools "Copy as cURL".
- **Probe**: one request to my-flights that reports what the code would assume about it: the seasons, the export link and its rivals, and the headers that decide whether a script can be loaded into the page.
- **Refusal**: a 401, 403 or 429 from XContest. It ends the run; it is never retried.
- **Pilot**: the person whose flights these are. Say pilot, not user, in prose and UI copy.
