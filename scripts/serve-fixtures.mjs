// A stand-in for XContest on http://localhost:8787, serving the invented
// account from test/fixtures.mjs (2026 and 2025 with exports, 2024 empty)
// and dist/spike.js. For trying the bookmarklet in a real browser without
// touching xcontest.org; see docs/bookmarklet-spike.md.

import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

import { ORIGIN, account } from '../test/fixtures.mjs';

const PORT = Number(process.env.PORT ?? 8787);
const routes = account(['2026', '2025', '2024'], { empty: ['2024'] });

createServer(async (req, res) => {
  if (req.url === '/spike.js') {
    const code = await readFile(new URL('../dist/spike.js', import.meta.url)).catch(() => null);
    if (!code) {
      res.writeHead(404).end('no dist/spike.js: run npm run build:spike first');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/javascript' }).end(code);
    return;
  }
  const route = routes[ORIGIN + req.url];
  if (!route) {
    res.writeHead(404).end('not found');
    return;
  }
  const answer = route(ORIGIN + req.url);
  const headers = Object.fromEntries(answer.headers);
  if (!headers['content-disposition']) headers['content-type'] = 'text/html; charset=utf-8';
  res.writeHead(answer.status, headers).end(Buffer.from(await answer.arrayBuffer()));
}).listen(PORT, '127.0.0.1', () =>
  console.log(`fixtures on http://localhost:${PORT}/world/en/my-flights/`),
);
