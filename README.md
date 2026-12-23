# Backup for XContest

Download every season of your own [XContest](https://www.xcontest.org) flights as IGC files, in one click in your browser or one command on your computer.

Unofficial: this project is not made by, affiliated with or endorsed by XContest.

**Status:** the browser bookmark and the command-line tool are out: the bookmark from the [install page](https://simonsteiner.github.io/xcontest-backup/) ([auf Deutsch](https://simonsteiner.github.io/xcontest-backup/de/)), the tool from the [latest release](https://github.com/simonsteiner/xcontest-backup/releases/latest). Removing personal data is new in 0.3.0; since 0.4.0 it saves a cleaned copy beside the original. The plan is in [docs/plan/261219-xcontest-backup.md](docs/plan/261219-xcontest-backup.md).

## What it does

- **In your browser:** a bookmark you click on XContest's My flights page. It lists every season you have and downloads each season's IGC export. Nothing to install, and you are already logged in.
- **On your computer:** `xcontest-backup` downloads every season, `xcontest-backup --year 2024` one. You log in in your own browser and paste one request copied from its developer tools, once per session ([why](docs/adr/0004-the-cli-takes-a-pasted-session.md)).
- **Optionally save a copy without personal data** (your name, glider registration, logger serial, comments) to share ([below](#removing-personal-data)).
- **Optionally publish your flights** on [Free Flight Database](https://free-flight-db.org), a public database, without your name ([below](#publishing-on-free-flight-database)).

## What it does not do

- **It never logs in for you** and never sees your password. You log in to XContest yourself; the tool uses that session ([why](docs/adr/0001-a-person-logs-in.md)).
- **Only your own flights.** It fetches your My flights page and your season exports, the same files XContest's Export button gives you. It doesn't crawl other pilots, rankings or flight lists.
- **No hammering.** One request at a time with a pause between them, and it stops at the first refusal instead of retrying.
- **No tracking.** It talks to xcontest.org, plus one request without cookies to its own install site to see whether a newer version is out, and to free-flight-db.org only if you choose to publish there.
- **No uploading unless you ask.** Your flights go into files on your computer and nowhere else, unless you choose to publish them on Free Flight Database.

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
xcontest-backup --clean          # also save a copy without personal data (below)
xcontest-backup --upload --cc0   # also publish your flights (below)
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

## Removing personal data

Off unless you ask for it: tick "Also save a copy without personal data" in the panel, or add `--clean`. Each season is then saved twice: the export as XContest sent it, which stays your backup, and a cleaned copy to share, in which every flight loses:

- the pilot, co-pilot, competition ID, glider registration and site in its header (the labels stay, empty);
- the logger's serial number, and the IDs some loggers write in a header (its maker stays);
- comments, app IDs, lines that start with no capital letter (no IGC record), the declared task and the security signature.

The track stays whole, with its takeoff and landing, and so do the date, the glider and the logger make. Each flight is renamed after its date and content, as XContest's names start with your login, and the cleaned copy saves as `xcontest-<year>-clean.zip` with a `manifest.json` that says what was removed and kept. Share only the `-clean` ZIPs. A season already in the folder is skipped once both are there; if one is missing, only that one is saved.

The manifest also carries a contributor ID: a random number made once on your computer (the panel keeps one per browser) that names no one. Whoever you share the files with can use it to keep your flights together, and to delete them when you ask. The panel and `--clean` show it.

**Before you share:** the result is pseudonymous, not anonymous. Anyone with the files can match a flight to your public XContest flight by its date and track, and a competition flight to its task. Once you have shared the files, you can't take them back. Saving a copy sends nothing anywhere: you get ZIP files, and who gets them, and what they may do with them, is between you and them. The details are in [ADR 0005](docs/adr/0005-what-cleaning-removes.md).

## Publishing on Free Flight Database

[Free Flight Database](https://free-flight-db.org) is a public database of flights that anyone may use, for research for example. Off unless you ask for it: tick "Also publish on Free Flight Database" in the panel, or add `--upload --cc0`. Every flight of the seasons you download is then sent there, with the [personal data above](#removing-personal-data) out and "Anonymous" as the pilot. The backup is saved as always.

**Before you publish:**

- You release the flights into the public domain ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)), so you must have the right to share them.
- **Flights that aren't public on XContest are sent too**, as your export holds them.
- Pseudonymous, not anonymous: anyone can match a flight to your public XContest flight by its date and track, and see where you took off and landed.
- You can have a flight [removed](https://free-flight-db.org/privacy#removal), but not the copies others have downloaded.

Each season also saves `xcontest-<year>-free-flight-db.csv` with the link of each flight. **Keep it:** nothing there ties the flights to you, so you need the links to ask for a removal. It also tells the next run that the season is done. If an upload stops halfway, the links so far are in `xcontest-<year>-free-flight-db-partial.csv`; run it again to send the rest. A flight is never stored twice. The reasons are in [ADR 0006](docs/adr/0006-publishing-on-free-flight-database.md).

## Auf Deutsch

Die Installationsseite mit dem Lesezeichen gibt es auch [auf Deutsch](https://simonsteiner.github.io/xcontest-backup/de/).

Mit "Also save a copy without personal data" im Panel oder `--clean` im Kommandozeilen-Tool wird jede Saison zusätzlich bereinigt gespeichert. Aus jedem Flug verschwinden dann: Pilot, Co-Pilot, Wettbewerbs-ID, Kennzeichen des Fluggeräts und Startplatzname im Header, die Seriennummer des Loggers und die IDs, die manche Logger in einen Header schreiben, Kommentare, Zeilen, die nicht mit einem Grossbuchstaben beginnen (kein IGC-Eintrag), die deklarierte Aufgabe und die Signatur. Der Track bleibt vollständig, mit Start und Landung, ebenso Datum, Modell des Fluggeräts und Loggertyp. Diese Kopie wird als `xcontest-<Jahr>-clean.zip` gespeichert, mit einer `manifest.json` und einer zufälligen Beitrags-ID, die niemanden nennt. Der Export, wie XContest ihn schickt, bleibt als Backup daneben; weitergeben solltest du nur die `-clean`-ZIPs.

Das Ergebnis ist pseudonym, nicht anonym: Wer die Dateien hat, kann jeden Flug anhand von Datum und Track deinem öffentlichen XContest-Flug zuordnen, und einen Wettkampfflug seiner Aufgabe. Einmal weitergegeben, kannst du die Dateien nicht zurückholen. Diese Kopie schickt das Tool nirgendwohin: Du bekommst ZIP-Dateien, und wem du sie gibst und was damit geschehen darf, machst du mit dem Empfänger aus.

Mit "Also publish on Free Flight Database" im Panel oder `--upload --cc0` werden deine Flüge zusätzlich ohne persönliche Daten auf [Free Flight Database](https://free-flight-db.org) veröffentlicht, einer öffentlichen Datenbank unter CC0. Das gilt auch für Flüge, die auf XContest nicht öffentlich sind. Die Links deiner Flüge stehen danach in `xcontest-<Jahr>-free-flight-db.csv`: Bewahr sie auf, du brauchst sie, um einen Flug löschen zu lassen.

## Development

- [AGENTS.md](AGENTS.md): commands, conventions and the rules every change keeps.
- [docs/plan/261219-xcontest-backup.md](docs/plan/261219-xcontest-backup.md): goals, design and checkpoints.
- [docs/bookmarklet.md](docs/bookmarklet.md) and [docs/cli.md](docs/cli.md): how each front end works, and how to try it against a stand-in for XContest.
- [docs/release.md](docs/release.md): cutting a release.
- [GLOSSARY.md](GLOSSARY.md): the words this project uses.
- [docs/adr/](docs/adr/): decisions and their trade-offs.

## License

MIT, see [LICENSE](LICENSE).
