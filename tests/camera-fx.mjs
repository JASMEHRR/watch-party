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

  // Hand sign: switch it on, then hold the peace sign for half a second.
  await host.evaluate(() => (document.getElementById('fx-menu').open = true));
  await host.click('#fx-hand-check');
  check('the hand sign switch turns on', await host.$eval('#fx-hand-check', (e) => e.checked));
  check('peace sign is the default sign', (await host.$eval('#fx-hand-sign', (e) => e.value)) === 'Victory');
  check('the reader starts', !!(await waitFor(() => fxState(host).then((s) => s.hand), 8000)));
  await host.evaluate(() => (document.getElementById('fx-menu').open = false));
  const hold = async (sign, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      await host.evaluate((x) => window.opiFxSign(x), sign);
      await sleep(100);
    }
  };
  await hold('Open_Palm', 900);
  await sleep(300);
  check('a different sign does nothing', !(await fxState(host)).gone && (await fxState(host)).sending === 'camera');
  await hold('Victory', 250);
  await hold('', 200);
  await sleep(300);
  check('a quick flash of the sign does nothing', (await fxState(host)).sending === 'camera');
  await hold('Victory', 750);
  check('holding the peace sign vanishes', !!(await waitFor(() => fxState(host).then((s) => s.gone), 5000)));
  await hold('', 300);
  await sleep(2600);
  await hold('Victory', 750);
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
