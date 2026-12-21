// Build the bookmarklet and its install page into _site/:
//   index.html             the install page, with the bookmark to drag
//   de/index.html          the same in German
//   style.css              the styles both share
//   v/<version>/backup.js  the script the bookmark loads, pinned by its SRI hash
//   latest.json            the newest version, for the panel's newer-version link
//
//   node scripts/build.mjs [--base URL]   (default: the GitHub Pages site)
//
// Only the current version is built. Earlier ones stay published because the
// release workflow puts each release's backup.js back in place (ADR 0002).

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { build } from 'esbuild';

import pkg from '../package.json' with { type: 'json' };

export const PAGES = 'https://simonsteiner.github.io/xcontest-backup/';
const REPO = 'https://github.com/simonsteiner/xcontest-backup';
const root = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

/** One entry bundled into a single minified expression statement. */
export async function bundle(entry, define = {}) {
  const { outputFiles } = await build({
    entryPoints: [root(`src/bookmarklet/${entry}`)],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    legalComments: 'none',
    charset: 'utf8',
    define,
    write: false,
  });
  return outputFiles[0].text.trim();
}

/** The value for a <script integrity> attribute. */
export function integrity(code) {
  return `sha384-${createHash('sha384').update(code).digest('base64')}`;
}

/** A javascript: URL that runs `code`. Percent-encoded, as browsers decode it once. */
export function bookmarklet(code) {
  return `javascript:${encodeURIComponent(code)}`;
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** The install page in each language: where it is served, and its template under site/. */
const PAGES_BY_LANGUAGE = [
  ['index.html', 'site/index.html'],
  ['de/index.html', 'site/de/index.html'],
];

/** Fill {{NAME}} placeholders; a missing value is a build error, not an empty string. */
export function render(template, values, from = 'site/index.html') {
  return template.replace(/\{\{(\w+)\}\}/g, (_, name) => {
    if (!(name in values)) throw new Error(`${from}: no value for {{${name}}}`);
    return escapeHtml(values[name]);
  });
}

/**
 * Every file of the site for `version`, with the bookmark pointing at `base`.
 * `local` lets the bookmark and backup.js run on localhost, for the fixture
 * server; a published build leaves it off.
 */
export async function buildSite({ base = PAGES, version = pkg.version, local = false } = {}) {
  const __LOCAL__ = JSON.stringify(local);
  const site = new URL('.', base).href;
  const backup = `${await bundle('backup.ts', {
    __VERSION__: JSON.stringify(version),
    __SITE__: JSON.stringify(site),
    __LOCAL__,
  })}\n`;
  const hash = integrity(backup);
  const script = new URL(`v/${version}/backup.js`, base).href;
  const loader = await bundle('loader.ts', {
    __SCRIPT__: JSON.stringify(script),
    __INTEGRITY__: JSON.stringify(hash),
    __LOCAL__,
  });
  const bookmark = bookmarklet(loader);
  const values = {
    BOOKMARK: bookmark,
    VERSION: version,
    INTEGRITY: hash,
    SCRIPT: script,
    SOURCE: `${REPO}/tree/v${version}`,
    REPO,
    // hreflang alternates must be absolute URLs, or search engines ignore them.
    SITE: site,
  };
  const pages = await Promise.all(
    PAGES_BY_LANGUAGE.map(async ([path, from]) => [
      path,
      render(await readFile(root(from), 'utf8'), values, from),
    ]),
  );
  const files = new Map([
    ...pages,
    ['style.css', await readFile(root('site/style.css'), 'utf8')],
    [`v/${version}/backup.js`, backup],
    ['latest.json', `${JSON.stringify({ version })}\n`],
  ]);
  return { files, version, integrity: hash, script, loader, bookmark };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { base: { type: 'string' } } });
  const site = await buildSite({ base: values.base });
  for (const [path, content] of site.files) {
    const out = root(`_site/${path}`);
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, content);
  }
  console.log(
    `_site/: v${site.version}, backup.js ${site.files.get(`v/${site.version}/backup.js`).length} bytes, bookmark ${site.bookmark.length} bytes, ${site.integrity}`,
  );
}
