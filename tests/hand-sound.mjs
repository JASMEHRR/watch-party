// A raised hand chimes for everyone, lowering it does not, and the switch in Settings turns it off for you.
// Also photographs the visualizer on a phone. Usage: node tests/hand-sound.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const { check, state } = makeChecker();
const count = () => {
  window.notes = [];
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (...a) { window.notes.push(Math.round(this.frequency.value)); return start.apply(this, a); };
};
const browser = await launch();
try {
  const cap = await person(browser, 'cap', { init: count });
  await join(cap, 'Cap', siteUrl, { cam: false, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('captain')));
  const sam = await person(browser, 'sam', { init: count, viewport: { width: 390, height: 844 } });
  await join(sam, 'Sam', cap.url(), { cam: true, mic: false });
  await waitFor(() => cap.$$eval('.tile', (t) => t.length === 2), 30000);
  const heard = (p) => p.evaluate(() => window.notes.filter((n) => [523, 659, 784].includes(n)).length);
  const hand = (p) => p.evaluate(() => document.getElementById('hand-btn').click());
  check('no sound before a hand goes up', (await heard(cap)) === 0);
  await hand(sam);
  check('the captain hears three notes when Sam raises a hand', !!(await waitFor(async () => (await heard(cap)) === 3, 25000)), String(await heard(cap)));
  check('Sam hears it too', (await heard(sam)) === 3);
  check('the sound engine is running', await cap.evaluate(() => window.opiVoices().ctx === 'running'));
  await hand(sam);
  await sleep(1500);
  check('lowering the hand is silent', (await heard(cap)) === 3 && (await heard(sam)) === 3);
  await cap.evaluate(() => { const c = document.getElementById('hand-sound-check'); c.checked = false; c.dispatchEvent(new Event('change')); });
  await hand(sam);
  await waitFor(async () => (await heard(sam)) === 6, 5000);
  await sleep(1500);
  check('switched off, the captain hears nothing', (await heard(cap)) === 3 && (await heard(sam)) === 6);

  await cap.evaluate(() => document.getElementById('viz-btn').click());
  await waitFor(() => sam.$eval('#viz', (e) => !e.hidden), 8000);
  await cap.setInputFiles('#file-input', 'E:/imp/scratch/watch-party/Test Crew - Set The Sails.mp3');
  await waitFor(() => sam.frames().find((f) => f.url().includes('/earthrise/'))?.evaluate(() => document.getElementById('wheelLabel').textContent === 'Set The Sails').catch(() => false), 20000);
  await sam.evaluate(() => document.querySelectorAll('.toast').forEach((x) => x.remove()));
  await sleep(600);
  // A passing notification is not what this is about
  const top = await sam.evaluate(() => { document.querySelectorAll('.toast').forEach((x) => x.remove()); const b = document.getElementById('viz-close').getBoundingClientRect(); return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.id; });
  check('on a phone the Hide button is not covered', top === 'viz-close', String(top));
  await sam.screenshot({ path: 'E:/imp/scratch/watch-party/shots/viz-phone.png' });
} catch (err) {
  check('no crash', false, String(err?.message ?? err).slice(0, 300));
} finally {
  await browser.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
