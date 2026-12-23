// Reload check: a friend who reloads mid-movie keeps what was already downloaded.
// Usage: node tests/resume.mjs <siteUrl> <videoPath>
import { chromium } from 'playwright-core';
import { givePro, steadyControls, knownVisitor, openAdd } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/', videoPath] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // keep waiting
    }
    await sleep(250);
  }
  return null;
}
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

// LINK_URL=http://localhost:8099/movie.mp4 serves videoPath there, so the host uses a link instead of a file.
let linkServer = null;
if (process.env.LINK_URL) {
  const http = await import('node:http');
  const fs = await import('node:fs');
  const size = fs.statSync(videoPath).size;
  linkServer = http
    .createServer((req, res) => {
      const h = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Range, Content-Length',
        'Access-Control-Allow-Headers': 'Range',
        'Accept-Ranges': 'bytes',
        'Content-Type': 'video/mp4',
      };
      if (req.method === 'OPTIONS') return res.writeHead(204, h).end();
      const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
      if (!m) {
        res.writeHead(200, { ...h, 'Content-Length': size });
        return req.method === 'HEAD' ? res.end() : fs.createReadStream(videoPath).pipe(res);
      }
      const start = Number(m[1]);
      const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      res.writeHead(206, { ...h, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${size}` });
      fs.createReadStream(videoPath, { start, end }).pipe(res);
    })
    .listen(new URL(process.env.LINK_URL).port);
}

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
});
async function person(label) {
  const ctx = await browser.newContext({ permissions: ['camera', 'microphone'] });
  await knownVisitor(ctx);
  await steadyControls(ctx);
  await givePro(ctx);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[${label} pageerror] ${e.message}`));
  return page;
}
const sub = (p) => p.$eval('#movie-sub', (e) => e.textContent);

try {
  const host = await person('host');
  await host.goto(siteUrl);
  await host.fill('#name-input', 'Host');
  await host.click('#lobby-btn');
  await host.waitForSelector('#app:not([hidden])');
  const roomUrl = host.url();

  const friend = await person('friend');
  await friend.goto(roomUrl);
  await friend.fill('#name-input', 'Friend');
  await friend.click('#lobby-btn');
  await waitFor(() => host.$eval('#status', (e) => e.textContent.includes('2 aboard')), 45000);
  if (process.env.LINK_URL) {
    await openAdd(host);
    await host.fill('#link-input', process.env.LINK_URL);
    await host.click('#link-form button[type=submit]');
  } else {
    await host.setInputFiles('#file-input', videoPath);
  }
  await waitFor(() => sub(friend).then((t) => t.includes('Saved on this device')), 90000);
  check('friend downloads the movie', (await sub(friend)).includes('Saved on this device'));

  await host.$eval('#player', (v) => {
    v.currentTime = 50;
    return v.play();
  });
  await sleep(3000);

  // Reload, like pressing F5
  await friend.reload();
  await friend.fill('#name-input', 'Friend');
  await friend.click('#lobby-btn');
  const resumed = await waitFor(() => sub(friend).then((t) => (t.includes('Saved on this device') ? t : null)), 20000);
  check('after reload the movie is still saved (no re-download)', !!resumed, await sub(friend));
  const playingAt = await waitFor(
    () => friend.$eval('#player', (v) => (!v.paused && v.currentTime > 50 ? v.currentTime : null)),
    20000,
  );
  check('after reload the friend jumps to where everyone is', !!playingAt, `at ${playingAt?.toFixed?.(1)} s`);
  // Host reloads: a remembered link reconnects on its own (no re-download from friends)
  if (process.env.LINK_URL) {
    await host.reload();
    await host.fill('#name-input', 'Host');
    await host.click('#lobby-btn');
    const back = await waitFor(() => sub(host).then((t) => (t.includes('Playing from this device') ? t : null)), 30000);
    check('host reload reconnects the link', !!back, await sub(host));
    check('host is still host after reload', !!(await waitFor(() => host.$eval('#status', (e) => e.textContent.includes('you are the captain')), 15000)));
    check('friend did not see the host leave', !(await friend.$eval('#host-banner', (e) => !e.hidden)));
  }
  const storage = await friend.evaluate(() => ({ saved: localStorage.getItem('wp-saved'), bits: Object.keys(localStorage).filter((k) => k.startsWith('wp-bits-')).length }));
  console.log('storage', JSON.stringify(storage));
} catch (err) {
  console.error('crashed', err);
  failed++;
} finally {
  await browser.close();
  linkServer?.close();
}
process.exit(failed ? 1 : 0);
