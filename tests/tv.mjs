// Send to TV: a laptop room with a movie, a TV page at TV size gets the room by its code, joins by itself in
// TV mode (only the movie), and the remote's keys play, pause, seek and leave. Also the Glass Home messages.
// node tests/tv.mjs [site] [video]
import { launch, person, join, waitFor, makeChecker } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/', videoPath = 'E:/imp/scratch/watch-party/test.mp4'] = process.argv.slice(2);
const shots = 'E:/imp/scratch/watch-party/shots';
const { check, state } = makeChecker();
const browser = await launch();
const errors = [];
try {
  const cap = await person(browser, 'Cap', { pro: false });
  await join(cap, 'Cap', siteUrl, { cam: true, mic: true });

  // The TV: Fire TV size, no camera or mic.
  const tvCtx = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  // Every connection the TV opens, to count the video it decodes.
  await tvCtx.addInitScript(() => {
    const Orig = window.RTCPeerConnection;
    window.__pcs = [];
    window.RTCPeerConnection = function (...a) {
      const pc = new Orig(...a);
      window.__pcs.push(pc);
      return pc;
    };
    window.RTCPeerConnection.prototype = Orig.prototype;
  });
  const tv = await tvCtx.newPage();
  tv.on('pageerror', (e) => errors.push(e.message));
  await tv.goto(new URL('tv.html', siteUrl).href);
  await waitFor(() => tv.$eval('#code', (e) => /^\d{3} \d{3}$/.test(e.textContent)), 15000);
  const code = (await tv.textContent('#code')).replace(/\D/g, '');
  check('the TV page shows a 6-digit code', code.length === 6, code);
  await tv.screenshot({ path: `${shots}/tv-pair.png` });

  // The laptop sends the room.
  await cap.evaluate(() => document.querySelector('#more-pop')?.closest('details')?.setAttribute('open', ''));
  await cap.click('#tv-btn');
  await cap.fill('#tv-code', `${code.slice(0, 3)} ${code.slice(3)}`);
  await cap.click('#tv-send');
  const sent = await waitFor(() => cap.$eval('#tv-note', (e) => e.textContent.startsWith('Sent')), 40000).catch(() => false);
  check('Send to TV reaches the TV', !!sent, await cap.textContent('#tv-note'));
  await waitFor(() => tv.evaluate(() => document.body.classList.contains('tv') && location.hash.includes('room=')), 15000).catch(() => undefined);
  check('the TV opens the room in TV mode', await tv.evaluate(() => document.body.classList.contains('tv')));
  const seen = await waitFor(() => cap.evaluate(() => [...document.querySelectorAll('.tile .label')].some((l) => l.textContent.includes('TV'))), 30000).catch(() => false);
  check('the laptop sees the TV join, by itself, as "TV"', !!seen);
  await tv.waitForTimeout(800);
  await tv.screenshot({ path: `${shots}/tv-waiting.png` });
  const decoded = () =>
    tv.evaluate(async () => {
      let n = 0;
      for (const pc of window.__pcs) {
        if (pc.connectionState === 'closed') continue;
        (await pc.getStats()).forEach((r) => {
          if (r.type === 'inbound-rtp' && r.kind === 'video') n += r.framesDecoded || 0;
        });
      }
      return n;
    });
  await tv.waitForTimeout(4000);
  const f0 = await decoded();
  await tv.waitForTimeout(3000);
  const f1 = await decoded();
  check('the TV decodes no camera video (it crashes a Fire TV Stick)', f1 === f0, `${f0} -> ${f1} frames`);
  check('no live video stream is attached on the TV', await tv.evaluate(() => [...document.querySelectorAll('video')].every((v) => !(v.srcObject instanceof MediaStream) || !v.srcObject.getVideoTracks().some((t) => t.readyState === 'live'))));
  check('before a movie, the TV says to pick one on the laptop', await tv.$eval('.tv-wait', (e) => !e.hidden && e.textContent.includes('Pick a movie')));

  // A movie: the TV shows only it.
  await cap.setInputFiles('#file-input', videoPath);
  await waitFor(() => tv.evaluate(() => document.querySelector('#player').readyState >= 2), 60000).catch(() => undefined);
  await cap.$eval('#player', (v) => v.play());
  const playing = await waitFor(() => tv.evaluate(() => !document.querySelector('#player').paused), 20000).catch(() => false);
  check('the movie plays on the TV', !!playing);
  const fills = await tv.evaluate(() => {
    const r = document.querySelector('#player').getBoundingClientRect();
    const bar = document.querySelector('.callbar, .topbar');
    return r.width >= innerWidth - 2 && r.height >= innerHeight - 2 && (!bar || bar.getBoundingClientRect().height === 0);
  });
  check('on the TV the movie fills the screen, nothing else on it', fills);

  // The remote.
  await tv.keyboard.press('Enter');
  const paused = await waitFor(() => cap.evaluate(() => document.querySelector('#player').paused), 10000).catch(() => false);
  check('OK on the remote pauses it for the room', !!paused);
  await tv.waitForTimeout(400);
  await tv.screenshot({ path: `${shots}/tv-paused.png` });
  check('paused, the glass bar shows the title and time', await tv.$eval('.tv-osd', (e) => e.classList.contains('show') && e.textContent.includes('Paused')));
  const t0 = await tv.evaluate(() => document.querySelector('#player').currentTime);
  await tv.keyboard.press('ArrowRight');
  await tv.waitForTimeout(600);
  const t1 = await tv.evaluate(() => document.querySelector('#player').currentTime);
  check('right skips forward 10 seconds', t1 - t0 > 8 || t1 >= (await tv.evaluate(() => document.querySelector('#player').duration)) - 1, `${t0.toFixed(1)} -> ${t1.toFixed(1)}`);
  await tv.keyboard.press('ArrowLeft');
  await tv.waitForTimeout(600);
  const t2 = await tv.evaluate(() => document.querySelector('#player').currentTime);
  check('left skips back 10 seconds', t1 - t2 > 8 || t2 < 1, `${t1.toFixed(1)} -> ${t2.toFixed(1)}`);
  // A TV keeps the movie in memory only (a Fire TV Stick has too little space to save one).
  const onDisk = await tv.evaluate(async () => {
    try {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('movies');
      let total = 0;
      for await (const h of dir.values()) if (h.kind === 'file') total += (await h.getFile()).size;
      return total;
    } catch {
      return 0;
    }
  });
  check('the TV saves nothing to its storage', onDisk === 0, `${onDisk} bytes`);
  // A jump far ahead: the TV fetches that part and plays on.
  const dur = await cap.evaluate(() => document.querySelector('#player').duration);
  await cap.evaluate((d) => { const v = document.querySelector('#player'); v.currentTime = d * 0.85; v.play(); }, dur);
  await tv.keyboard.press('MediaPlayPause');
  const far = await waitFor(async () => {
    const st = await tv.evaluate(() => { const v = document.querySelector('#player'); return { t: v.currentTime, p: v.paused, r: v.readyState }; });
    return st.t > dur * 0.8 && !st.p && st.r >= 3;
  }, 40000).catch(() => false);
  check('after a jump near the end, the TV plays from there', !!far, `${(await tv.evaluate(() => document.querySelector('#player').currentTime)).toFixed(1)} of ${dur.toFixed(0)} s`);
  await cap.evaluate(() => document.querySelector('#player').pause());
  await tv.waitForTimeout(800);
  await tv.keyboard.press('MediaPlayPause');
  const again = await waitFor(() => cap.evaluate(() => !document.querySelector('#player').paused), 10000).catch(() => false);
  check('Play/Pause on the remote plays it again', !!again);

  // Glass Home passes Back in: the first asks, the second leaves.
  const replies = await tv.evaluate(async () => {
    const got = [];
    const ask = () =>
      new Promise((res) => {
        const on = (e) => {
          if (e.data?.opi) {
            removeEventListener('message', on);
            res(e.data.opi);
          }
        };
        addEventListener('message', on);
        // Sent as if from the parent: the page only listens to its parent, which in a test is itself.
        window.postMessage({ glasshome: 'back' }, '*');
      });
    got.push(await ask());
    got.push(await ask());
    return got;
  });
  check('Back from Glass Home: the first press asks, the second leaves', replies[0] === 'stay' && replies[1] === 'leave', replies.join(','));
  const gone = await waitFor(() => cap.evaluate(() => ![...document.querySelectorAll('.tile .label')].some((l) => l.textContent.includes('TV'))), 30000).catch(() => false);
  check('after leaving, the TV is gone from the room', !!gone);
  check('no page errors on the TV', errors.length === 0, errors.join(' | '));
} catch (err) {
  check('no crash', false, String(err?.message ?? err).slice(0, 300));
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
