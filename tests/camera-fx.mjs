// Camera effects: you vanish with an effect, the others see the effect and then your room, and you come back.
// The test camera has no person in it, so opi-test = fx swaps the cut-out model for a stand-in oval.
// Usage: node tests/camera-fx.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browser = await launch();
const friendBrowser = await launch(); // two people in one browser starve each other's video
const shots = 'E:/imp/scratch/watch-party';
const fxInit = () => localStorage.setItem('opi-test', 'fx');
const fxState = (p) => p.evaluate(() => window.opiFx());
let host;
const pickSign = (v) =>
  host.evaluate((x) => {
    const s = document.getElementById('fx-hand-sign');
    s.value = x;
    s.dispatchEvent(new Event('change'));
  }, v);
const status = (p) => p.$eval('#status', (e) => e.textContent).catch(() => '');
// Average brightness of the picture someone receives on a tile, to tell the effect from the plain camera.
const tilePixels = (p, who) =>
  p.evaluate((name) => {
    const t = [...document.querySelectorAll('.tile')].find((x) => x.querySelector('.label')?.textContent.includes(name));
    // In a call the big picture is what people look at; the tile behind it is hidden and barely redrawn
    const face = [...document.querySelectorAll('#call-stage:not([hidden]) .call-face')].find((x) => x.querySelector('.call-name')?.textContent.includes(name));
    const v = (face ?? t)?.querySelector('video');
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
  host = await person(browser, "host", { init: fxInit });
  await host.goto(siteUrl);
  await host.fill('#name-input', 'Host');
  await host.click('#lobby-btn');
  await host.waitForSelector('#app:not([hidden])');
  await waitFor(() => status(host).then((s) => s.includes('you are the captain')), 30000);
  const friend = await person(friendBrowser, 'friend');
  await join(friend, 'Friend', host.url(), { cam: true, mic: false });
  await waitFor(() => status(host).then((s) => s.includes('2 aboard')), 30000);
  await waitFor(async () => (await tilePixels(friend, 'Host'))?.w > 0, 30000);
  const before = await tilePixels(friend, 'Host');

  await host.click('#fx-menu > summary');
  check('the effects panel opens from the call bar', await host.$eval('#fx-pop', (e) => e.getBoundingClientRect().height > 100));
  const names = await host.$$eval('.fx-btn', (els) => els.map((e) => e.textContent));
  check('Crows is the first effect', names[0] === 'Crows', names.join(', '));
  check('there are 13 effects', names.length === 13, names.join(', '));
  check('Log swap, Teleport and Dust come right after Crows', names.slice(1, 4).join() === 'Log swap,Teleport,Dust', names.join(', '));
  check('Crows is picked by default', await host.$eval('.fx-btn.on', (e) => e.textContent) === 'Crows');
  await waitFor(() => fxState(host).then((s) => s.ready), 20000);
  await sleep(800);
  await host.screenshot({ path: `${shots}/fx-panel.png` });

  await host.keyboard.press('g');
  await sleep(400);
  check('pressing G starts sending the effect', (await fxState(host)).sending === 'effect');
  await friend.screenshot({ path: `${shots}/fx-crows-mid.png` });
  // Any moment of the flock counts: on a busy computer the picture can reach the friend a little late
  let mid = await tilePixels(friend, 'Host');
  await waitFor(async () => (mid = await tilePixels(friend, 'Host')) && mid.dark > (before?.dark ?? 0) + 5, 2500, 40);
  check('the friend sees the crows (dark birds on the picture)', mid && mid.dark > (before?.dark ?? 0) + 5, `${before?.dark} -> ${mid?.dark}`);
  const gone = await waitFor(() => fxState(host).then((s) => s.gone), 5000);
  check('the host is gone after the effect', !!gone);
  await sleep(600);
  await friend.screenshot({ path: `${shots}/fx-gone.png` });
  check('the button now says Come back', (await host.$eval('#fx-go', (e) => e.textContent)) === 'Come back');

  await host.keyboard.press('g');
  const back = await waitFor(() => fxState(host).then((s) => !s.gone && !s.busy && s.sending === 'camera'), 6000);
  check('pressing G again brings the host back to the plain camera', !!back, JSON.stringify(await fxState(host)));

  // Hand signs: switch them on; three signs, three effects, is the default.
  await host.evaluate(() => (document.getElementById('fx-menu').open = true));
  await host.click('#fx-hand-check');
  check('the hand sign switch turns on', await host.$eval('#fx-hand-check', (e) => e.checked));
  check('three signs, three effects, is the default', (await host.$eval('#fx-hand-sign', (e) => e.value)) === 'Combo');
  check('it says which sign plays which effect', (await host.$eval('#fx-hand-how', (e) => e.textContent)).includes('Palms pressed together: Log swap'));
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
  const palms = [makeHand({ wx: 0.86, wy: 0.75, ...up, fingers: [1, 1, 1, 1] }), makeHand({ wx: 0.92, wy: 0.75, ...up, side: -1, fingers: [1, 1, 1, 1] })];
  const merged = [makeHand({ wx: 0.89, wy: 0.75, ...up, fingers: [1, 1, 1, 1] })];
  const forehead = [makeHand({ wx: 0.89, wy: 0.45, ...up })];
  const read = async (h) => (await host.evaluate((x) => window.opiFxHands(x), h)).join();
  check('two hands, two fingers up together, read as the Tiger seal', (await read(tiger)) === 'Seal_Tiger', await read(tiger));
  check('fingers crossed in a plus read as the Cross seal', (await read(cross)) === 'Seal_Cross', await read(cross));
  check('one hand, two fingers together, reads as the one-hand seal', (await read(one)) === 'Seal_One', await read(one));
  check('a peace sign V is not a seal', (await read(peace)) === '', await read(peace));
  check('an open hand is not a seal', (await read(palm)) === '', await read(palm));
  check('two open hands pressed together read as palms together', (await read(palms)) === 'Seal_Palms', await read(palms));
  check('two fingers together high up read as fingers at the forehead', (await read(forehead)) === 'Seal_Forehead', await read(forehead));
  await read([]);
  await sleep(800);
  await read(palms);
  await sleep(50);
  await read(merged);
  await sleep(160);
  check('pressed palms that merge into one hand still read as palms together', (await read(merged)).includes('Seal_Palms'), await read(merged));
  await read([]);
  await sleep(2700);

  // The single seals, one at a time.
  await pickSign('Seal_Tiger');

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

  // Three signs, three effects.
  await pickSign('Combo');
  await sleep(2700);
  const sign = async (fn, ms = 750) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      await fn();
      await sleep(100);
    }
    await read([]);
  };
  const plays = async (fn, effect, label) => {
    await sign(fn);
    const s = await waitFor(() => fxState(host).then((x) => (x.gone ? x : null)), 5000);
    check(label, s?.effect === effect, JSON.stringify(s));
    await sleep(2600);
    await sign(() => host.evaluate(() => window.opiFxSign('Victory')));
    check('and any sign brings you back', !!(await waitFor(() => fxState(host).then((x) => !x.gone && !x.busy && x.sending === 'camera'), 6000)));
    await sleep(2600);
  };
  await plays(() => read(palms), 'logswap', 'palms together plays Log swap');
  await plays(() => read(forehead), 'teleport', 'two fingers at the forehead plays Teleport');
  await plays(() => host.evaluate(() => window.opiFxSign('Victory')), 'dust', 'a peace sign plays Dust');

  // Afterimage trail: switched on, the call gets the effect picture until it is switched off.
  await host.evaluate(() => (document.getElementById('fx-menu').open = true));
  await host.click('#fx-trail-check');
  const trail = await waitFor(() => fxState(host).then((s) => (s.trail && s.sending === 'effect' ? s : null)), 8000);
  check('the afterimage trail switches on and is sent to the call', !!trail, JSON.stringify(await fxState(host)));
  await host.evaluate(() => {
    document.getElementById('fx-menu').open = false;
    document.activeElement?.blur();
  });
  await host.keyboard.press('g');
  await waitFor(() => fxState(host).then((s) => s.gone && !s.busy), 6000);
  await sleep(300);
  await host.keyboard.press('g');
  const kept = await waitFor(() => fxState(host).then((s) => (!s.gone && !s.busy ? s : null)), 6000);
  check('coming back with the trail on keeps the trail', kept?.trail && kept.sending === 'effect', JSON.stringify(kept));
  await host.evaluate(() => (document.getElementById('fx-menu').open = true));
  await host.click('#fx-trail-check');
  const plain = await waitFor(() => fxState(host).then((s) => (!s.trail && s.sending === 'camera' ? s : null)), 6000);
  await host.evaluate(() => {
    document.getElementById('fx-menu').open = false;
    document.activeElement?.blur();
  });
  await host.keyboard.press('2');
  check('key 2 switches Afterimage on', !!(await waitFor(() => fxState(host).then((s) => s.trail && s.sending === 'effect'), 8000)));
  await host.keyboard.press('2');
  check('the trail starts as Afterimage', (await fxState(host)).trailStyle === 'ghost');
  await host.evaluate(() => { const s = document.getElementById('fx-trail-style'); s.value = 'neon'; s.dispatchEvent(new Event('change')); });
  check('the style list switches it to Neon echo', (await fxState(host)).trailStyle === 'neon');
  await host.evaluate(() => { const s = document.getElementById('fx-trail-style'); s.value = 'ghost'; s.dispatchEvent(new Event('change')); document.activeElement?.blur(); });
  check('and key 2 again switches it off', !!(await waitFor(() => fxState(host).then((s) => !s.trail && s.sending === 'camera'), 8000)));
  check('switching the trail off goes back to the plain camera', !!plain, JSON.stringify(await fxState(host)));
  await host.evaluate(() => (document.getElementById('fx-menu').open = false));

  // Hand figure: key 3 switches it; fingers up pick the shape, the other hand sizes and spins it.
  await host.evaluate(() => document.activeElement?.blur());
  await host.keyboard.press('3');
  check('key 3 switches the hand figure on', !!(await waitFor(() => fxState(host).then((s) => s.figure && s.sending === 'effect'), 8000)), JSON.stringify((await fxState(host)).figure));
  const lead = (fingers, wx = 0.5) => makeHand({ wx, wy: 0.85, ...up, fingers });
  const fig = () => fxState(host).then((s) => s.figure);
  const feedFor = async (fn, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      await host.evaluate((x) => window.opiFxHands(x), fn());
      await sleep(40);
    }
  };
  await feedFor(() => [lead([1, 1, 1, 1])], 500);
  check('four fingers up make a cube', (await fig()).shape === 4, JSON.stringify(await fig()));
  await feedFor(() => [lead([1, 0, 0, 0])], 500);
  check('one finger makes a line', (await fig()).shape === 1, JSON.stringify(await fig()));
  await feedFor(() => [lead([0, 0, 0, 0])], 500);
  check('a fist makes a cylinder', (await fig()).shape === 0);
  const f0 = await fig();
  check('it floats above the hand', f0.seen && f0.y < 0.85 && Math.abs(f0.x - 0.5 / A) < 0.15, JSON.stringify(f0));
  const s0 = f0.scale;
  await feedFor(() => [lead([1, 1, 1, 1]), makeHand({ wx: 1.3, wy: 0.8, ...up, side: -1, fingers: [1, 1, 1, 1] })], 900);
  const s1 = (await fig()).scale;
  check('an open second hand grows it', s1 > s0 * 1.3, `${s0.toFixed(2)} -> ${s1.toFixed(2)}`);
  await feedFor(() => [lead([1, 1, 1, 1]), makeHand({ wx: 1.3, wy: 0.8, ...up, side: -1, fingers: [0, 0, 0, 0] })], 900);
  const s2 = (await fig()).scale;
  check('a closed second hand shrinks it', s2 < s1 * 0.8, `${s1.toFixed(2)} -> ${s2.toFixed(2)}`);
  let fx = 1.0;
  await feedFor(() => [lead([1, 1, 1, 1]), makeHand({ wx: (fx += 0.12), wy: 0.8, ...up, side: -1 })], 300);
  check('a fast flick of the other hand spins it', Math.abs((await fig()).spin) > 2, JSON.stringify(await fig()));
  await host.keyboard.press('3');
  check('key 3 again switches it off and sends the plain camera', !!(await waitFor(() => fxState(host).then((s) => !s.figure && s.sending === 'camera'), 8000)));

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
  await Promise.all([browser.close(), friendBrowser.close()]);
  console.log(`${state.passed}/${state.passed + state.failed} passed`);
  process.exit(state.failed ? 1 : 0);
}
