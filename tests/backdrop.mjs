// What is behind you: a blur or a picture. The test camera is a striped wall, so one clear frame of the real room is easy
// to spot on a friend's screen; an oval stands in for the person (opi-test = fx).
//   node tests/backdrop.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const SHOTS = 'E:/imp/scratch/watch-party/shots/';
const { check, state } = makeChecker();
const [b1, b2] = await Promise.all([launch(), launch()]);
const stripes = () => {
  localStorage.setItem('opi-test', 'fx');
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const capture = HTMLCanvasElement.prototype.captureStream; // kept: a check below breaks it for the site only
  navigator.mediaDevices.getUserMedia = async (want) => {
    if (!want?.video) return real(want);
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 360;
    const x = c.getContext('2d');
    let n = 0;
    const draw = () => {
      for (let i = 0; i < 40; i++) {
        x.fillStyle = i % 2 ? '#fff' : '#000';
        x.fillRect(i * 16, 0, 16, 360);
      }
      x.fillStyle = `hsl(${(n += 3) % 360} 80% 50%)`;
      x.fillRect(250, 120, 140, 240); // the person
    };
    draw();
    const s = capture.call(c, 30);
    const timer = setInterval(() => (s.getVideoTracks()[0].readyState === 'live' ? draw() : clearInterval(timer)), 33);
    if (want.audio) (await real({ audio: want.audio })).getAudioTracks().forEach((t) => s.addTrack(t));
    return s;
  };
};
/** Watches a tile all the time and keeps the clearest stripes it ever saw left of the person (0 = smooth, 255 = clear). */
const watch = (p, who) =>
  p.evaluate((name) => {
    window.seen = { most: 0, last: 0, frames: 0, green: 0 };
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 180;
    const x = c.getContext('2d', { willReadFrequently: true });
    clearInterval(window.watching);
    window.watching = setInterval(() => {
      const t = [...document.querySelectorAll('.tile')].find((e) => e.querySelector('.label')?.textContent.includes(name));
      const v = t?.querySelector('video');
      if (!v || v.readyState < 2 || v.hidden || !v.videoWidth) return;
      x.drawImage(v, 0, 0, 320, 180);
      const d = x.getImageData(8, 90, 60, 1).data;
      let lo = 255;
      let hi = 0;
      for (let i = 0; i < d.length; i += 4) {
        lo = Math.min(lo, d[i]);
        hi = Math.max(hi, d[i]);
      }
      window.seen.last = hi - lo;
      window.seen.most = Math.max(window.seen.most, hi - lo);
      window.seen.frames++;
      window.seen.level = (hi + lo) / 2;
    }, 25);
  }, who);
const seen = (p) => p.evaluate(() => window.seen);
const pick = (p, id) => p.evaluate((k) => document.querySelector(`.bd-btn[data-id="${k}"]`).click(), id);
const errors = [];

try {
  const kai = await person(b1, 'Kai', { init: stripes, pro: false });
  const mei = await person(b2, 'Mei', { init: stripes, pro: false });
  for (const p of [kai, mei]) p.on('pageerror', (e) => errors.push(e.message));

  // Before joining: the check shows it, and the choice comes along into the room
  await kai.goto(siteUrl);
  if (await kai.isVisible('#landing').catch(() => false)) await kai.evaluate(() => document.querySelector('#landing [data-start], #landing .btn.primary')?.click());
  await kai.evaluate(() => document.getElementById('preview-btn').click());
  await waitFor(() => kai.$eval('#preview-video', (v) => v.videoWidth > 0), 8000);
  await kai.evaluate(() => {
    const s = document.getElementById('bd-select');
    s.value = 'blur';
    s.dispatchEvent(new Event('change'));
  });
  const flat = await waitFor(() => kai.evaluate(() => {
    const v = document.getElementById('preview-video');
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 180;
    const x = c.getContext('2d');
    x.drawImage(v, 0, 0, 320, 180);
    const d = x.getImageData(8, 90, 60, 1).data;
    let lo = 255;
    let hi = 0;
    for (let i = 0; i < d.length; i += 4) {
      lo = Math.min(lo, d[i]);
      hi = Math.max(hi, d[i]);
    }
    return v.readyState >= 2 && hi - lo < 90 ? hi - lo + 1 : 0;
  }), 8000, 200);
  check('the check before joining shows the blur', !!flat, String(flat));
  await kai.screenshot({ path: `${SHOTS}bd-preview.png` });

  await join(kai, 'Kai', siteUrl);
  await waitFor(() => kai.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  await mei.goto(kai.url());
  await watch(mei, 'Kai');
  await join(mei, 'Mei', kai.url());
  await watch(mei, 'Kai');
  check("a friend who joins gets Kai's camera", !!(await waitFor(async () => (await seen(mei)).frames > 60, 25000)));
  let s = await seen(mei);
  check('and never sees the real room, not even at first', s.most < 90, `clearest ${s.most} over ${s.frames} looks`);

  await watch(mei, 'Kai');
  await kai.evaluate(() => document.getElementById('cam-btn').click());
  await sleep(1200);
  await kai.evaluate(() => document.getElementById('cam-btn').click());
  await waitFor(async () => (await seen(mei)).frames > 80, 12000);
  s = await seen(mei);
  check('turning the camera off and on keeps it blurred all the way', s.frames > 80 && s.most < 90, `clearest ${s.most} over ${s.frames} looks`);

  await pick(kai, 'night');
  await waitFor(async () => (await kai.evaluate(() => window.opiFx().backdrop)) === 'picture', 5000);
  await sleep(1500);
  s = await seen(mei);
  check('a picture replaces the room', s.last < 90 && s.level < 110, JSON.stringify(s));
  await kai.evaluate(() => (document.getElementById('fx-menu').open = true));
  await sleep(500);
  await kai.screenshot({ path: `${SHOTS}bd-room.png` });
  await kai.evaluate(() => (document.getElementById('fx-menu').open = false));

  // An effect over it: you go, the picture stays
  await watch(mei, 'Kai');
  await kai.evaluate(() => document.getElementById('fx-go').click());
  await waitFor(() => kai.evaluate(() => window.opiFx().gone), 12000);
  await sleep(800);
  s = await seen(mei);
  check('vanishing keeps the picture behind you', s.most < 110, `clearest ${s.most}`);
  await kai.evaluate(() => document.getElementById('fx-go').click());
  await waitFor(() => kai.evaluate(() => !window.opiFx().gone), 12000);
  await sleep(1200);
  check('and coming back too', (await kai.evaluate(() => window.opiFx())).sending === 'effect');

  await pick(kai, 'none');
  check('My room shows the real room again', !!(await waitFor(async () => (await seen(mei)).last > 150, 8000)), JSON.stringify(await seen(mei)));
  check('and the plain camera is sent', (await kai.evaluate(() => window.opiFx())).sending === 'camera');

  // If the blur cannot start at all, the camera goes off instead of showing the room
  await pick(kai, 'none');
  await kai.evaluate(() => document.getElementById('cam-btn').click());
  await sleep(800);
  await kai.evaluate(() => {
    localStorage.setItem('opi-backdrop', 'blur');
    document.dispatchEvent(new CustomEvent('opi-backdrop'));
    HTMLCanvasElement.prototype.captureStream = () => { throw new Error('not here'); };
  });
  await watch(mei, 'Kai');
  await kai.evaluate(() => document.getElementById('cam-btn').click());
  const told = await waitFor(() => kai.evaluate(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('could not be covered'))), 9000);
  await sleep(1500);
  check('a blur that cannot start keeps the camera off and says so', !!told && (await kai.getAttribute('#cam-btn', 'aria-label')) === 'Turn camera on' && (await seen(mei)).most < 90, JSON.stringify([!!told, await kai.getAttribute('#cam-btn', 'aria-label'), await seen(mei)]));
  check('no page errors', !errors.length, errors.join(' | '));
} catch (e) {
  check('no crash', false, e.message.slice(0, 400));
} finally {
  await Promise.all([b1.close(), b2.close()]);
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
