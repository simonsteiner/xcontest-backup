// Build checkpoint 2's spike bookmarklet into dist/:
//   spike.html  a page with the link to drag to the bookmarks bar
//   spike.js    the same code, to paste into the DevTools console if the bookmark does nothing
//
// The bookmarklet carries the whole bundle in its javascript: URL, so nothing
// has to be hosted yet; checkpoint 3 replaces it with a loader and Pages.

import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const ENTRY = fileURLToPath(new URL('../src/bookmarklet/spike.ts', import.meta.url));
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));

/** The minified bundle, as one expression statement. */
export async function bundleSpike() {
  const { outputFiles } = await build({
    entryPoints: [ENTRY],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    legalComments: 'none',
    write: false,
  });
  return outputFiles[0].text.trim();
}

/** A javascript: URL that runs `code`. Percent-encoded, as browsers decode it once. */
export function bookmarklet(code) {
  return `javascript:${encodeURIComponent(code)}`;
}

function page(href, size) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Backup for XContest: spike</title>
<style>body { font: 16px/1.5 system-ui, sans-serif; max-width: 42rem; margin: 2rem auto; padding: 0 1rem; }
a.bm { display: inline-block; padding: 0.4rem 0.8rem; border: 1px solid #444; border-radius: 4px; }</style>
</head>
<body>
<h1>Backup for XContest: spike</h1>
<p>Unofficial, not affiliated with XContest. A test build for the maintainer: it reads your own my-flights page and downloads one season, nothing else.</p>
<ol>
<li>Drag this link to your bookmarks bar: <a class="bm" href="${href}">XContest backup spike</a> (${size} bytes of code).</li>
<li>Open <a href="https://www.xcontest.org/world/en/my-flights/">your XContest My flights</a> and log in as usual.</li>
<li>Click the bookmark. A box at the top right lists what it found.</li>
<li>Pick a season with flights and press <em>Download this season</em>. Open the ZIP it saves.</li>
<li>Press <em>Copy report</em>, check it holds no name, and paste it back.</li>
</ol>
<p>If clicking the bookmark does nothing, the page blocks bookmarklets: open the DevTools console on xcontest.org, paste the contents of <code>spike.js</code> next to this file, and press Enter. Say so in the report, since checkpoint 3 depends on it.</p>
</body>
</html>
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const code = await bundleSpike();
  const href = bookmarklet(code);
  await mkdir(DIST, { recursive: true });
  await writeFile(`${DIST}spike.js`, `${code}\n`);
  await writeFile(`${DIST}spike.html`, page(href, code.length));
  console.log(`dist/spike.html: ${code.length} bytes of code, ${href.length} bytes as a bookmark`);
}
