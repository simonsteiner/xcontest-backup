/**
 * The CLI's own browser window for the login (docs/plan.md, CLI steps 2 to 4).
 *
 * The pilot logs in there as usual. The window runs with its own profile and
 * a debugging port, but nothing attaches to it while the pilot logs in: the
 * tool only reads the tab list over plain HTTP (/json/list). Once the pilot is
 * through, it asks the browser for its cookies over the debugging WebSocket
 * and closes it. It never touches the login form (ADR 0001).
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Executables to try, most likely first. `XCONTEST_BROWSER` overrides them all. */
export function browserCandidates(
  platform: NodeJS.Platform,
  env: Record<string, string | undefined>,
): string[] {
  if (env.XCONTEST_BROWSER) return [env.XCONTEST_BROWSER];
  if (platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(
      (r): r is string => !!r,
    );
    const apps = [
      'Google\\Chrome\\Application\\chrome.exe',
      'Microsoft\\Edge\\Application\\msedge.exe',
      'BraveSoftware\\Brave-Browser\\Application\\brave.exe',
      'Chromium\\Application\\chrome.exe',
    ];
    return apps.flatMap((app) => roots.map((root) => `${root}\\${app}`));
  }
  if (platform === 'darwin') {
    return [
      'Google Chrome.app/Contents/MacOS/Google Chrome',
      'Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      'Brave Browser.app/Contents/MacOS/Brave Browser',
      'Chromium.app/Contents/MacOS/Chromium',
    ].map((app) => `/Applications/${app}`);
  }
  const names = [
    'google-chrome',
    'google-chrome-stable',
    'microsoft-edge',
    'brave-browser',
    'chromium',
    'chromium-browser',
  ];
  const dirs = (env.PATH ?? '').split(':').filter(Boolean);
  return names.flatMap((name) => dirs.map((dir) => `${dir}/${name}`));
}

/** The first candidate that exists, or undefined. */
export async function findBrowser(
  platform: NodeJS.Platform = process.platform,
  env: Record<string, string | undefined> = process.env,
): Promise<string | undefined> {
  for (const path of browserCandidates(platform, env)) {
    if (
      await access(path).then(
        () => true,
        () => false,
      )
    )
      return path;
  }
  return undefined;
}

/**
 * A window of its own: a separate profile, so the pilot's everyday browser is
 * untouched, and port 0, so the browser picks a free port and writes it to
 * DevToolsActivePort in the profile. No automation flag, no headless mode:
 * the window is the pilot's to use.
 */
export function launchArgs(profile: string, url: string): string[] {
  return [
    `--user-data-dir=${profile}`,
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    url,
  ];
}

export function launch(browser: string, profile: string, url: string): ChildProcess {
  return spawn(browser, launchArgs(profile, url), { stdio: 'ignore' });
}

/** DevToolsActivePort: the port on the first line, the browser's WebSocket path on the second. */
export function parseActivePort(text: string): { port: number; path: string } | undefined {
  const [port, path] = text.split(/\r?\n/);
  const n = Number(port);
  return Number.isInteger(n) && n > 0 && path?.startsWith('/devtools/browser/')
    ? { port: n, path }
    : undefined;
}

/** Wait for the browser to write DevToolsActivePort into the profile. */
export async function activePort(
  profile: string,
  timeoutMs = 30_000,
): Promise<{ port: number; path: string }> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const text = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
    const found = parseActivePort(text);
    if (found) return found;
    if (Date.now() > end) throw new Error('the browser did not open its debugging port');
    await new Promise((r) => setTimeout(r, 250));
  }
}

export interface Tab {
  type: string;
  url: string;
  title: string;
}

/** The open tabs, over plain HTTP: this attaches nothing to any page. */
export async function tabs(port: number): Promise<Tab[]> {
  const res = await fetch(`http://127.0.0.1:${port}/json/list`);
  const list = (await res.json()) as Tab[];
  return list.filter((t) => t.type === 'page');
}

/** A URL with its query and fragment cut off: an XContest query may carry a token. */
export function bare(url: string): string {
  try {
    const u = new URL(url);
    // about:blank and the like have no origin.
    return u.origin === 'null' ? `${u.protocol}${u.pathname}` : `${u.origin}${u.pathname}`;
  } catch {
    return url.split(/[?#]/)[0] ?? '';
  }
}

/** A cookie as Storage.getCookies returns it, the fields we read. */
export interface Cookie {
  name: string;
  value: string;
  domain: string;
  httpOnly?: boolean;
  /** Gone when the browser closes. */
  session?: boolean;
  /** Seconds since the epoch. */
  expires?: number;
}

/** The cookies a request to `hostname` would carry by domain: its own and its parents'. */
export function cookiesFor(cookies: readonly Cookie[], hostname: string): Cookie[] {
  return cookies.filter((c) => {
    const domain = c.domain.replace(/^\./, '');
    return hostname === domain || hostname.endsWith(`.${domain}`);
  });
}

export function cookieHeader(cookies: readonly Cookie[]): string {
  return cookies.map((c) => `${c.name}=${c.value}`).join('; ');
}

export interface Cdp {
  send<T = unknown>(method: string, params?: object): Promise<T>;
  close(): void;
}

/** A minimal Chrome DevTools Protocol client on Node's WebSocket, for the browser target. */
export async function connect(url: string): Promise<Cdp> {
  const ws = new WebSocket(url);
  await new Promise<void>((ok, fail) => {
    ws.onopen = () => ok();
    ws.onerror = () => fail(new Error(`could not connect to ${bare(url)}`));
  });
  let last = 0;
  const pending = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void }>();
  ws.onmessage = (event) => {
    const msg = JSON.parse(String(event.data)) as {
      id?: number;
      result?: unknown;
      error?: { message: string };
    };
    const waiting = msg.id === undefined ? undefined : pending.get(msg.id);
    if (!waiting || msg.id === undefined) return;
    pending.delete(msg.id);
    if (msg.error) waiting.fail(new Error(msg.error.message));
    else waiting.ok(msg.result);
  };
  ws.onclose = () => {
    for (const { fail } of pending.values()) fail(new Error('the browser closed the connection'));
    pending.clear();
  };
  return {
    send: <T>(method: string, params: object = {}) =>
      new Promise<T>((ok, fail) => {
        const id = ++last;
        pending.set(id, { ok: ok as (v: unknown) => void, fail });
        ws.send(JSON.stringify({ id, method, params }));
      }),
    close: () => ws.close(),
  };
}
