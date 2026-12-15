// Weaker setups: a small, slow camera (320x180 at 12 frames a second) on a computer slowed to a tenth of its
// speed, in a browser without canvas blur or rounded shapes (like older Safari on a Mac). Effects must still play and come back, Auto must go lighter by itself, and Light must stick when picked.
// Usage: node tests/weak-camera.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browser = await launch();
const fxState = (p) => p.evaluate(() => window.opiFx());
const status = (p) => p.$eval('#status', (e) => e.textContent).catch(() => '');

// Swaps the camera for a small, slow picture of a moving shape.
const weakCam = () => {
  localStorage.setItem('opi-test', 'fx');
  localStorage.removeItem('wp-fx-tier-learned');
  localStorage.setItem('wp-fx', 'logswap');
  // Older Safari has neither of these.
  delete CanvasRenderingContext2D.prototype.filter;
  delete CanvasRenderingContext2D.prototype.roundRect;
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => {
    const s = await real(c);
    if (!c?.video) return s;
    const cv = document.createElement('canvas');
    cv.width = 320;
    cv.height = 180;
    const x = cv.getContext('2d');
    setInterval(() => {
      const t = performance.now() / 1000;
      x.fillStyle = '#556';
      x.fillRect(0, 0, 320, 180);
      x.fillStyle = '#dca';
      x.beginPath();
      x.ellipse(160 + Math.sin(t) * 40, 110, 45, 70, 0, 0, Math.PI * 2);
      x.fill();
    }, 80);
    const track = cv.captureStream(12).getVideoTracks()[0];
    s.getVideoTracks().forEach((v) => v.stop());
    return new MediaStream([track, ...s.getAudioTracks()]);
  };
};

try {
  const host = await person(browser, 'host', { init: weakCam });
  const errors = [];
  host.on('pageerror', (e) => errors.push(e.message));
  host.on('console', (m) => m.type() === 'warning' && /effect/i.test(m.text()) && errors.push(m.text()));
  await host.goto(siteUrl);
  await host.fill('#name-input', 'Host');
  await host.click('#lobby-btn');
  await host.waitForSelector('#app:not([hidden])');
  await waitFor(() => status(host).then((s) => s.includes('you are the captain')), 30000);
  const friend = await person(browser, 'friend');
  await join(friend, 'Friend', host.url(), { cam: false, mic: false });
  await waitFor(() => status(host).then((s) => s.includes('2 aboard')), 30000);

  check('Auto is the default quality', (await host.$eval('#fx-quality', (e) => e.value)) === 'auto');
  const cdp = await host.context().newCDPSession(host);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 10 });

  // Keep the effect picture running (afterimage trail) so Auto has frames to judge.
  const startTier = (await fxState(host)).tier;
  await host.evaluate(() => (document.getElementById('fx-menu').open = true));
  await host.click('#fx-trail-check');
  await waitFor(() => fxState(host).then((s) => s.trail && s.sending === 'effect'), 15000);
  await sleep(3000);
  check('the panel says which level it uses', (await host.$eval('#fx-quality-note', (e) => e.textContent)).includes('Now using'));
  await host.click('#fx-trail-check');
  await waitFor(() => fxState(host).then((s) => !s.trail && s.sending === 'camera'), 10000);

  await host.evaluate(() => {
    document.getElementById('fx-menu').open = false;
    document.activeElement?.blur();
  });
  await host.keyboard.press('g');
  const gone = await waitFor(() => fxState(host).then((s) => (s.gone && !s.busy ? s : null)), 20000);
  // A look at the picture being sent (the canvas behind the effect track).
  const frame = await host.evaluate(() => {
    const seen = new Set();
    for (const v of document.querySelectorAll('video')) {
      const c = v.srcObject?.getVideoTracks?.()[0]?.canvas;
      if (c?.toDataURL) seen.add(c);
    }
    // The last one made is the effect picture (the test camera is made first).
    const last = [...seen].pop();
    return last ? last.toDataURL('image/png') : null;
  });
  if (frame) (await import('node:fs')).writeFileSync('E:/imp/scratch/watch-party/weak-gone.png', Buffer.from(frame.split(',')[1], 'base64'));
  check('a vanish still plays to the end on the slow setup', !!gone, JSON.stringify(await fxState(host)));
  const t = gone?.timing;
  const fps = t && t.gaps.length ? 1000 / (t.gaps.reduce((a, b) => a + b, 0) / t.gaps.length) : 0;
  check('on a slow computer Auto goes lighter by itself', gone && gone.tier !== startTier, `${startTier} -> ${gone?.tier}`);
  check('it keeps a watchable frame rate (12 or more a second)', fps >= 12, `${fps.toFixed(1)} fps`);
  await sleep(300);
  await host.keyboard.press('g');
  check('and comes back', !!(await waitFor(() => fxState(host).then((s) => !s.gone && !s.busy && s.sending === 'camera'), 20000)));

  // Picking Light sticks, whatever Auto learned.
  await host.evaluate(() => {
    const s = document.getElementById('fx-quality');
    s.value = 'light';
    s.dispatchEvent(new Event('change'));
  });
  check('picking Light uses the light level', (await fxState(host)).tier === 'light');
  check('the browser really has no canvas blur', !(await host.evaluate(() => 'filter' in CanvasRenderingContext2D.prototype)));
  check('no effect errors without canvas blur or rounded shapes', errors.length === 0, errors.slice(0, 3).join(' | '));
  check('and is remembered', (await host.evaluate(() => localStorage.getItem('wp-fx-quality'))) === 'light');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
} catch (e) {
  console.log('FAIL (error)', e.message);
  state.failed++;
} finally {
  console.log(`${state.passed}/${state.passed + state.failed} passed`);
  await browser.close();
  process.exit(state.failed ? 1 : 0);
}
