/**
 * Where the CLI puts each season's ZIP: one folder (`--out`, or the current
 * one). What is already there lets a second run skip finished seasons, as
 * the bookmarklet's folder does.
 */

import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { Save, SavedFile } from '../core/download.ts';

/** The files directly in `dir`, for downloadSeasons' `saved`. Empty files don't count. */
export async function savedIn(dir: string): Promise<SavedFile[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch((err: unknown) => {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  });
  const files: SavedFile[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const { size, mtimeMs } = await stat(join(dir, entry.name));
    if (size > 0) files.push({ name: entry.name, modified: mtimeMs });
  }
  return files;
}

/** Read a file of `dir`, for downloadSeasons' `upload`. */
export function readFrom(dir: string): (name: string) => Promise<Uint8Array> {
  return (name) => readFile(join(dir, name));
}

/**
 * Write each ZIP into `dir`, replacing one of the same name. It goes to
 * `<name>.part` first and is renamed when complete, so an interrupted write
 * never passes for a saved season.
 */
export function saveInto(dir: string): Save {
  return async (name, bytes) => {
    await mkdir(dir, { recursive: true });
    const path = join(dir, name);
    const part = `${path}.part`;
    try {
      await writeFile(part, bytes);
      await rename(part, path);
    } catch (err) {
      await rm(part, { force: true }).catch(() => {});
      throw err;
    }
  };
}
