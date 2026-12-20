# The panel asks GitHub Pages for the latest version

A bookmark pins one `backup.js` forever ([ADR 0002](0002-old-versions-live-on-releases.md)), so a pilot who installed it once never learns that a fix shipped unless the panel says so. The panel therefore makes one request outside xcontest.org: `latest.json` from the install site, the same GitHub Pages host `backup.js` was just loaded from. It goes without cookies or a referrer and carries nothing about the pilot, so GitHub learns no more than the script load already told it. When a newer version is out, the panel's footer links to the install page; when the request fails, the panel says nothing. The release workflow writes `latest.json` from the tag it deploys, and only the newest tag deploys.

## Considered options

- **Say nothing.** Keeps "talks to xcontest.org and nothing else" literally true, but a pilot on a broken version stays on it, and a version released without the check can never gain one.
- **Ask the GitHub API for the latest release.** A second host, rate-limited per IP, and a format we don't control.
- **Have the loader fetch an unpinned "latest" script.** Updates by itself, but then the hash no longer pins what runs with the pilot's session, which is the point of the bookmark.

## Consequences

- The README and the install page say the script also asks the install site whether a newer version exists.
- `latest.json` must never name a version that isn't published under `v/`; the deploy writes it from the same build as the page.
