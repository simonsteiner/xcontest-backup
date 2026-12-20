// Build the CLI into one executable for the OS this runs on, as a Node
// single executable application (Node 24: a CommonJS bundle, a blob made by
// --experimental-sea-config, injected into a copy of this node with postject).
//
//   node scripts/build-cli.mjs   writes _build/cli/xcontest-backup-<os>-<arch>[.exe]
//
// Run it with the Node the release uses: the executable is that node binary.
// docs/release.md has the release side; ADR 0004 why there's no browser in it.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { inject } from 'postject';

import pkg from '../package.json' with { type: 'json' };

const root = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const OS = { darwin: 'macos', linux: 'linux', win32: 'windows' };
// From Node's docs: the marker postject flips so the binary looks for its blob.
const FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';

/** The asset name for this OS and CPU, as the release lists it. */
export function binaryName(platform = process.platform, arch = process.arch) {
  const os = OS[platform];
  if (!os) throw new Error(`no CLI build for ${platform}`);
  return `xcontest-backup-${os}-${arch}${platform === 'win32' ? '.exe' : ''}`;
}

/** src/cli/bin.ts and everything it imports, as one CommonJS file for Node 24. */
export async function bundleCli(version = pkg.version) {
  const { outputFiles } = await build({
    entryPoints: [root('src/cli/bin.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node24',
    legalComments: 'none',
    define: { __VERSION__: JSON.stringify(version) },
    write: false,
  });
  return outputFiles[0].text;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = root('_build/cli');
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });

  const main = `${dir}/xcontest-backup.cjs`;
  const blob = `${dir}/sea-prep.blob`;
  const config = `${dir}/sea-config.json`;
  await writeFile(main, await bundleCli());
  await writeFile(
    config,
    JSON.stringify({
      main,
      output: blob,
      disableExperimentalSEAWarning: true,
      useSnapshot: false,
      useCodeCache: false,
    }),
  );
  execFileSync(process.execPath, ['--experimental-sea-config', config], { stdio: 'inherit' });

  const out = `${dir}/${binaryName()}`;
  await copyFile(process.execPath, out);
  const mac = process.platform === 'darwin';
  if (mac) execFileSync('codesign', ['--remove-signature', out], { stdio: 'inherit' });
  await inject(out, 'NODE_SEA_BLOB', await readFile(blob), {
    sentinelFuse: FUSE,
    ...(mac ? { machoSegmentName: 'NODE_SEA' } : {}),
  });
  // macOS refuses to run an unsigned arm64 binary; an ad-hoc signature is enough.
  if (mac) execFileSync('codesign', ['--sign', '-', out], { stdio: 'inherit' });

  const version = execFileSync(out, ['--version'], { encoding: 'utf8' }).trim();
  if (version !== pkg.version) throw new Error(`${out} says ${version}, not ${pkg.version}`);
  const sha = createHash('sha256')
    .update(await readFile(out))
    .digest('hex');
  await writeFile(`${out}.sha256`, `${sha}  ${binaryName()}\n`);
  console.log(`${out}: v${version}, sha256 ${sha}`);
}
