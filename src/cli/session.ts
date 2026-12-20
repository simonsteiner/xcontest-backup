/**
 * The CLI's saved session: the cookie and User-Agent from a request the
 * pilot copied "as cURL" (ADR 0004). It is a live login until XContest
 * expires it, so it is written for the pilot's eyes only (mode 600 in a
 * mode 700 folder) and `logout` deletes it.
 */

import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, posix, win32 } from 'node:path';

import { parsePaste, pastedUrls } from './paste.ts';

export interface Session {
  cookie: string;
  /** The browser's, sent along with the cookie; undefined when the paste had none. */
  userAgent: string | undefined;
  /** When it was pasted, as an ISO date. */
  saved: string;
}

/**
 * Where the session lives: the OS's per-user config folder, or
 * XCONTEST_BACKUP_CONFIG.
 */
export function configDir(
  platform: NodeJS.Platform,
  env: Record<string, string | undefined>,
  home: string,
): string {
  if (env.XCONTEST_BACKUP_CONFIG) return env.XCONTEST_BACKUP_CONFIG;
  if (platform === 'win32') {
    return win32.join(env.APPDATA ?? win32.join(home, 'AppData', 'Roaming'), 'xcontest-backup');
  }
  if (platform === 'darwin') {
    return posix.join(home, 'Library', 'Application Support', 'xcontest-backup');
  }
  return posix.join(env.XDG_CONFIG_HOME || posix.join(home, '.config'), 'xcontest-backup');
}

const FILE = 'session.json';

export async function loadSession(dir: string): Promise<Session | undefined> {
  let text: string;
  try {
    text = await readFile(join(dir, FILE), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw err;
  }
  const data = JSON.parse(text) as Partial<Session>;
  if (typeof data.cookie !== 'string' || !data.cookie) return undefined;
  return {
    cookie: data.cookie,
    userAgent: typeof data.userAgent === 'string' ? data.userAgent : undefined,
    saved: typeof data.saved === 'string' ? data.saved : '',
  };
}

/** Written to a temporary file and renamed, so a crash never leaves half a session. */
export async function saveSession(dir: string, session: Session): Promise<string> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, FILE);
  const part = `${path}.part`;
  await writeFile(part, `${JSON.stringify(session, null, 2)}\n`, { mode: 0o600 });
  await chmod(part, 0o600);
  await rename(part, path);
  return path;
}

/** Whether there was one to delete. */
export async function deleteSession(dir: string): Promise<boolean> {
  const path = join(dir, FILE);
  const existed = await readFile(path).then(
    () => true,
    () => false,
  );
  await rm(path, { force: true });
  return existed;
}

/**
 * A session from what the pilot pasted. A cURL copy names the address it
 * was copied from; one to another site is refused, so cookies meant for
 * somewhere else never go to XContest.
 */
export function sessionFromPaste(text: string, now: Date = new Date()): Session {
  const urls = pastedUrls(text);
  if (urls) {
    if (!urls.length) {
      throw new Error('that cURL copy names no address; copy a request to www.xcontest.org');
    }
    const other = urls.map(hostOf).find((host) => !/(^|\.)xcontest\.org$/.test(host));
    if (other !== undefined) {
      throw new Error(`that request went to ${other}; copy one to www.xcontest.org`);
    }
  }
  const { cookie, userAgent } = parsePaste(text);
  if (!cookie) {
    throw new Error(
      'no cookie in what was pasted; copy a request to www.xcontest.org "as cURL", logged in',
    );
  }
  // A line the terminal cut short leaves a quote open, and the cookie runs on
  // into the next line. Fetch would refuse it with the whole cookie in its error.
  if (hasControl(cookie) || (userAgent !== undefined && hasControl(userAgent))) {
    throw new Error(
      'the cookie or User-Agent in that paste has a line break in it, so the paste was cut short; pipe it in instead (see the README)',
    );
  }
  return { cookie, userAgent, saved: now.toISOString() };
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return 'an address that does not parse';
  }
}

function hasControl(value: string): boolean {
  return [...value].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f);
}
