// Fog Mirror: starts the camera, a steady tone (the fake mic beeps) does not fog it, breath does, the mouse and a
// pinch write through the fog, the fog clears over time, wipe and photo work, and it fits a phone.
import { launch, waitFor, makeChecker } from './helpers.mjs';

// Test sounds for the mic, made inside the page and handed over as the mic. Each starts with 1.5 s of a quiet room
// (as real breath starts after quiet), then: a hiss (breath), a low rumble (blowing straight into the mic), a hummed
// note, talking, a beep, or a soft breath over a loud fan hum that runs the whole time. Chrome's own fake-mic file
// player chops long sounds.
function fakeMic(kind) {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => {
    if (!c || !c.audio || c.video) return real(c);
    const ac = new AudioContext();
    const n = ac.sampleRate * 6;
    const buf = ac.createBuffer(1, n, ac.sampleRate);
    const d = buf.getChannelData(0);
    let p0 = 0, p1 = 0, p2 = 0, r = 0, slow = 0, phase = 0, fan = 0;
    for (let i = 0; i < n; i++) {
      const t = i / ac.sampleRate;
      const w = Math.random() * 2 - 1;
      const room = w * 0.002; // the quiet room
      // A fan: a 120 Hz motor hum with harmonics, louder than the breath that comes over it.
      fan += (2 * Math.PI * 120) / ac.sampleRate;
      const fanHum = kind === 'fan-breath' ? [0.06, 0.04, 0.03, 0.02].reduce((a, k, h) => a + k * Math.sin(fan * (h + 1)), 0) : 0;
      if (t < 1.5 || kind === 'quiet') {
        d[i] = room + fanHum;
        continue;
      }
      if (kind === 'hiss' || kind === 'fan-breath') {
        p0 = 0.99765 * p0 + w * 0.099;
        p1 = 0.963 * p1 + w * 0.2965;
        p2 = 0.57 * p2 + w * 1.0527;
        d[i] = (p0 + p1 + p2 + w * 0.1848) * (kind === 'hiss' ? 0.12 : 0.03) + fanHum + room;
      } else if (kind === 'talk') {
        // Talking: a voice whose pitch wanders between 110 and 180 Hz, in syllables.
        const pitch = 145 + 35 * Math.sin(2 * Math.PI * 0.7 * t) + 10 * Math.sin(2 * Math.PI * 3.1 * t);
        phase += (2 * Math.PI * pitch) / ac.sampleRate;
        const syllable = 0.5 + 0.5 * Math.sin(2 * Math.PI * 4 * t);
        d[i] = syllable * [0.22, 0.2, 0.15, 0.1, 0.08, 0.05, 0.03].reduce((a, k, h) => a + k * Math.sin(phase * (h + 1)), 0) + room;
      } else if (kind === 'rumble') {
        r = r * 0.985 + w * 0.1;
        slow = slow * 0.9995 + r * 0.0005;
        d[i] = (r - slow) * 2.2;
      } else if (kind === 'hum') {
        // A sung note: 160 Hz with a gentle 5 Hz vibrato, the phase added up sample by sample.
        phase += (2 * Math.PI * (160 + 4 * Math.sin(2 * Math.PI * 5 * t))) / ac.sampleRate;
        d[i] = [0.25, 0.18, 0.12, 0.08, 0.05].reduce((a, k, h) => a + k * Math.sin(phase * (h + 1)), 0);
      } else d[i] = (Math.sin(2 * Math.PI * 1000 * t) > 0 ? 0.4 : -0.4) * (t % 1 < 0.15 ? 1 : 0) + room;
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const out = ac.createMediaStreamDestination();
    src.connect(out);
    src.start();
    return out.stream;
  };
}
async function micFogs(kind) {
  const p = await (await browser.newContext()).newPage();
  try {
    await p.addInitScript(fakeMic, kind);
    await p.goto(siteUrl + 'fog.html');
    await p.click('#start');
    await waitFor(() => p.evaluate(() => window.opiFog.started()), 10000);
    await p.waitForTimeout(600);
    await p.waitForTimeout(1300);
    await p.click('#wipe');
    await p.waitForTimeout(2600);
    return { fog: await p.evaluate(() => window.opiFog.average()), mic: await p.evaluate(() => window.opiFog.mic()) };
  } finally {
    await p.context().close();
  }
}

const siteUrl = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const { check, state } = makeChecker();
const browser = await launch();
const shots = 'E:/imp/scratch/watch-party/shots';
const fog = (p, js, arg) => p.evaluate(js, arg);

// A made-up hand: wrist, thumb tip and first finger tip placed around (cx, cy) in camera units.
const hand = (cx, cy, pinch) => {
  const h = Array.from({ length: 21 }, () => ({ x: cx, y: cy + 0.15 }));
  h[0] = { x: cx, y: cy + 0.2 };
  h[5] = { x: cx, y: cy + 0.05 };
  h[4] = { x: cx - (pinch ? 0.005 : 0.06), y: cy };
  h[8] = { x: cx + (pinch ? 0.005 : 0.06), y: cy };
  return h;
};

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, acceptDownloads: true });
  const p = await ctx.newPage();
  // A quiet room on the mic. (Chrome's own fake mic is an aliased square wave that sounds like noise, not a tone.)
  await p.addInitScript(fakeMic, 'quiet');
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(siteUrl + 'fog.html');
  check('the start card shows', await p.isVisible('#card'));
  await p.screenshot({ path: `${shots}/fog-start.png` });
  await p.click('#start');
  check('the camera starts', !!(await waitFor(() => fog(p, () => window.opiFog.started()), 10000)));
  check('the controls show', await p.isVisible('#bar'));
  check('it starts with a light fog to write in', (await fog(p, () => window.opiFog.average())) > 0.1);

  await p.click('#wipe');
  check('wipe clears the mirror', (await fog(p, () => window.opiFog.average())) < 0.01);
  await p.waitForTimeout(1500);
  check('a quiet room does not fog it', (await fog(p, () => window.opiFog.average())) < 0.01);

  await fog(p, () => window.opiFog.breathe(0.9));
  await p.waitForTimeout(350);
  await fog(p, () => window.opiFog.breathe(0));
  const mid = await fog(p, () => window.opiFog.fogAt(innerWidth / 2, innerHeight * 0.62));
  check('a short breath fogs the mirror around the mouth', mid > 0.3, mid.toFixed(2));
  const corner = await fog(p, () => window.opiFog.fogAt(20, 20));
  check('a short breath stays local', corner < mid / 2, corner.toFixed(2));
  await fog(p, () => window.opiFog.breathe(0.9));
  await p.waitForTimeout(2500);
  await fog(p, () => window.opiFog.breathe(0));
  const wide = await fog(p, () => window.opiFog.fogAt(20, 20));
  check('a long breath fogs the whole mirror, corners too', wide > 0.5, wide.toFixed(2));

  // Write with the mouse across the fogged middle, once the breath has died down.
  await p.waitForTimeout(800);
  const y = 760 * 0.62;
  await p.mouse.move(520, y);
  await p.mouse.down();
  await p.mouse.move(760, y, { steps: 12 });
  await p.mouse.up();
  const line = await fog(p, () => window.opiFog.fogAt(640, innerHeight * 0.62));
  const beside = await fog(p, () => window.opiFog.fogAt(640, innerHeight * 0.62 - 60));
  check('the mouse writes a clear line through the fog', line < 0.15 && beside > 0.3, `${line.toFixed(2)} vs ${beside.toFixed(2)}`);

  // A pinch writes too; an open hand only shows the pen.
  await fog(p, () => window.opiFog.breathe(0.9));
  await p.waitForTimeout(1200);
  await fog(p, () => window.opiFog.breathe(0));
  await fog(p, (h) => window.opiFog.hands([h]), hand(0.5, 0.6, false));
  const pen = await fog(p, () => window.opiFog.pen());
  check('an open hand shows the pen without writing', !!pen && !pen.down);
  const before = await fog(p, (q) => window.opiFog.fogAt(q.x, q.y), pen);
  for (let i = 0; i < 12; i++) await fog(p, (h) => window.opiFog.hands([h]), hand(0.5, 0.6, true));
  const after = await fog(p, (q) => window.opiFog.fogAt(q.x, q.y), pen);
  check('a pinch writes in the fog', after < before * 0.3, `${before.toFixed(2)} to ${after.toFixed(2)}`);
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${shots}/fog-written.png` });

  // It dries by itself.
  const a0 = await fog(p, () => window.opiFog.average());
  await p.waitForTimeout(3000);
  const a1 = await fog(p, () => window.opiFog.average());
  check('the fog clears slowly over time', a1 < a0 && a1 > a0 * 0.4, `${a0.toFixed(3)} to ${a1.toFixed(3)}`);

  const dl = p.waitForEvent('download', { timeout: 8000 });
  await p.click('#photo');
  const file = await dl;
  check('the photo button saves a picture', /^fog-mirror-.*\.png$/.test(file.suggestedFilename()), file.suggestedFilename());

  const size = await p.$eval('#brush', (e) => e.value);
  await p.$eval('#brush', (e) => {
    e.value = '40';
    e.dispatchEvent(new Event('input'));
  });
  check('the brush slider changes the brush', size !== (await p.$eval('#brush', (e) => e.value)));

  // Space holds a breath (for no mic).
  await p.click('#wipe');
  await p.keyboard.down('Space');
  await p.waitForTimeout(1200);
  await p.keyboard.up('Space');
  check('holding Space breathes on the mirror', (await fog(p, () => window.opiFog.average())) > 0.02);

  // The real mic path, with sound files in place of a mic.
  for (const [kind, fogs, name] of [
    ['hiss', true, 'blowing on the mic (a hiss) fogs the mirror'],
    ['rumble', true, 'blowing straight into the mic (a rumble) fogs it too'],
    ['hum', false, 'humming does not fog it'],
    ['talk', false, 'talking does not fog it'],
    ['fan-breath', true, 'a soft breath over a loud fan hum still fogs it'],
    ['beep', false, 'a beep does not fog it'],
  ]) {
    const r = await micFogs(kind);
    check(name, fogs ? r.fog > 0.01 : r.fog < 0.002, `fog ${r.fog.toFixed(3)}, peak ${r.mic?.peaky.toFixed(1)}, broad ${r.mic?.broad.toFixed(2)}, level ${r.mic?.level.toFixed(1)}`);
  }

  // Phone
  const q = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await q.goto(siteUrl + 'fog.html');
  await q.click('#start');
  await waitFor(() => q.evaluate(() => window.opiFog.started()), 10000);
  await q.waitForTimeout(800);
  const fits = await q.$eval('#bar', (e) => {
    const r = e.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  });
  check('the controls fit a phone', fits);
  await q.screenshot({ path: `${shots}/fog-phone.png` });
  check('no page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('no crash', false, e.message);
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
