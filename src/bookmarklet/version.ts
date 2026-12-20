/**
 * Whether a newer release than the running one is out, from the install
 * site's latest.json (scripts/build.mjs writes it on every deploy). The one
 * request the script makes that isn't to xcontest.org (ADR 0003).
 */

/** "0.10.0" is newer than "0.9.1". Anything that isn't X.Y.Z is never newer. */
export function isNewer(latest: string, current: string): boolean {
  const parse = (v: string): number[] | undefined =>
    /^\d+\.\d+\.\d+$/.test(v) ? v.split('.').map(Number) : undefined;
  const a = parse(latest);
  const b = parse(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

/**
 * The newest released version, or undefined when the site can't say. No
 * cookies and no referrer go with it, and nothing about the pilot: it is the
 * same request whoever sends it. A failure is never shown; the panel just
 * says nothing about versions.
 */
export async function latestVersion(
  url: string,
  get: typeof fetch = fetch,
): Promise<string | undefined> {
  try {
    const res = await get(url, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
    if (!res.ok) return undefined;
    const { version } = (await res.json()) as { version?: unknown };
    return typeof version === 'string' ? version : undefined;
  } catch {
    return undefined;
  }
}
