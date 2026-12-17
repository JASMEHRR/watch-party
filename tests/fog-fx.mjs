// Fog mirror in a room: switching it on fogs your camera for everyone (the friend's tile turns pale), your own tile
// shows the mirrored picture as sent, the wipe button clears it, breath on the mic fogs it again, and switching it
// off sends the plain camera. The test camera has no person, so opi-test = fx stands in for the cut-out model.
// Usage: node tests/fog-fx.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browser = await launch();
const shots = 'E:/imp/scratch/watch-party';
const fxState = (p) => p.evaluate(() => window.opiFx());
const status = (p) => p.$eval('#status', (e) => e.textContent).catch(() => '');
// A soft breath, after a quiet second, as the host's mic: the fog's own mic is opened with the raw settings.
function breathMic() {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => {
    if (!c || !c.audio || c.video || c.audio.noiseSuppression !== false) return real(c);
    const ac = new AudioContext();
    const n = ac.sampleRate * 8;
    const buf = ac.createBuffer(1, n, ac.sampleRate);
    const d = buf.getChannelData(0);
    let p0 = 0, p1 = 0, p2 = 0;
    for (let i = 0; i < n; i++) {
      const t = i / ac.sampleRate;
      const w = Math.random() * 2 - 1;
      p0 = 0.99765 * p0 + w * 0.099;
      p1 = 0.963 * p1 + w * 0.2965;
      p2 = 0.57 * p2 + w * 1.0527;
      d[i] = w * 0.002 + (t > 1.5 ? (p0 + p1 + p2 + w * 0.1848) * 0.08 : 0);
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    const gain = ac.createGain();
    gain.gain.value = 0;
    window.opiBreath = (on) => (gain.gain.value = on ? 1 : 0.02);
    src.loop = true;
    const out = ac.createMediaStreamDestination();
    src.connect(gain).connect(out);
    src.start();
    return out.stream;
  };
}
// How pale the picture someone receives on a tile is: fog makes it light and low in contrast.
const tileLook = (p, who) =>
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
    let sum = 0;
    let sq = 0;
    const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      const l = (d[i] + d[i + 1] + d[i + 2]) / 3;
      sum += l;
      sq += l * l;
    }
    const mean = sum / n;
    return { mean, spread: Math.sqrt(sq / n - mean * mean) };
  }, who);

try {
  const host = await person(browser, 'host', { init: () => localStorage.setItem('opi-test', 'fx') });
  await host.addInitScript(breathMic);
  await host.goto(siteUrl);
  await host.fill('#name-input', 'Host');
  await host.click('#lobby-btn');
  await host.waitForSelector('#app:not([hidden])');
  await waitFor(() => status(host).then((s) => s.includes('you are the captain')), 30000);
  const friend = await person(browser, 'friend');
  await join(friend, 'Friend', host.url(), { cam: true, mic: false });
  await waitFor(() => status(host).then((s) => s.includes('2 aboard')), 30000);
  await waitFor(async () => (await tileLook(friend, 'Host'))?.mean > 0, 30000);
  const plain = await tileLook(friend, 'Host');

  await host.click('#fx-menu > summary');
  const groups = await host.$$eval('#fx-pop .fx-sec', (els) => els.length);
  check('the effects panel is in three groups', groups === 3, String(groups));
  check('Fog mirror is under On your camera', await host.$eval('#fx-fog-check', (e) => e.closest('.fx-sec')?.querySelector('h3')?.textContent === 'On your camera'));
  await host.click('label:has(#fx-fog-check)');
  check('switching it on starts the fog', !!(await waitFor(() => fxState(host).then((s) => !!s.fog && s.sending === 'effect'), 30000)));
  check('the mic is listening for breath', !!(await waitFor(() => fxState(host).then((s) => !!s.fog?.mic), 10000)));
  const fogged = await waitFor(async () => {
    const l = await tileLook(friend, 'Host');
    return l && l.mean > plain.mean + 15 && l.spread < plain.spread ? l : null;
  }, 20000);
  check('the friend sees the host fogged up (paler, softer)', !!fogged, `${JSON.stringify(plain)} to ${JSON.stringify(fogged ?? (await tileLook(friend, 'Host')))}`);
  check('your own tile shows the picture as sent (no second mirror)', await host.evaluate(() => document.body.classList.contains('self-mirrored')));
  await sleep(600);
  await host.screenshot({ path: `${shots}/fog-fx-panel.png` });
  await friend.screenshot({ path: `${shots}/fog-fx-friend.png` });

  await host.click('#fx-fog-clear');
  const cleared = await fxState(host).then((s) => s.fog.average);
  check('Wipe clean clears the glass', cleared < 0.02, cleared.toFixed(3));
  await sleep(1300);
  await host.evaluate(() => window.opiBreath?.(true));
  const again = await waitFor(async () => {
    const s = await fxState(host);
    return s.fog.average > 0.15 ? s.fog : null;
  }, 12000);
  check('breathing on the mic fogs it again', !!again, JSON.stringify(again ?? (await fxState(host)).fog));
  await host.evaluate(() => window.opiBreath?.(false));

  await host.click('label:has(#fx-fog-check)');
  check('switching it off sends the plain camera', !!(await waitFor(() => fxState(host).then((s) => !s.fog && s.sending === 'camera'), 15000)));
  check('your own tile is mirrored again', !(await host.evaluate(() => document.body.classList.contains('self-mirrored'))));
} catch (e) {
  check('no crash', false, e.message);
} finally {
  await browser.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
