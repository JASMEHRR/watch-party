// Eight Ball in the browser: start against the computer, break with a mouse drag, the computer plays back,
// two-player mode, the sound switch, and a phone fit (the table turns on its side).
import { launch, waitFor, makeChecker } from './helpers.mjs';

const siteUrl = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const { check, state } = makeChecker();
const browser = await launch();
const shots = 'E:/imp/scratch/watch-party/shots';
const st = (p) => p.evaluate(() => window.opiPool.state());

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(siteUrl + 'pool.html');
  check('the start card shows', await p.isVisible('#card'));
  await p.screenshot({ path: `${shots}/pool-start.png` });
  await p.click('#vs-computer');
  let s = await st(p);
  check('a game against the computer starts with your break', s.phase === 'aim' && s.turn === 0 && s.ballInHand === 'kitchen');

  // Break: click past the white ball, take the cue, pull back, let go.
  const cue = await p.evaluate(() => window.opiPool.toScreen(window.opiPool.state().cue.x, window.opiPool.state().cue.y));
  await p.mouse.click(cue.x + 220, cue.y);
  await p.mouse.move(cue.x - 60, cue.y);
  await p.mouse.down();
  await p.mouse.move(cue.x - 150, cue.y + 4, { steps: 6 });
  await p.mouse.move(cue.x - 280, cue.y - 3, { steps: 8 });
  await p.screenshot({ path: `${shots}/pool-aim.png` });
  await p.mouse.up();
  s = await st(p);
  check('letting go shoots', s.phase === 'rolling', JSON.stringify(s));
  const settled = await waitFor(async () => (await st(p)).phase !== 'rolling', 25000);
  check('the balls stop and play goes on', !!settled, JSON.stringify(await st(p)));
  await p.screenshot({ path: `${shots}/pool-after-break.png` });

  // Play until the computer has had a turn (shoot softly at the nearest legal ball when it is ours).
  let computerShot = false;
  for (let i = 0; i < 12 && !computerShot; i++) {
    s = await st(p);
    if (s.phase === 'over') break;
    if (s.turn === 1) {
      computerShot = !!(await waitFor(async () => (await st(p)).phase === 'rolling', 8000, 100));
      break;
    }
    if (s.phase === 'aim') {
      await p.evaluate(() => {
        const g = window.opiPool.state();
        return g;
      });
      const c = await p.evaluate(() => window.opiPool.toScreen(window.opiPool.state().cue.x, window.opiPool.state().cue.y));
      const to = c.x > p.viewportSize().width / 2 ? -1 : 1; // towards the middle, so it is always on the table
      await p.mouse.click(c.x + 120 * to, c.y + 40);
      await p.mouse.move(c.x + 120 * to, c.y + 40); // the line in front of the white can be pulled as well
      await p.mouse.down();
      await p.mouse.move(c.x + 20 * to, c.y + 7, { steps: 6 });
      await p.mouse.up();
    }
    await waitFor(async () => (await st(p)).phase !== 'rolling', 25000);
  }
  check('the computer takes its turn', computerShot, JSON.stringify(await st(p)).slice(0, 400));
  await waitFor(async () => (await st(p)).phase !== 'rolling', 25000);

  // Sound switch
  await p.click('#sound');
  check('the sound switch turns off', (await p.getAttribute('#sound', 'aria-pressed')) === 'false');
  await p.click('#sound');

  // New game, two players
  await p.click('#restart');
  check('restart shows the start card again', await p.isVisible('#card'));
  await p.click('#vs-friend');
  check('two players start a game with no computer', (await p.$$eval('.seat-name', (e) => e.map((x) => x.textContent))).join() === 'Player 1,Player 2');
  check('no page errors', errors.length === 0, errors.join(' | '));

  // Phone: the table turns on its side and fits.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const q = await phone.newPage();
  await q.goto(siteUrl + 'pool.html');
  await q.click('#vs-computer');
  s = await st(q);
  check('on a tall phone the table turns on its side', s.rot === true);
  const fit = await q.evaluate(() => {
    const a = window.opiPool.toScreen(0, 0);
    const b = window.opiPool.toScreen(1000, 500);
    const xs = [a.x, b.x];
    const ys = [a.y, b.y];
    return Math.min(...xs) >= 0 && Math.max(...xs) <= innerWidth && Math.min(...ys) >= 50 && Math.max(...ys) <= innerHeight;
  });
  check('the whole table fits on the phone', fit);
  const hudFits = await q.$$eval('.hud > *', (els) => els.every((e) => e.getBoundingClientRect().right <= innerWidth + 1));
  check('the bar fits on the phone', hudFits);
  await q.screenshot({ path: `${shots}/pool-phone.png` });
} catch (e) {
  check('no crash', false, e.message);
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
