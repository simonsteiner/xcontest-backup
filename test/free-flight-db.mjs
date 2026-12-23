// A stand-in for Free Flight Database's POST /flights: 201 for a new track,
// 409 with the same id for one it holds, 400 for a file without a fix.

import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

/** `fail(n)` may answer the nth upload (from 1) itself, with a Response or by throwing. */
export function freeFlightDb({ fail = () => undefined } = {}) {
  const tracks = new Map();
  const files = [];
  let asked = 0;
  const post = async (body) => {
    const failure = fail(++asked);
    if (failure) return failure;
    const igc = gunzipSync(body).toString('latin1');
    files.push(igc);
    // The database compares the fixes alone; the date is added here because
    // the invented flights all share one track.
    const fixes = igc.match(/^(?:B|HFDTE).*$/gm)?.join('\n') ?? '';
    if (!/^B/m.test(fixes)) return Response.json({ error: 'No fixes, "none"' }, { status: 400 });
    const known = tracks.get(fixes);
    const id = known ?? createHash('sha256').update(fixes).digest('hex').slice(0, 8);
    tracks.set(fixes, id);
    return Response.json({ id }, { status: known ? 409 : 201 });
  };
  return { post, files, tracks };
}
