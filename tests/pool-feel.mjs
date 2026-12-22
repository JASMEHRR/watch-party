// Eight Ball's controls: a click holds the aim, the power bar shoots, spin on the white, the aim lines, the shot clock,
// the computer's level, and touch on a phone.
// Usage: node tests/pool-feel.mjs [siteUrl]
import { launch, waitFor, makeChecker } from './helpers.mjs';

const siteUrl = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const { check, state } = makeChecker();
const browser = await launch();
const shots = 'E:/imp/scratch/watch-party/shots';
const st = (p) => p.evaluate(() => window.opiPool.state());
const aim = (p) => p.evaluate(() => window.opiPool.aim());
const at = (p, x, y) => p.evaluate(([a, b]) => window.opiPool.toScreen(a, b), [x, y]);
const settle = (p) => waitFor(async () => (await st(p)).phase !== 'rolling', 25000, 100);
const errors = [];

async function mouse() {
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 760 } })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(siteUrl + 'pool.html');
  await p.click('[data-level="hard"]');
  check('the computer has three levels and remembers the pick', (await p.getAttribute('[data-level="hard"]', 'aria-pressed')) === 'true' && (await p.evaluate(() => localStorage.getItem('pool-level'))) === 'hard');
  await p.click('#vs-friend');
  check('the power bar and the spin ball are there', (await p.isVisible('#power')) && (await p.isVisible('#spin-btn')));
  const rack = await at(p, 750, 250);
  await p.mouse.move(rack.x, rack.y - 6);
  await p.waitForTimeout(80);
  check('the cue points where the mouse is', Math.abs((await aim(p)).angle) < 0.05, JSON.stringify(await aim(p)));
  const lines = await p.evaluate(() => window.opiPool.lines());
  check('lines show where both balls go', lines.ball !== null && lines.object > 1 && lines.white.length > 1, JSON.stringify(lines));
  await p.mouse.down();
  await p.mouse.up();
  const held = (await aim(p)).angle;
  await p.mouse.move(rack.x - 300, rack.y + 200, { steps: 4 });
  check('a plain click holds the aim still and does not shoot', (await aim(p)).angle === held && (await aim(p)).locked && (await st(p)).phase === 'aim');
  await p.mouse.wheel(0, 100);
  await p.waitForTimeout(60);
  check('the wheel turns the cue by a hair', Math.abs((await aim(p)).angle - held - 0.0025) < 1e-6);

  await p.click('#spin-btn');
  const b = await p.locator('#spin-ball').boundingBox();
  await p.mouse.click(b.x + b.width / 2, b.y + b.height * 0.85);
  check('spin can be set on the white', (await aim(p)).spin.y < -0.8 && (await p.textContent('#spin-say')) === 'Draw', JSON.stringify((await aim(p)).spin));
  await p.screenshot({ path: `${shots}/pool-spin.png` });

  const bar = await p.locator('#power').boundingBox();
  await p.mouse.move(bar.x + 15, bar.y + 20);
  await p.mouse.down();
  await p.mouse.move(bar.x + 15, bar.y + 20 + bar.height * 0.5, { steps: 5 });
  await p.waitForTimeout(60);
  check('pulling the bar sets the power', (await aim(p)).power > 0.5, String((await aim(p)).power));
  await p.screenshot({ path: `${shots}/pool-power.png` });
  await p.mouse.move(bar.x + 15, bar.y + 10, { steps: 5 });
  await p.mouse.up();
  check('sliding it back up takes no shot', (await st(p)).phase === 'aim');
  await p.mouse.move(bar.x + 15, bar.y + 20);
  await p.mouse.down();
  await p.mouse.move(bar.x + 15, bar.y + 20 + bar.height, { steps: 5 });
  await p.mouse.up();
  check('letting the bar go shoots', (await st(p)).phase === 'rolling');
  await p.waitForTimeout(450);
  await p.screenshot({ path: `${shots}/pool-rolling.png` });
  await settle(p);
  check('spin goes back to the middle after a shot', (await p.evaluate(() => window.opiPool.aim()?.spin.y ?? 0)) === 0);
  const s = await st(p);
  if (s.phase === 'aim') {
    await p.evaluate(() => window.opiPool.clock(4000));
    await p.waitForTimeout(400);
    check('the clock runs around whose turn it is', await p.$eval(`#seat-${s.turn}`, (e) => e.classList.contains('hurry') && Number(e.style.getPropertyValue('--left')) < 0.2));
    await p.evaluate(() => window.opiPool.clock(0));
    check('out of time passes the turn with the white in hand', !!(await waitFor(async () => (await st(p)).turn !== s.turn && (await st(p)).ballInHand, 3000, 100)), (await st(p)).message);
    await p.screenshot({ path: `${shots}/pool-inhand.png` });
  }
}

async function phone() {
  const p = await (await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(siteUrl + 'pool.html');
  await p.screenshot({ path: `${shots}/pool-phone-start.png` });
  await p.tap('#vs-friend');
  await p.waitForTimeout(100);
  const touch = (sel, type, x, y) => p.$eval(sel, (el, [t, cx, cy]) => el.dispatchEvent(new PointerEvent(t, { pointerId: 1, pointerType: 'touch', isPrimary: true, bubbles: true, clientX: cx, clientY: cy, buttons: t === 'pointerup' ? 0 : 1 })), [type, x, y]);
  await p.evaluate(() => {
    Element.prototype.setPointerCapture = () => undefined; // made-up touches have no real pointer to hold
  });
  const before = (await aim(p)).angle;
  const cue = await p.evaluate(() => window.opiPool.toScreen(window.opiPool.state().cue.x, window.opiPool.state().cue.y));
  await touch('#stage', 'pointerdown', cue.x, cue.y + 200);
  await touch('#stage', 'pointermove', cue.x + 40, cue.y + 200);
  await touch('#stage', 'pointerup', cue.x + 40, cue.y + 200);
  const turned = (await aim(p)).angle - before;
  check('on a phone a drag turns the cue and does not shoot', Math.abs(Math.abs(turned) - Math.atan2(40, 200)) < 0.02 && (await st(p)).phase === 'aim', String(turned));
  await p.screenshot({ path: `${shots}/pool-phone.png` });
  const bar = await p.locator('#power').boundingBox();
  await touch('#power', 'pointerdown', bar.x + 10, bar.y + 20);
  await touch('#power', 'pointermove', bar.x + 10, bar.y + 20 + bar.height);
  await touch('#power', 'pointerup', bar.x + 10, bar.y + 20 + bar.height);
  check('and the bar shoots', (await st(p)).phase === 'rolling');
  const fit = await p.evaluate(() => [...document.querySelectorAll('.hud .seat, .hud .icon, #power, #spin-btn')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }));
  check('everything fits the phone', fit);
}

try {
  await Promise.all([mouse(), phone()]);
  check('no page errors', !errors.length, errors.join(' | '));
} catch (e) {
  check('no crash', false, e.message);
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
