# CLI login spike (checkpoint 4)

The gate in [plan.md](plan.md) before the CLI is built: does an XContest login pass in a browser window the tool started with a debugging port, while nothing is attached to it? If it does, the CLI picks up the session by itself (plan, CLI steps 2 to 4). If Turnstile refuses that window, the CLI ships the "Copy as cURL" paste flow only ([ADR 0001](adr/0001-a-person-logs-in.md)).

## What it does

`scripts/login-spike.mjs`, on top of `src/cli/chrome.ts`, which the CLI will keep:

1. Finds Chrome, Edge, Brave or Chromium (`XCONTEST_BROWSER=<path>` picks one) and starts it with a fresh profile in a temporary folder, `--remote-debugging-port=0` and the XContest my-flights page. No automation flag, no headless mode.
2. While the pilot logs in, it attaches nothing to the window. It only reads the tab list over plain HTTP (`/json/list`) once a second and prints each new address, without its query (an XContest query may carry a token). That shows what a login looks like from outside, which the CLI needs to notice one by itself.
3. When the pilot presses Enter (or types `n` if the login failed), it connects to the browser target, not the page, and asks for the cookies (`Storage.getCookies`). It prints their names, domains and lifetimes, never their values.
4. It makes one request to my-flights with plain `fetch`, those cookies and the browser's User-Agent, as the CLI would, and reports whether that is logged in.
5. It closes the window and deletes the profile, which holds a logged-in session.

## Running it (the maintainer)

```bash
node scripts/login-spike.mjs
```

Log in in the window that opens, as usual. Once My flights shows your flights, press Enter in the terminal. Paste the report it prints below. It holds no cookie values, but check it for your name before committing it.

Run it on the computer you would use the CLI on, with a desktop browser: on Windows or macOS from a normal terminal, or on Linux. From WSL, set `XCONTEST_BROWSER` to a Linux browser, since a Windows browser can't use a Linux temporary folder as its profile.

## Smoke run without XContest

```bash
npm run serve:fixtures
node scripts/login-spike.mjs --url http://localhost:8787/world/en/my-flights/
```

The fixture server sets an invented HttpOnly session cookie. The run on 2026-12-20 (Chrome 158 on Linux), pressing Enter without logging in:

```text
browser: /usr/bin/google-chrome
tab addresses seen: http://localhost:8787/world/en/my-flights/
cookies for localhost: 1
  fixture_session (localhost, HttpOnly, session)
plain fetch of my-flights: logged in, 4 seasons
```

The window closed, and no profile folder or browser process was left behind.

## What the gate needs answered

| Question | Why it matters | Answer |
|---|---|---|
| Does the login, Turnstile included, pass in that window? | The gate itself | |
| Which addresses does the tab go through, and where does it land when logged in? | How the CLI notices the login without attaching | |
| Which xcontest.org cookies hold the session, HttpOnly, and how long do they last? | What the CLI saves, and how often the pilot logs in again | |
| Does plain `fetch` with those cookies and the browser's User-Agent get my-flights logged in? | The CLI downloads with plain `fetch` | |
| Any refusal or surprise? | The politeness rules | |
