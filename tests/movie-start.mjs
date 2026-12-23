// A movie from a local link (like a video app on this PC): everyone sees and hears it.
// The friend in Cameras only is moved to the movie, the picture moves, the sound is on,
// and the bar on the movie plays, pauses and seeks.
//   node tests/movie-start.mjs [siteUrl] [videoPath]
import http from 'node:http';
import fs from 'node:fs';
import { launch, person, join, sleep, waitFor, makeChecker, openAdd } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/', videoPath = 'E:/imp/scratch/watch-party/test.mp4', expect = 'plays'] = process.argv.slice(2);
// expect: 'plays' (a normal MP4) or 'sound-warning' (a file with AC3 sound, which browsers can't play)
const { check, state } = makeChecker();

// A stand-in for a local video app: one video, with byte ranges, readable by websites.
const size = fs.statSync(videoPath).size;
const server = http.createServer((req, res) => {
  const h = { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Range', 'Access-Control-Expose-Headers': 'Content-Range, Content-Length' };
  if (req.method === 'OPTIONS') return res.writeHead(204, h), res.end();
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  const s = m ? +m[1] : 0;
  const e = m && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  res.writeHead(m ? 206 : 200, { ...h, 'Content-Length': e - s + 1, ...(m ? { 'Content-Range': `bytes ${s}-${e}/${size}` } : {}) });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(videoPath, { start: s, end: e }).pipe(res).on('error', () => undefined);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const link = `http://localhost:${server.address().port}/movie.mp4`;

// Chrome asks before a website may read apps on this PC (local network access) and a person clicks Allow.
// A test browser can't click that prompt, so the check is switched off for it, which is the same as Allow.
const browser = await launch(['--disable-features=LocalNetworkAccessChecks']);
// One browser each: two rooms in one browser starve each other's video, and seeking then never finishes
const b2 = await launch(['--disable-features=LocalNetworkAccessChecks']);
const media = (p) => p.evaluate(() => window.opiMedia());
try {
  const host = await person(browser, 'host');
  await join(host, 'Cap', siteUrl, { cam: true, mic: false });
  await waitFor(() => host.$eval('#status', (e) => e.textContent.includes('captain')));
  const friend = await person(b2, 'friend');
  await join(friend, 'Friend', host.url(), { cam: true, mic: false });
  await waitFor(() => host.$$eval('.tile', (t) => t.length === 2), 30000);
  await friend.selectOption('#layout-select', 'meet');

  await openAdd(host);
  await host.fill('#link-input', link);
  await host.click('#link-form button[type=submit]');
  check('the local link loads', !!(await waitFor(async () => (await media(host)).ready >= 2, 20000)), await host.$$eval('.toast', (t) => t.map((x) => x.textContent).join(' | ')));
  check('the bar on the movie shows', await host.$eval('#movie-controls', (e) => !e.hidden));

  // Play from the bar on the movie
  await host.hover('#stage');
  await host.click('#mc-play');
  check('the bar plays the movie', !!(await waitFor(async () => !(await media(host)).paused, 8000)));
  await sleep(1500);
  check('the friend in Cameras only stays there when the movie starts (no automatic switch)', await friend.evaluate(() => document.getElementById('app').dataset.layout === 'meet'));
  // The friend moves to the movie themselves, as they would now.
  await friend.selectOption('#layout-select', 'big');
  const t1 = (await media(friend)).t;
  await sleep(2500);
  const f = await friend.evaluate(() => {
    const v = document.getElementById('player');
    const r = v.getBoundingClientRect();
    return { t: v.currentTime, muted: v.muted, volume: v.volume, w: r.width, h: r.height, frames: v.getVideoPlaybackQuality?.().totalVideoFrames ?? 0 };
  });
  check('the friend sees the picture move', f.t > t1 + 1 && f.w > 300 && f.frames > 10, JSON.stringify(f));
  check('the friend hears it: sound on and volume up', !f.muted && f.volume > 0.5, JSON.stringify(f));
  // A local link is read on the captain's PC and sent ahead to friends in pieces, like a file
  const ahead = await waitFor(() => friend.$eval('#movie-sub', (e) => /Downloaded \d+%|Saved on this device/.test(e.textContent) && e.textContent), 15000);
  check('it is sent ahead to the friend in pieces', !!ahead, ahead || (await friend.$eval('#movie-sub', (e) => e.textContent)));
  check('the captain sends it from this PC', /Playing from this device/.test(await host.$eval('#movie-sub', (e) => e.textContent)), await host.$eval('#movie-sub', (e) => e.textContent));
  await sleep(2500);
  const warned = await host.$$eval('.toast', (t) => t.some((x) => x.textContent.includes('No sound is coming out')));
  if (expect === 'sound-warning') check('a movie with AC3 sound gets a clear warning', warned);
  else check('a normal movie gets no format warning', !warned);
  const h = await host.evaluate(() => ({ muted: document.getElementById('player').muted, volume: document.getElementById('player').volume }));
  check('the captain hears it too', !h.muted && h.volume > 0.5, JSON.stringify(h));

  // Pause and seek from the bar
  await host.hover('#stage');
  await host.click('#mc-play');
  check('the bar pauses it for everyone', !!(await waitFor(async () => (await media(friend)).paused, 8000)));
  await host.$eval('#mc-seek', (s) => {
    s.value = '20';
    s.dispatchEvent(new Event('input'));
    s.dispatchEvent(new Event('change'));
  });
  check('the bar seeks for everyone', !!(await waitFor(async () => Math.abs((await media(friend)).t - 20) < 1.5, 10000)), JSON.stringify(await media(friend)));
  check('the browser bar is off (one set of controls)', !(await host.$eval('#player', (v) => v.controls)));
} catch (err) {
  console.error('test crashed:', err);
  state.failed++;
} finally {
  await Promise.all([browser.close(), b2.close()]);
  server.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
