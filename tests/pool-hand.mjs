// Eight Ball played with a hand on the camera (made-up hands, no real camera): point to aim, pinch, pull, open to shoot.
// node tests/pool-hand.mjs [site]
import { launch, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch();
// A hand whose thumb tip (4) and first finger tip (8) sit at (x, y), apart or pinched; wrist (0) and knuckle (9) set its size.
function hand(x, y, open) {
  const pts = Array.from({ length: 21 }, () => ({ x, y: y + 0.1 }));
  pts[0] = { x, y: y + 0.2 };
  pts[9] = { x, y: y + 0.05 };
  pts[4] = { x: x - (open ? 0.05 : 0.005), y };
  pts[8] = { x: x + (open ? 0.05 : 0.005), y };
  return pts;
}
try {
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  p.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await p.goto(siteUrl + 'pool.html');
  await p.click('#vs-computer');
  await waitFor(() => p.evaluate(() => window.opiPool.state()?.phase === 'aim'), 10000);
  check('the camera button is on the table bar', await p.isVisible('#camera'));
  // Where the cue ball is on screen, as a camera point (mirrored, inside the reach).
  const cue = await p.evaluate(() => { const s = window.opiPool.state(); return window.opiPool.toScreen(s.cue.x, s.cue.y); });
  const toCam = (sx, sy) => ({ x: 1 - (0.15 + (sx / 1280) * 0.7), y: 0.15 + (sy / 800) * 0.7 });
  const start = toCam(cue.x + 240, cue.y);
  let t = 1000;
  const feed = async (x, y, open, n = 1) => { for (let i = 0; i < n; i++) { await p.evaluate(([h, tt]) => window.opiPool.hands([h], tt), [hand(x, y, open), (t += 40)]); await sleep(40); } };
  await feed(start.x, start.y, true, 6);
  check('a hand over the table shows the marker', !!(await waitFor(() => p.$eval('#hand-dot', (e) => !e.hidden), 1500, 30)));
  const pointed = (await p.evaluate(() => window.opiPool.aim())).angle;
  for (const dip of [0.015, 0.03]) await feed(start.x, start.y + dip, true); // closing the fingers pulls the hand down a little
  await feed(start.x, start.y + 0.04, false, 4); // pinch
  const taken = (await p.evaluate(() => window.opiPool.aim())).angle;
  check('closing the fingers does not turn the cue', Math.abs(taken - pointed) < 0.01, (taken - pointed).toFixed(4));
  check('pinching takes the cue', !!(await waitFor(() => p.$eval('#hand-dot', (e) => e.classList.contains('pinched')), 1500, 30)) && (await p.evaluate(() => window.opiPool.aim()?.drag)) === 'pull');
  // Pull back (away from the cue ball, to the left on screen = right on the mirrored camera picture).
  for (let i = 1; i <= 12; i++) {
    const s = toCam(cue.x + 240 - i * 15, cue.y);
    await feed(s.x, s.y, false);
  }
  const end = toCam(cue.x + 60, cue.y);
  await feed(end.x, end.y, true); // open: shoot
  const rolled = await waitFor(() => p.evaluate(() => window.opiPool.state()?.phase !== 'aim'), 3000);
  check('opening the fingers shoots, and the balls roll', !!rolled);
  // A hand that leaves the camera mid-pull takes no shot.
  await waitFor(() => p.evaluate(() => { const s = window.opiPool.state(); return s.phase === 'aim' && s.turn === 0; }), 30000);
  const before = await p.evaluate(() => window.opiPool.state().phase);
  await feed(start.x, start.y, false, 4);
  await p.evaluate((tt) => window.opiPool.hands([], tt), (t += 40));
  await sleep(300);
  check('a hand that leaves mid-pull takes no shot', (await p.evaluate(() => window.opiPool.state().phase)) === before);
} catch (err) {
  check('no crash', false, String(err?.message ?? err).slice(0, 300));
} finally {
  await browser.close();
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
