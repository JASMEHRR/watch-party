// Brighten me in the dark: a dark camera reaches the friend lighter, a bright one is left alone, and it works with a blur.
//   node tests/brighten.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const [b1, b2] = await Promise.all([launch(), launch()]);
/** A camera in a dark room; window.light sets how dark. */
const dark = () => {
  localStorage.setItem('opi-test', 'fx');
  window.light = 26;
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (want) => {
    if (!want?.video) return real(want);
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 360;
    const x = c.getContext('2d');
    let n = 0;
    const draw = () => {
      const l = window.light;
      x.fillStyle = `rgb(${l} ${l} ${l})`;
      x.fillRect(0, 0, 640, 360);
      x.fillStyle = `rgb(${l + 20} ${l + 10} ${l})`;
      n = (n + 2) % 600;
      x.fillRect(n, 100, 40, 200);
    };
    draw();
    const s = c.captureStream(30);
    setInterval(draw, 33);
    if (want.audio) (await real({ audio: want.audio })).getAudioTracks().forEach((t) => s.addTrack(t));
    return s;
  };
};
/** How light Kai's picture is on this person's screen, 0 to 255. */
const mean = (p) =>
  p.evaluate(() => {
    const v = [...document.querySelectorAll('.tile')].find((e) => e.querySelector('.label')?.textContent.includes('Kai'))?.querySelector('video');
    if (!v || v.readyState < 2 || !v.videoWidth) return -1;
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 18;
    const x = c.getContext('2d');
    x.drawImage(v, 0, 0, 32, 18);
    const d = x.getImageData(0, 0, 32, 18).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += (d[i] + d[i + 1] + d[i + 2]) / 3;
    return Math.round(s / (d.length / 4));
  });
const flip = (p, on) =>
  p.evaluate((v) => {
    const c = document.getElementById('bright-check');
    c.checked = v;
    c.dispatchEvent(new Event('change'));
  }, on);
const sending = (p) => p.evaluate(() => window.opiFx().sending);
const errors = [];

try {
  const kai = await person(b1, 'Kai', { init: dark, pro: false });
  const mei = await person(b2, 'Mei', { pro: false });
  for (const p of [kai, mei]) p.on('pageerror', (e) => errors.push(e.message));
  await join(kai, 'Kai', siteUrl);
  await waitFor(() => kai.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  await join(mei, 'Mei', kai.url());
  const isDark = async () => {
    const m = await mean(mei);
    return m > 5 && m < 45;
  };
  const got = await waitFor(isDark, 25000);
  const look = () => [...document.querySelectorAll('.tile')].map((t) => [t.querySelector('.label')?.textContent, ...[...t.querySelectorAll('video')].map((v) => `${v.videoWidth}x${v.videoHeight} ready ${v.readyState} paused ${v.paused} hidden ${v.hidden} tracks ${v.srcObject?.getVideoTracks().map((k) => `${k.readyState}${k.muted ? ' muted' : ''}`)}`)].join(' '));
  check('the friend first gets a dark picture', !!got, got ? '' : `${await mean(mei)} / Mei has ${JSON.stringify(await mei.evaluate(look))} / Kai has ${JSON.stringify(await kai.evaluate(look))} / ${await mei.textContent('#status')}`);
  const before = await mean(mei);
  await flip(kai, true);
  check('switched on, the friend sees it much lighter', !!(await waitFor(async () => (await mean(mei)) > before * 2, 12000)), `${before} to ${await mean(mei)}`);
  check('both switches agree', await kai.evaluate(() => document.getElementById('fx-bright-check').checked));
  await kai.evaluate(() => (window.light = 150));
  await sleep(4000);
  const bright = await mean(mei);
  check('in a bright room it leaves you alone', bright > 135 && bright < 170, String(bright));
  await kai.evaluate(() => {
    window.light = 26;
    document.querySelector('.bd-btn[data-id="blur"]').click();
  });
  await sleep(4500);
  check('it works together with a blur', (await mean(mei)) > before * 1.8, String(await mean(mei)));
  await kai.evaluate(() => document.querySelector('.bd-btn[data-id="none"]').click());
  await sleep(1500);
  check('and stays on when the blur goes', (await mean(mei)) > before * 1.8 && (await sending(kai)) === 'effect', String(await mean(mei)));
  await flip(kai, false);
  check('switched off, the plain camera is back', !!(await waitFor(async () => (await sending(kai)) === 'camera' && (await mean(mei)) < 45, 8000)), String(await mean(mei)));
  check('no page errors', !errors.length, errors.join(' | '));
} catch (e) {
  check('no crash', false, e.message.slice(0, 400));
} finally {
  await Promise.all([b1.close(), b2.close()]);
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
