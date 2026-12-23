// A stand-in for XContest on http://localhost:8787, serving the invented
// account from test/fixtures.mjs (2026, 2025 and 2023 with exports, 2024
// empty) and, under /site/, the install page with a bookmark that loads
// backup.js from here. For trying the bookmarklet in a real browser without
// touching xcontest.org; see docs/bookmarklet.md. POST /flights stands in for
// Free Flight Database and prints what it gets; the database forgets on exit.
//
//   FAIL=2025:429 npm run serve:fixtures   answers 429 for the 2025 export
//   ALL_IGC=2025 npm run serve:fixtures    2025 also shows an ALL IGC link
//   UPLOAD=503 npm run serve:fixtures      every upload answers 503
//   LATEST=0.2.0 npm run serve:fixtures    latest.json says 0.2.0 is out

import { createServer } from 'node:http';
import { buffer } from 'node:stream/consumers';

import { ORIGIN, account } from '../test/fixtures.mjs';
import { freeFlightDb } from '../test/free-flight-db.mjs';
import { exportZip } from '../test/igc-fixtures.mjs';
import { buildSite } from './build.mjs';

const PORT = Number(process.env.PORT ?? 8787);
const [failYear, failStatus] = (process.env.FAIL ?? '').split(':');

// Three invented flights a season, with personal data in them to try "Also save a copy without personal data" on.
const flights = (year) => [1, 2, 3].map((day) => `${year}-07-0${day}`);
const routes = account(['2026', '2025', '2024', '2023'], {
  empty: ['2024'],
  allIgc: (process.env.ALL_IGC ?? '').split(','),
  zip: (year) => exportZip(flights(year)),
});
const site = await buildSite({ base: `http://localhost:${PORT}/site/`, local: true });
if (process.env.LATEST)
  site.files.set('latest.json', JSON.stringify({ version: process.env.LATEST }));

const db = freeFlightDb({
  fail: () => process.env.UPLOAD && new Response('', { status: Number(process.env.UPLOAD) }),
});
/** The headers the real database answers other sites with. */
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST',
  'access-control-allow-headers': 'content-type',
};

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', ORIGIN).pathname;
  if (path === '/flights') {
    if (req.method === 'OPTIONS') return res.writeHead(204, CORS).end();
    const answer = await db.post(await buffer(req));
    console.log(`upload: ${answer.status}, cookie ${req.headers.cookie ? 'SENT' : 'none'}`);
    return res.writeHead(answer.status, CORS).end(await answer.text());
  }
  if (path.startsWith('/site/')) {
    const rest = path.slice('/site/'.length);
    const file = site.files.get(rest === '' || rest.endsWith('/') ? `${rest}index.html` : rest);
    if (!file) return res.writeHead(404).end('not found');
    const type = path.endsWith('.js')
      ? 'text/javascript'
      : path.endsWith('.json')
        ? 'application/json'
        : path.endsWith('.css')
          ? 'text/css; charset=utf-8'
          : 'text/html; charset=utf-8';
    return res.writeHead(200, { 'content-type': type }).end(file);
  }

  const route = routes[ORIGIN + req.url];
  if (!route) return res.writeHead(404).end('not found');
  const answer = await route(ORIGIN + req.url);
  if (failYear && answer.headers.get('content-disposition')?.includes(`world${failYear}.zip`)) {
    return res.writeHead(Number(failStatus)).end('refused (FAIL is set)');
  }
  const headers = Object.fromEntries(answer.headers);
  if (!headers['content-disposition']) headers['content-type'] = 'text/html; charset=utf-8';
  res.writeHead(answer.status, headers).end(Buffer.from(await answer.arrayBuffer()));
}).listen(PORT, '127.0.0.1', () => {
  console.log(`install page: http://localhost:${PORT}/site/`);
  console.log(`fixture my-flights: http://localhost:${PORT}/world/en/my-flights/`);
});
