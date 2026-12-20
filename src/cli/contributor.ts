/**
 * The CLI's contributor ID (ADR 0005): made once, at random, and kept next
 * to the session in the config folder, so every cleaned export from this
 * computer carries the same one. Delete the file for a new one.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { isContributorId, newContributorId } from '../core/clean.ts';

const FILE = 'contributor-id';

/** The saved ID, or a new one saved for next time. */
export async function contributorId(dir: string): Promise<string> {
  const path = join(dir, FILE);
  const saved = await readFile(path, 'utf8').then(
    (text) => text.trim(),
    (err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return undefined;
      throw err;
    },
  );
  if (isContributorId(saved)) return saved;
  const id = newContributorId();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await writeFile(path, `${id}\n`, { mode: 0o600 });
  return id;
}
