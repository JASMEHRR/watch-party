// The link helper (tools/link-helper.mjs) serves the watch party site only. Another website must not be able to run
// its own page through it and then read addresses on this computer or home network; a player must still get video.
// Usage: node tests/helper-safe.mjs   (the helper must not be running already)
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch, waitFor, makeChecker } from './helpers.mjs';

const { check, state } = makeChecker();
const HELPER = 'http://127.0.0.1:8787';
const at = (port, path) => `${HELPER}/stream?url=${encodeURIComponent(`http://127.0.0.1:${port}${path}`)}`;
const serve = (fn) => new Promise((r) => { const s = http.createServer(fn).listen(0, '127.0.0.1', () => r(s)); });
const clip = readFileSync(process.argv[2] || 'E:/imp/scratch/watch-party/test.mp4');
const router = await serve((_q, res) => res.writeHead(200, { 'content-type': 'text/plain' }).end('router secret'));
const bad = await serve((q, res) => {
  if (q.url === '/v.mp4') {
    const [, from, to] = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? 'bytes=0-');
    const end = to ? Number(to) : clip.length - 1;
    return res.writeHead(206, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': end - from + 1, 'content-range': `bytes ${from}-${end}/${clip.length}` }).end(clip.subarray(Number(from), end + 1));
  }
  res.writeHead(200, { 'content-type': 'text/html' }).end(`<title>ran</title><script>fetch(${JSON.stringify(at(router.address().port, '/'))}).then(r=>r.text()).then(t=>document.title='read: '+t)</script>`);
});
const helper = spawn(process.execPath, [fileURLToPath(new URL('../tools/link-helper.mjs', import.meta.url))], { stdio: 'ignore' });
const browser = await launch();
try {
  check('the helper is up', !!(await waitFor(() => fetch(`${HELPER}/ping`).then((r) => r.ok), 8000)));
  const page = await browser.newPage();
  await page.goto(at(bad.address().port, '/')).catch(() => undefined);
  await page.waitForTimeout(1500);
  const title = await page.title();
  check("another website's page does not run through it", !/ran|read/.test(title), title);
  const site = { origin: 'https://onepieceit.vercel.app' };
  const r = await fetch(at(bad.address().port, '/v.mp4'), { headers: { ...site, range: 'bytes=0-0' } });
  check('the watch party site can read a video', r.ok && r.headers.get('access-control-allow-origin') === site.origin && /video/.test(r.headers.get('content-type')));
  check('another site is refused', (await fetch(at(router.address().port, '/'), { headers: { origin: 'https://example.com' } })).status === 403);
  await page.goto(`http://127.0.0.1:${router.address().port}/`);
  const wide = await page.evaluate((src) => new Promise((done) => { const v = document.createElement('video'); v.onloadedmetadata = () => done(v.videoWidth); v.onerror = () => done(0); v.src = src; }), at(bad.address().port, '/v.mp4'));
  check('a player still plays through it', wide > 0, `${wide} wide`);
} catch (e) {
  console.log('ERROR', e);
  state.failed++;
} finally {
  await browser.close();
  helper.kill();
  router.close();
  bad.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
