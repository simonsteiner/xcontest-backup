# Backup for XContest

Download every season of your own [XContest](https://www.xcontest.org) flights as IGC files, in one click in your browser or one command on your computer.

Unofficial: this project is not made by, affiliated with or endorsed by XContest.

**Status:** the browser bookmark is out: get it from the [install page](https://simonsteiner.github.io/xcontest-backup/). The command-line tool comes with the next release. The plan is in [docs/plan.md](docs/plan.md).

## What it does

- **In your browser:** a bookmark you click on XContest's My flights page. It lists every season you have and downloads each season's IGC export. Nothing to install, and you are already logged in.
- **On your computer:** `xcontest-backup` downloads every season, `xcontest-backup --year 2024` one. You log in in your own browser and paste one request copied from its developer tools, once per session ([why](docs/adr/0004-the-cli-takes-a-pasted-session.md)).
- **Optionally remove personal data** (your name, glider registration, logger serial) before you share the files.

## What it does not do

- **It never logs in for you** and never sees your password. You log in to XContest yourself; the tool uses that session ([why](docs/adr/0001-a-person-logs-in.md)).
- **Only your own flights.** It fetches your My flights page and your season exports, the same files XContest's Export button gives you. It doesn't crawl other pilots, rankings or flight lists.
- **No hammering.** One request at a time with a pause between them, and it stops at the first refusal instead of retrying.
- **No tracking.** It talks to xcontest.org, plus one request without cookies to its own install site to see whether a newer version is out.

Your flights are yours. XContest's terms of use still apply to how you use the site.

## The command-line tool

### Install

Download the file for your computer from the [latest release](https://github.com/simonsteiner/xcontest-backup/releases/latest). Each is one file with Node.js built in; nothing else to install. The files aren't signed, so your OS warns about them once.

| Computer | File | First run |
|---|---|---|
| Windows | `xcontest-backup-windows-x64.exe` | Run it from a terminal (PowerShell or cmd). If SmartScreen says "Windows protected your PC", choose "More info", then "Run anyway". |
| macOS, Apple silicon | `xcontest-backup-macos-arm64` | In Terminal: `chmod +x xcontest-backup-macos-arm64`, then `xattr -d com.apple.quarantine xcontest-backup-macos-arm64`, which lifts Gatekeeper's block on a downloaded file. |
| Linux, x64 | `xcontest-backup-linux-x64` | `chmod +x xcontest-backup-linux-x64` |

Each file has a `.sha256` next to it to check the download: `sha256sum -c xcontest-backup-linux-x64.sha256` on Linux, `shasum -a 256 -c xcontest-backup-macos-arm64.sha256` on macOS, `certutil -hashfile xcontest-backup-windows-x64.exe SHA256` on Windows (compare by eye).

Rename it to `xcontest-backup` (`xcontest-backup.exe` on Windows) and put it somewhere on your PATH, or run it where it is.

### Use

```bash
xcontest-backup session          # once per login: paste your session (below)
xcontest-backup                  # every season into the current folder
xcontest-backup --out ~/flights  # or into another folder
xcontest-backup --year 2025      # one season; repeat --year, or 2024,2025
xcontest-backup logout           # delete the saved session
```

Seasons already in the folder are skipped, so running it again picks up where it stopped; the current season is always fetched again. Ctrl-C stops it at once, cancelling the request in flight; a season it was saving is left out, not half written.

### Your session

The tool never logs in ([why](docs/adr/0004-the-cli-takes-a-pasted-session.md)). You log in to XContest in your browser and hand the tool a copy of one request, which carries your login cookie:

1. Log in on [xcontest.org](https://www.xcontest.org) and open **My flights**.
2. Open the developer tools: F12, or Cmd+Option+I on a Mac. Safari first needs Settings, Advanced, "Show features for web developers".
3. Go to the **Network** tab and reload the page.
4. Right-click the first request (`my-flights/`) and copy it as cURL:
   - Chrome, Edge, Brave: Copy, then **Copy as cURL (bash)**. On Windows "Copy as cURL (cmd)" works too.
   - Firefox: Copy Value, then **Copy as cURL (POSIX)**.
   - Safari: **Copy as cURL**.
5. Run `xcontest-backup session`, paste, and press Enter on an empty line. Or hand it the clipboard straight away: `pbpaste | xcontest-backup session` on macOS, `Get-Clipboard | xcontest-backup session` in PowerShell, `wl-paste | xcontest-backup session` (or `xclip -o -selection clipboard |`) on Linux.

It checks the session with one request to My flights and saves it for your eyes only (in `~/.config/xcontest-backup/` on Linux, `~/Library/Application Support/xcontest-backup/` on macOS, `%APPDATA%\xcontest-backup\` on Windows). The copy holds your login, not your password: don't share it. When XContest ends the session, the tool says so; paste a fresh one.

## Development

See [AGENTS.md](AGENTS.md) for commands and conventions.

## License

MIT, see [LICENSE](LICENSE).
