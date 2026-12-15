// Camera effects: you vanish with an effect, the others see the effect and then your room, and you come back.
// The test camera has no person in it, so opi-test = fx swaps the cut-out model for a stand-in oval.
// Usage: node tests/camera-fx.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browser = await launch();
const shots = 'E:/imp/scratch/watch-party';
const fxInit = () => localStorage.setItem('opi-test', 'fx');
const fxState = (p) => p.evaluate(() => window.opiFx());
const status = (p) => p.$eval('#status', (e) => e.textContent).catch(() => '');
// Average brightness of the picture someone receives on a tile, to tell the effect from the plain camera.
const tilePixels = (p, who) =>
  p.evaluate((name) => {
    const t = [...document.querySelectorAll('.tile')].find((x) => x.querySelector('.label')?.textContent.includes(name));
    const v = t?.querySelector('video');
    if (!v || !v.videoWidth) return null;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 36;
    const ctx = c.getContext('2d');
    ctx.drawImage(v, 0, 0, 64, 36);
    const d = ctx.getImageData(0, 0, 64, 36).data;
    let dark = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 60) dark++;
    return { w: v.videoWidth, dark };
  }, who);

try {
  const host = await person(browser, 'host', { init: fxInit });
  await host.goto(siteUrl);
  await host.fill('#name-input', 'Host');
  await host.click('#lobby-btn');
  await host.waitForSelector('#app:not([hidden])');
  await waitFor(() => status(host).then((s) => s.includes('you are the captain')), 30000);
  const friend = await person(browser, 'friend');
  await join(friend, 'Friend', host.url(), { cam: true, mic: false });
  await waitFor(() => status(host).then((s) => s.includes('2 aboard')), 30000);
  await waitFor(async () => (await tilePixels(friend, 'Host'))?.w > 0, 30000);
  const before = await tilePixels(friend, 'Host');

  await host.click('#fx-menu > summary');
  check('the effects panel opens from the call bar', await host.$eval('#fx-pop', (e) => e.getBoundingClientRect().height > 100));
  const names = await host.$$eval('.fx-btn', (els) => els.map((e) => e.textContent));
  check('Crows is the first effect', names[0] === 'Crows', names.join(', '));
  check('there are 10 effects', names.length === 10);
  check('Crows is picked by default', await host.$eval('.fx-btn.on', (e) => e.textContent) === 'Crows');
  await waitFor(() => fxState(host).then((s) => s.ready), 20000);
  await sleep(800);
  await host.screenshot({ path: `${shots}/fx-panel.png` });

  await host.keyboard.press('g');
  await sleep(400);
  check('pressing G starts sending the effect', (await fxState(host)).sending === 'effect');
  await friend.screenshot({ path: `${shots}/fx-crows-mid.png` });
  const mid = await tilePixels(friend, 'Host');
  check('the friend sees the crows (dark birds on the picture)', mid && mid.dark > (before?.dark ?? 0) + 5, `${before?.dark} -> ${mid?.dark}`);
  const gone = await waitFor(() => fxState(host).then((s) => s.gone), 5000);
  check('the host is gone after the effect', !!gone);
  await sleep(600);
  await friend.screenshot({ path: `${shots}/fx-gone.png` });
  check('the button now says Come back', (await host.$eval('#fx-go', (e) => e.textContent)) === 'Come back');

  await host.keyboard.press('g');
  const back = await waitFor(() => fxState(host).then((s) => !s.gone && !s.busy && s.sending === 'camera'), 6000);
  check('pressing G again brings the host back to the plain camera', !!back, JSON.stringify(await fxState(host)));

  // Hand signs: switch them on; the ninja Tiger seal is the default.
  await host.evaluate(() => (document.getElementById('fx-menu').open = true));
  await host.click('#fx-hand-check');
  check('the hand sign switch turns on', await host.$eval('#fx-hand-check', (e) => e.checked));
  check('the Tiger seal is the default sign', (await host.$eval('#fx-hand-sign', (e) => e.value)) === 'Seal_Tiger');
  check('it says how to make the seal', (await host.$eval('#fx-hand-how', (e) => e.textContent)).includes('both pointing straight up'));
  check('the reader starts', !!(await waitFor(() => fxState(host).then((s) => s.hand), 8000)));
  await host.screenshot({ path: `${shots}/fx-hand-panel.png` });
  await host.evaluate(() => (document.getElementById('fx-menu').open = false));

  // Hands built point by point the way the hand model reports them (wrist, then 4 points a finger).
  const A = 16 / 9;
  const makeHand = ({ wx, wy, ux, uy, side = 1, fingers = [1, 1, 0, 0], tips = [-0.18, -0.12, 0.1, 0.27], s = 0.12 }) => {
    const vx = -uy * side;
    const vy = ux * side;
    const P = (a, b) => ({ x: (wx + (ux * a + vx * b) * s) / A, y: wy + (uy * a + vy * b) * s });
    const pts = [P(0, 0), P(0.3, -0.35), P(0.55, -0.4), P(0.7, -0.3), P(0.8, -0.15)];
    const lanes = [-0.25, -0.08, 0.1, 0.27];
    lanes.forEach((b, f) => {
      const lane = (k) => b + (tips[f] - b) * k;
      if (fingers[f]) pts.push(P(1, b), P(1.4, lane(0.45)), P(1.65, lane(0.75)), P(1.85, tips[f]));
      else pts.push(P(1, b), P(1.2, b), P(1, b), P(0.85, b));
    });
    return pts;
  };
  const up = { ux: 0, uy: -1 };
  const tiger = [makeHand({ wx: 0.88, wy: 0.75, ...up }), makeHand({ wx: 0.9, wy: 0.75, ...up, side: -1 })];
  const cross = [makeHand({ wx: 0.89, wy: 0.8, ...up }), makeHand({ wx: 0.698, wy: 0.619, ux: 1, uy: 0 })];
  const one = [makeHand({ wx: 0.89, wy: 0.75, ...up })];
  const peace = [makeHand({ wx: 0.89, wy: 0.75, ...up, tips: [-0.6, 0.25, 0.1, 0.27] })];
  const palm = [makeHand({ wx: 0.89, wy: 0.75, ...up, fingers: [1, 1, 1, 1] })];
  const read = (h) => host.evaluate((x) => window.opiFxHands(x), h);
  check('two hands, two fingers up together, read as the Tiger seal', (await read(tiger)) === 'Seal_Tiger', await read(tiger));
  check('fingers crossed in a plus read as the Cross seal', (await read(cross)) === 'Seal_Cross', await read(cross));
  check('one hand, two fingers together, reads as the one-hand seal', (await read(one)) === 'Seal_One', await read(one));
  check('a peace sign V is not a seal', (await read(peace)) === '', await read(peace));
  check('an open hand is not a seal', (await read(palm)) === '', await read(palm));

  const hold = async (hands, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      await read(hands);
      await sleep(100);
    }
  };
  await hold(one, 900);
  await sleep(300);
  check('a different seal does nothing', (await fxState(host)).sending === 'camera');
  await hold(tiger, 250);
  await hold([], 200);
  await sleep(300);
  check('a quick flash of the seal does nothing', (await fxState(host)).sending === 'camera');
  await hold(tiger, 750);
  check('holding the Tiger seal vanishes', !!(await waitFor(() => fxState(host).then((s) => s.gone), 5000)));
  await hold([], 300);
  await sleep(2600);
  await hold(tiger, 750);
  check('holding it again brings you back', !!(await waitFor(() => fxState(host).then((s) => !s.gone && !s.busy && s.sending === 'camera'), 6000)));

  // Turning the camera off while gone drops the effect cleanly.
  await host.keyboard.press('g');
  await waitFor(() => fxState(host).then((s) => s.gone), 6000);
  await host.click('#cam-btn');
  await sleep(1500);
  const off = await fxState(host);
  check('turning the camera off while gone drops the effect', off.sending === 'camera' && !off.gone, JSON.stringify(off));
  const cam = await host.evaluate(() => window.opiCamera());
  check('and the camera really closes', !cam.live, JSON.stringify(cam));
} catch (e) {
  console.log('FAIL (error)', e.message);
  state.failed++;
} finally {
  await browser.close();
  console.log(`${state.passed}/${state.passed + state.failed} passed`);
  process.exit(state.failed ? 1 : 0);
}
