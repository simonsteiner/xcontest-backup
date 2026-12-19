# Old versions of backup.js live on GitHub Releases

Every bookmark pins one exact `backup.js` by its SHA-384 hash and loads it from `v/<version>/backup.js` on GitHub Pages, so a version must stay there, byte for byte, as long as anyone's bookmark points at it. A Pages deploy from Actions replaces the whole site, though. So each `v*` tag's workflow attaches that version's `backup.js` to the tag's GitHub Release, and every deploy downloads the `backup.js` of every release and puts it back under its `v/<version>/`. A re-run of a tag's workflow must rebuild the same bytes or it fails, rather than swap a file under existing bookmarks.

## Considered options

- **Rebuild every old tag on each deploy.** No storage, but a different esbuild or Node could change the bytes and silently break every bookmark for that version.
- **A `gh-pages` branch that accumulates versions.** Keeps the files in git, but deploys from a branch need a token that can push, and the history mixes build output with source.
- **Commit each release's `backup.js` into `main`.** Same files in git, plus a commit per release that the workflow would have to push.

## Consequences

- Deleting a GitHub Release, or its `backup.js`, unpublishes that version at the next deploy. Don't, while bookmarks for it may exist.
- A release without a `backup.js` fails the deploy instead of dropping a version.
