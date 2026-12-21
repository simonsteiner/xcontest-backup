# Releasing the bookmarklet and the CLI

A `v*` tag runs [`.github/workflows/release.yml`](../.github/workflows/release.yml): lint, type check, tests and build, the CLI executables for Linux, macOS and Windows ([cli.md](cli.md#the-executables)), then `backup.js` and the executables with their `.sha256` on the tag's GitHub Release, then a GitHub Pages deploy with the install page, `latest.json` and every release's `backup.js` under `v/<version>/` ([ADR 0002](adr/0002-old-versions-live-on-releases.md)).

## Once, before the first release

1. Settings, Pages: set **Source** to **GitHub Actions**.
2. Settings, Environments, `github-pages`: under **Deployment branches and tags**, add a tag rule `v*`. The default rule only allows the default branch, and the deploy runs from the tag.

## Each release

1. On a branch, set `version` in `package.json` (`npm version --no-git-tag-version 0.2.0`), merge it.

2. Tag the merge commit on `main` and push the tag:

   ```bash
   git tag v0.2.0 && git push origin v0.2.0
   ```

3. The workflow fails if the tag and `package.json` disagree. When it is green, the install page at <https://simonsteiner.github.io/xcontest-backup/> offers the new bookmark, and older bookmarks keep loading their own version.

Never delete a release or its `backup.js`: bookmarks made for that version would stop loading at the next deploy. A re-run keeps an executable already on the release rather than replace it. Each goes up together with its `.sha256`; a release that has only one of the two stops the run, so delete that file and run it again.

## Before tagging: try it against the fixtures

```bash
npm run serve:fixtures
```

Open <http://localhost:8787/site/>, drag the bookmark, open <http://localhost:8787/world/en/my-flights/> and click it ([bookmarklet.md](bookmarklet.md)).
