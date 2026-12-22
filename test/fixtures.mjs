// Hand-written stand-ins for XContest's pages and a fake `get` that serves
// them. Shaped after the real markup; never paste a real page here, it holds
// the pilot's name and flights.

export const ORIGIN = 'https://www.xcontest.org';
export const PILOT = 'examplePilot';

/** my-flights for a season: the current one has no year in its path. */
export function seasonPath(year, current) {
  return year === current ? '/world/en/my-flights/' : `/${year}/world/en/my-flights/`;
}

/** The year picker as served: an unnamed <select> of bare URLs, labels padded with whitespace. */
export function seasonPicker(years, shown, current = years[0]) {
  const options = years
    .map(
      (y) => `<option value="${seasonPath(y, current)}"${y === shown ? ' selected="selected"' : ''}>
      ★
      My flights ::          World XContest ${y}    </option>`,
    )
    .join('\n    ');
  return `<select onchange="document.location.replace(this.value);" style="color: #FF7901; font-weight: bold">
    ${options}
  </select>`;
}

/**
 * An invented stand-in for the export's download token. The real one is a JWT
 * whose claims name the target, the league, the season (`volume`) and the
 * pilot's id; this one names an invented season and nothing else, and its
 * signature is a placeholder.
 */
export function exportToken(year) {
  const part = (json) => Buffer.from(JSON.stringify(json)).toString('base64url');
  const claims = { target: 'export.igc', league: 'world', volume: Number(year) };
  return `${part({ alg: 'HS256', typ: 'JWT' })}.${part(claims)}.fixture-signature`;
}

/** The season export as my-flights links it: a token URL, its name only in Content-Disposition. */
export function exportPath(year) {
  return `/util/export/igc/?token=${exportToken(year)}`;
}

/** A my-flights page: picker, one flight's own IGC link, the season export unless empty, and `allIgc`, more markup beside it. */
export function myFlightsPage({ years, shown, exportHref, allIgc = '' }) {
  return `<!DOCTYPE html><html><head><title>My flights :: World XContest ${shown}</title></head>
<body>
  ${seasonPicker(years, shown)}
  <table><tr><td><a href="/world/en/flights/detail:${PILOT}/1.8.${shown}/09:28">IGC</a></td></tr></table>
  ${exportHref ? `<a href="${exportHref}">IGC</a>` : ''} ${allIgc}
</body></html>`;
}

/** An ALL IGC link, its address and token invented. */
export const ALL_IGC = '<a href="/util/export/igc-all/?token=fixture-all-token">ALL IGC</a>';

/** Bytes that start like a ZIP. */
export function zipBytes(size = 64) {
  const bytes = new Uint8Array(size);
  bytes.set([0x50, 0x4b, 0x03, 0x04]);
  return bytes;
}

/**
 * A real, openable ZIP of empty files: stored, so every CRC and size is 0.
 * For counting entries; igc-fixtures.mjs makes exports with flights in them.
 */
export function zipOf(names) {
  const enc = new TextEncoder();
  const u16 = (n) => [n & 0xff, n >> 8];
  const u32 = (n) => [...u16(n & 0xffff), ...u16(n >>> 16)];
  const local = [];
  const central = [];
  let offset = 0;
  for (const name of names) {
    const bytes = [...enc.encode(name)];
    // version 10, no flags, stored, no time or date, CRC 0, sizes 0.
    const common = [...u16(10), ...u16(0), ...u16(0), ...u32(0), ...u32(0), ...u32(0), ...u32(0)];
    const header = [0x50, 0x4b, 0x03, 0x04, ...common, ...u16(bytes.length), ...u16(0), ...bytes];
    central.push(
      [0x50, 0x4b, 0x01, 0x02, ...u16(10), ...common, ...u16(bytes.length), ...u16(0), ...u16(0)],
      [...u16(0), ...u16(0), ...u32(0), ...u32(offset), ...bytes],
    );
    local.push(header);
    offset += header.length;
  }
  const dir = central.flat();
  const end = [0x50, 0x4b, 0x05, 0x06, ...u32(0), ...u16(names.length), ...u16(names.length)];
  return new Uint8Array([
    ...local.flat(),
    ...dir,
    ...end,
    ...u32(dir.length),
    ...u32(offset),
    ...u16(0),
  ]);
}

/** A Response whose `url` is set, as fetch sets it after following redirects. */
export function respond(url, body, init = {}) {
  const res = new Response(body, init);
  Object.defineProperty(res, 'url', { value: init.finalUrl ?? url });
  return res;
}

/**
 * A `get` that serves `routes` (absolute URL to a function returning a
 * Response) and records every URL asked for. Unknown URLs are a 404.
 */
export function fakeGet(routes) {
  const calls = [];
  const get = async (url) => {
    calls.push(url);
    const route = routes[url];
    return route ? route(url) : respond(url, 'not found', { status: 404 });
  };
  return { get, calls };
}

/**
 * Routes for an account with `years`, each season exporting a ZIP unless
 * listed in `empty`. `zip(year)` makes the export's bytes. The seasons in
 * `allIgc` also show an ALL IGC link, whose address is a guess: no one here
 * has seen a real one.
 */
export function account(years, { empty = [], allIgc = [], zip = () => zipBytes() } = {}) {
  const routes = {};
  for (const y of years) {
    const exportHref = empty.includes(y) ? undefined : exportPath(y);
    routes[ORIGIN + seasonPath(y, years[0])] = (url) =>
      respond(
        url,
        myFlightsPage({
          years,
          shown: y,
          exportHref,
          allIgc: allIgc.includes(y) ? ALL_IGC : '',
        }),
      );
    if (exportHref) {
      routes[ORIGIN + exportHref] = (url) =>
        respond(url, zip(y), {
          headers: { 'content-disposition': `attachment; filename="igc.${PILOT}.world${y}.zip"` },
        });
    }
  }
  return routes;
}
