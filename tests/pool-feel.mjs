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
  // The tables: six looks, kept for next time, and the balls stay where they are
  await p.click('#table-btn');
  check('there are six tables to pick from', (await p.locator('#tables button').count()) === 6 && (await p.getAttribute('[data-table="lagoon"]', 'aria-pressed')) === 'true');
  await p.click('[data-table="midnight"]');
  check('picking one changes the table at once and is remembered', (await p.getAttribute('[data-table="midnight"]', 'aria-pressed')) === 'true' && (await p.evaluate(() => localStorage.getItem('pool-table'))) === 'midnight');
  await p.mouse.click(300, 700);
  check('a click elsewhere closes the list', !(await p.isVisible('#tables')));
  await p.click('#vs-friend');
  check('the power bar and the spin ball are there', (await p.isVisible('#power')) && (await p.isVisible('#spin-btn')));
  const rack = await at(p, 750, 250);
  const first = (await waitFor(() => aim(p), 3000, 30)).angle; // the cue shows with the next drawn picture
  await p.mouse.move(rack.x, rack.y + 150);
  await p.mouse.move(rack.x - 700, rack.y - 100, { steps: 5 });
  await p.waitForTimeout(60);
  check('moving the mouse around does not move the cue', (await aim(p)).angle === first);
  await p.mouse.click(rack.x, rack.y - 6);
  await p.waitForTimeout(80);
  const white = await at(p, (await st(p)).cue.x, (await st(p)).cue.y);
  const want = Math.atan2(rack.y - 6 - white.y, rack.x - white.x);
  check('a click points the cue there and does not shoot', Math.abs((await aim(p)).angle - want) < 0.002 && (await st(p)).phase === 'aim', JSON.stringify(await aim(p)));
  const lines = await p.evaluate(() => window.opiPool.lines());
  check('lines show where both balls go', lines.ball !== null && lines.object > 1 && lines.white.length > 1, JSON.stringify(lines));
  // A click on a spot the stick lies over aims there as well
  const kept = (await aim(p)).angle;
  const under = await p.evaluate((a) => { const c = window.opiPool.state().cue; return window.opiPool.toScreen(c.x - Math.cos(a) * 150, c.y - Math.sin(a) * 150); }, kept);
  await p.mouse.click(under.x, under.y);
  const flipped = (await aim(p)).angle - kept;
  check('a click under the stick turns the cue there', Math.abs(Math.abs(Math.atan2(Math.sin(flipped), Math.cos(flipped))) - Math.PI) < 0.01, String(flipped));
  await p.mouse.click(rack.x, rack.y - 6);
  // Taking the cue itself, off its middle and with a shaky hand: the aim must not move at all.
  const held = (await aim(p)).angle;
  await p.mouse.move(white.x - 90, white.y + 9);
  check('over the cue the pointer turns into a hand', (await p.$eval('#stage', (c) => c.style.cursor)) === 'grab');
  await p.mouse.down();
  const seen = [];
  for (const [dx, dy] of [[-12, 5], [-40, -14], [-70, 22], [-95, -25], [-60, 30], [-30, -20]]) {
    await p.mouse.move(white.x - 90 + dx, white.y + 9 + dy, { steps: 3 });
    seen.push(await aim(p));
  }
  check('pulling the cue back changes only the power', seen.every((a) => a.angle === held && a.drag === 'pull') && seen[3].power > seen[0].power, JSON.stringify(seen.map((a) => [a.angle, +a.power.toFixed(2)])));
  await p.mouse.move(white.x - 86, white.y + 9, { steps: 3 });
  await p.mouse.up();
  check('pushing it back in takes no shot and keeps the aim', (await st(p)).phase === 'aim' && (await aim(p)).angle === held);
  // A drag on the table turns the cue, gently even right beside the white.
  await p.mouse.move(white.x + 20, white.y + 60);
  await p.mouse.down();
  await p.mouse.move(white.x + 60, white.y + 60, { steps: 4 });
  await p.mouse.up();
  const near = Math.abs((await aim(p)).angle - held);
  check('dragging close to the white turns it gently', near > 0.02 && near < 0.35, near.toFixed(3));
  await p.mouse.click(rack.x, rack.y - 6);
  const again = (await aim(p)).angle;
  await p.mouse.wheel(0, 100);
  await p.waitForTimeout(60);
  check('the mouse wheel turns the cue by a hair', Math.abs((await aim(p)).angle - again - 0.00252) < 1e-6);
  const aw = await p.locator('#aim-wheel').boundingBox();
  await p.mouse.move(aw.x + aw.width / 2, aw.y + 100);
  await p.mouse.down();
  await p.mouse.move(aw.x + aw.width / 2, aw.y + 200, { steps: 5 });
  await p.mouse.up();
  check('the aim wheel turns it finely: 100 pixels are about 5 degrees', Math.abs((await aim(p)).angle - again - 0.00252 - 0.09) < 1e-6, String((await aim(p)).angle - again));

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
    await p.evaluate(() => window.opiPool.clock(14000));
    await p.waitForTimeout(700);
    const quiet = await p.evaluate(() => window.opiPool.ticks());
    await p.evaluate(() => window.opiPool.clock(8100));
    await p.waitForTimeout(2150);
    const slow = (await p.evaluate(() => window.opiPool.ticks())) - quiet;
    await p.evaluate(() => window.opiPool.clock(5100));
    await p.waitForTimeout(2150);
    const fast = (await p.evaluate(() => window.opiPool.ticks())) - quiet - slow;
    check('the clock ticks once a second near the end, then twice a second', quiet === 0 && slow >= 2 && slow <= 3 && fast >= 4 && fast <= 5, JSON.stringify([quiet, slow, fast]));
    await p.evaluate(() => window.opiPool.clock(2900));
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
  // A finger on the cue itself pulls it back, and a wobble sideways does not turn it. The table stands upright here.
  const start = (await aim(p)).angle;
  await p.evaluate(() => window.opiPool.toScreen(750, 250)).then((to) => touch('#stage', 'pointerdown', to.x, to.y).then(() => touch('#stage', 'pointerup', to.x, to.y)));
  const kept = (await aim(p)).angle;
  check('a tap points the cue there', Math.abs(kept) < 0.01 && kept !== start, String(kept));
  await touch('#stage', 'pointerdown', cue.x + 14, cue.y - 60);
  for (const [x, y] of [[4, -72], [30, -90], [-2, -110]]) await touch('#stage', 'pointermove', cue.x + x, cue.y + y);
  const pulled = await aim(p);
  check('a finger pulls the cue back without turning it', pulled.angle === kept && pulled.power > 0.1, JSON.stringify(pulled));
  await touch('#stage', 'pointermove', cue.x + 14, cue.y - 58);
  await touch('#stage', 'pointerup', cue.x + 14, cue.y - 58);
  check('and pushed back it takes no shot', (await st(p)).phase === 'aim');
  const wheel = await p.locator('#aim-wheel').boundingBox();
  await touch('#aim-wheel', 'pointerdown', wheel.x + 100, wheel.y + 15);
  await touch('#aim-wheel', 'pointermove', wheel.x + 140, wheel.y + 15);
  await touch('#aim-wheel', 'pointerup', wheel.x + 140, wheel.y + 15);
  check('the wheel under the table turns it finely', Math.abs((await aim(p)).angle - kept + 0.036) < 1e-6, String((await aim(p)).angle - kept));
  await p.screenshot({ path: `${shots}/pool-phone.png` });
  const bar = await p.locator('#power').boundingBox();
  await touch('#power', 'pointerdown', bar.x + 10, bar.y + 20);
  await touch('#power', 'pointermove', bar.x + 10, bar.y + 20 + bar.height);
  await touch('#power', 'pointerup', bar.x + 10, bar.y + 20 + bar.height);
  check('and the bar shoots', (await st(p)).phase === 'rolling');
  const fit = await p.evaluate(() => [...document.querySelectorAll('.hud .seat, .hud .icon, #power, #spin-btn, #aim-wheel')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }));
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
