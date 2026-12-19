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

/** A my-flights page: picker, one flight's own IGC link, and the season export unless empty. */
export function myFlightsPage({ years, shown, exportHref }) {
  return `<!DOCTYPE html><html><head><title>My flights :: World XContest ${shown}</title></head>
<body>
  ${seasonPicker(years, shown)}
  <table><tr><td><a href="/world/en/flights/detail:${PILOT}/1.8.${shown}/09:28">IGC</a></td></tr></table>
  ${exportHref ? `<a href="${exportHref}">download all flights (IGC, zip)</a>` : ''}
</body></html>`;
}

/** Bytes that start like a ZIP. */
export function zipBytes(size = 64) {
  const bytes = new Uint8Array(size);
  bytes.set([0x50, 0x4b, 0x03, 0x04]);
  return bytes;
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

/** Routes for an account with `years`, each season exporting a ZIP unless listed in `empty`. */
export function account(years, { empty = [] } = {}) {
  const routes = {};
  for (const y of years) {
    const exportHref = empty.includes(y) ? undefined : `/util/igc-zip/season:${y}`;
    routes[ORIGIN + seasonPath(y, years[0])] = (url) =>
      respond(url, myFlightsPage({ years, shown: y, exportHref }));
    if (exportHref) {
      routes[ORIGIN + exportHref] = (url) =>
        respond(url, zipBytes(), {
          headers: { 'content-disposition': `attachment; filename="igc.${PILOT}.world${y}.zip"` },
        });
    }
  }
  return routes;
}
