// Link helper: lets the watch party site read a local video link that the
// program behind it does not allow websites to read.
// Run on the host's PC:  node tools/link-helper.mjs   (or double-click "Start link helper.bat")
// Only the watch party site may use it, and it only listens on this PC.

import http from 'node:http';
import { Readable } from 'node:stream';

const PORT = 8787;
const ALLOWED_ORIGINS = new Set([
  'https://jasmehrr.github.io',
  'https://onepieceit.vercel.app',
  'http://localhost:4173',
  'http://localhost:5173',
  // Extra sites, comma separated, e.g. HELPER_ORIGINS=https://my-copy.vercel.app
  ...(process.env.HELPER_ORIGINS ?? '').split(',').map((o) => o.trim()).filter((o) => /^https:\/\/[a-z0-9.-]+$/i.test(o)),
]);
const PASS_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag'];

function corsHeaders(origin) {
  if (!ALLOWED_ORIGINS.has(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'Range',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Content-Type, Accept-Ranges',
    'Access-Control-Allow-Private-Network': 'true',
    Vary: 'Origin',
  };
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin ?? '';
  const cors = corsHeaders(origin);

  if (origin && !cors['Access-Control-Allow-Origin']) {
    res.writeHead(403, { 'Content-Type': 'text/plain' }).end('This helper only works with the watch party site.');
    return;
  }
  // Players send no Origin, so those pass. Anything else without one is a page opened at this address, which could
  // otherwise read whatever this PC can reach.
  const dest = req.headers['sec-fetch-dest'];
  if (!origin && dest && dest !== 'video' && dest !== 'audio') {
    res.writeHead(403, { 'Content-Type': 'text/plain' }).end('This helper only works with the watch party site.');
    return;
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors).end();
    return;
  }

  const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
  if (url.pathname === '/ping') {
    res.writeHead(200, { ...cors, 'Content-Type': 'text/plain' }).end('ok');
    return;
  }
  if (url.pathname !== '/stream' || (req.method !== 'GET' && req.method !== 'HEAD')) {
    res.writeHead(404, cors).end();
    return;
  }

  let target;
  try {
    target = new URL(url.searchParams.get('url') ?? '');
    if (target.protocol !== 'http:' && target.protocol !== 'https:') throw new Error('bad protocol');
  } catch {
    res.writeHead(400, { ...cors, 'Content-Type': 'text/plain' }).end('Give a valid http(s) link.');
    return;
  }

  const abort = new AbortController();
  res.on('close', () => abort.abort());
  try {
    const headers = {};
    if (req.headers.range) headers.Range = req.headers.range;
    const upstream = await fetch(target, { method: req.method, headers, signal: abort.signal, redirect: 'follow' });
    const out = { ...cors, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'" };
    for (const h of PASS_HEADERS) {
      const v = upstream.headers.get(h);
      if (v) out[h] = v;
    }
    res.writeHead(upstream.status, out);
    if (req.method === 'HEAD' || !upstream.body) {
      res.end();
      return;
    }
    Readable.fromWeb(upstream.body)
      .on('error', () => res.destroy())
      .pipe(res);
  } catch (err) {
    if (abort.signal.aborted) return;
    console.error(`Could not reach ${target.href}: ${err.message}`);
    if (!res.headersSent) {
      res.writeHead(502, { ...cors, 'Content-Type': 'text/plain' }).end(`Could not reach the link: ${err.message}`);
    } else {
      res.destroy();
    }
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') console.error(`Port ${PORT} is busy. The helper may already be running.`);
  else console.error(err);
  process.exit(1);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Link helper running on http://127.0.0.1:${PORT}`);
  console.log('Keep this window open during the watch party. Close it when you are done.');
});
