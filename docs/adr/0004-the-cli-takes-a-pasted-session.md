# The CLI takes a pasted session

The CLI needs the session cookie of a browser the pilot logged in to ([ADR 0001](0001-a-person-logs-in.md)). The plan was to open a browser window of its own with a debugging port, let the pilot log in there, and read the cookies afterwards. Checkpoint 4 tried that on 2026-12-20: XContest's Cloudflare Turnstile check answered "Verification failed" in that window, so the login never got through ([cli-login-spike.md](../plan/261220-cli-login-spike.md)). The CLI therefore takes the session the pilot pastes: a request to XContest copied "as cURL" from their everyday browser's DevTools, which carries the HttpOnly cookie and the matching User-Agent (`src/cli/paste.ts`).

## Considered options

- **Find out what failed and work around it** (no debugging port until the login is done, the pilot's own profile). Each variant is a guess at what Turnstile objects to, and making a tool-started browser look like an ordinary one is the kind of check-passing ADR 0001 rules out.
- **Read the cookie from the everyday browser's profile on disk.** Chrome encrypts cookies with a key tied to the OS account and, on Windows, to the app; reading them is what credential stealers do, and antivirus treats it so.
- **The bookmarklet only, no CLI.** The bookmarklet already does the job in the browser; the CLI is for scripted and repeated backups, which a paste once per session still serves.

## Consequences

- `xcontest-backup session` reads a paste; there is no browser profile to keep or delete, so `logout` deletes the saved session only.
- The pilot pastes again whenever XContest expires the session. The README shows the DevTools steps per browser.
- The bookmarklet stays the main path: no paste, no install.
