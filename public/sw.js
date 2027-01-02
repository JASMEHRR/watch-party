// Lets the video player stream a movie that is still being downloaded.
// The player asks for /stream/<movieId>/<name>; this worker asks the page for
// the bytes, and the page waits until those pieces have arrived from friends.

const VERSION = 4;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const at = url.pathname.indexOf('/stream/');
  if (at === -1) return;
  // The bytes and their type come from someone else in the room: only a player may have them, never a page or frame,
  // or a web page sent as a "movie" would run as part of this site.
  if (event.request.mode === 'navigate' || ['document', 'iframe', 'frame', 'embed', 'object', 'script', 'worker'].includes(event.request.destination)) {
    event.respondWith(new Response('This address only works inside the room.', { status: 403, headers: { 'Content-Type': 'text/plain' } }));
    return;
  }
  const movieId = url.pathname.slice(at + 8).split('/')[0];
  event.respondWith(serve(event, movieId));
});

function ask(client, message) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = (e) => resolve(e.data);
    client.postMessage({ ...message, sw: VERSION }, [channel.port2]);
  });
}

async function findClient(event) {
  if (event.clientId) {
    const c = await self.clients.get(event.clientId);
    if (c) return c;
  }
  const all = await self.clients.matchAll({ type: 'window' });
  return all[0] || null;
}

async function serve(event, movieId) {
  const client = await findClient(event);
  if (!client) return new Response('No open page to stream from', { status: 503 });

  const meta = await ask(client, { type: 'meta', movieId });
  if (meta.error) return new Response(meta.error, { status: 404 });
  const { size, mime, chunkSize } = meta;

  const rangeHeader = event.request.headers.get('Range');
  let start = 0;
  let end = size - 1;
  if (rangeHeader) {
    const m = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
    if (m) {
      if (m[1] === '' && m[2] !== '') {
        start = Math.max(0, size - Number(m[2]));
      } else {
        start = Number(m[1] || 0);
        if (m[2] !== '') end = Math.min(Number(m[2]), size - 1);
      }
    }
  }
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }

  let pos = start;
  const body = new ReadableStream(
    {
      async pull(controller) {
        if (pos > end) {
          controller.close();
          return;
        }
        const length = Math.min(chunkSize - (pos % chunkSize), end - pos + 1);
        const reply = await ask(client, { type: 'read', movieId, offset: pos, length });
        if (reply.error) {
          controller.error(new Error(reply.error));
          return;
        }
        controller.enqueue(new Uint8Array(reply.data));
        pos += reply.data.byteLength;
        if (pos > end) controller.close();
      },
    },
    { highWaterMark: 1 },
  );

  const headers = {
    'Content-Type': /^(video|audio)\/[\w.+-]+$/i.test(mime) ? mime : 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'",
    'Content-Length': String(end - start + 1),
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  };
  if (rangeHeader) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  return new Response(body, { status: rangeHeader ? 206 : 200, headers });
}
