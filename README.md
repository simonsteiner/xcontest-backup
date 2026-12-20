# Backup for XContest

Download every season of your own [XContest](https://www.xcontest.org) flights as IGC files, in one click in your browser or one command on your computer.

Unofficial: this project is not made by, affiliated with or endorsed by XContest.

**Status:** the browser bookmark is out: get it from the [install page](https://simonsteiner.github.io/xcontest-backup/). The command-line tool is still to come. The plan is in [docs/plan.md](docs/plan.md).

## What it will do

- **In your browser:** a bookmark you click on XContest's My flights page. It lists every season you have and downloads each season's IGC export. Nothing to install, and you are already logged in.
- **On your computer:** `xcontest-backup` downloads every season, `xcontest-backup --year 2024` one. You log in in your own browser and paste one request copied from its developer tools, once per session ([why](docs/adr/0004-the-cli-takes-a-pasted-session.md)).
- **Optionally remove personal data** (your name, glider registration, logger serial) before you share the files.

## What it does not do

- **It never logs in for you** and never sees your password. You log in to XContest yourself; the tool uses that session ([why](docs/adr/0001-a-person-logs-in.md)).
- **Only your own flights.** It fetches your My flights page and your season exports, the same files XContest's Export button gives you. It doesn't crawl other pilots, rankings or flight lists.
- **No hammering.** One request at a time with a pause between them, and it stops at the first refusal instead of retrying.
- **No tracking.** It talks to xcontest.org, plus one request without cookies to its own install site to see whether a newer version is out.

Your flights are yours. XContest's terms of use still apply to how you use the site.

## Development

See [AGENTS.md](AGENTS.md) for commands and conventions.

## License

MIT, see [LICENSE](LICENSE).
