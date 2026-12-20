# A person logs in; the tool takes over the session afterwards

XContest guards its login form with Cloudflare Turnstile. A Playwright-driven Chromium fails the check outright (error 600010), however it is disguised, and getting past it would mean a stealth browser or a captcha-solving service: defeating an access control XContest chose on purpose. So this tool never automates the login. The pilot logs in themselves, in an ordinary browser, and the tool works with the session that results.

That works because only the login form is guarded. Once a browser holds the session cookie, my-flights and each season's export are plain authenticated GETs. The bookmarklet runs inside that logged-in page, so its requests carry the cookie by themselves. The CLI takes it from a DevTools "Copy as cURL" the pilot pastes ([ADR 0004](0004-the-cli-takes-a-pasted-session.md): a Chrome window the CLI opened itself failed the check); the cookie is HttpOnly, so no console snippet can read it. Either way the tool never sees a password.

## Consequences

- A saved CLI session is a live credential until XContest expires it: saved with mode 600, git-ignored, and deleted by `logout`.
- Requests stay polite: one at a time, a short random pause between them, and a stop on 401, 403 or 429 instead of a retry. A retried block is how an account gets flagged.
- If XContest ever ties sessions to the browser's network fingerprint, the CLI's plain `fetch` stops working and the bookmarklet does not. That is one reason the bookmarklet is the main path.
