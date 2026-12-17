// Pinch Shot: made-up hands pinch the band, pull back and let go; the orb flies, pieces break, levels change.
// Usage: node tests/sling.mjs [siteUrl]
import { launch, makeChecker, person, sleep, waitFor } from './helpers.mjs';

const siteUrl = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const { check, state } = makeChecker();
const browser = await launch();

/** A right hand in camera coordinates (0 to 1), wrist at (x, y); `gap` is the thumb-to-finger gap. */
function hand(x, y, gap) {
  const pts = [];
  const s = 0.12;
  pts[0] = { x, y };
  // Thumb 1..4 and fingers 5..20 laid out upward; tips 4 (thumb) and 8 (index) close together when pinching.
  const base = [
    [0.25, -0.2], [0.4, -0.38], [0.5, -0.55], [0.55, -0.7],
    [0.2, -0.8], [0.2, -1.05], [0.2, -1.25], [0.2, -1.4],
    [0, -0.85], [0, -1.15], [0, -1.35], [0, -1.5],
    [-0.18, -0.8], [-0.18, -1.05], [-0.18, -1.25], [-0.18, -1.4],
    [-0.33, -0.7], [-0.33, -0.9], [-0.33, -1.05], [-0.33, -1.18],
  ];
  base.forEach(([dx, dy], i) => (pts[i + 1] = { x: x + dx * s, y: y + dy * s }));
  // Pinch: move the thumb tip onto the index tip, leaving `gap` (in hand sizes) between them.
  const size = Math.hypot(pts[0].x - pts[9].x, pts[0].y - pts[9].y);
  pts[4] = { x: pts[8].x + gap * size, y: pts[8].y };
  return pts;
}

let page;
try {
  page = await person(browser, 'player', { init: () => localStorage.setItem('opi-test', 'sling') });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${siteUrl}play.html`);
  await page.waitForFunction(() => window.opiSling, null, { timeout: 30000 });
  check('the start card explains how to play', (await page.textContent('#card-text')).includes('Pinch'));
  await page.click('#card-mouse');
  const st = () => page.evaluate(() => window.opiSling.state());
  let s = await st();
  check('level 1 loads with 4 orbs and 2 cores', s.level === 0 && s.shotsLeft === 4 && s.coresLeft === 2 && s.phase === 'aim');

  /** One shot: open hand, pinch, pull by (dx, dy) in camera units over 12 looks, let go. */
  async function shoot(dx, dy) {
    const x0 = 0.8;
    const y0 = 0.72;
    for (let i = 0; i < 3; i++) {
      await page.evaluate((h) => window.opiSling.hands([h]), hand(x0, y0, 1));
      await sleep(40);
    }
    for (let i = 0; i <= 12; i++) {
      await page.evaluate((h) => window.opiSling.hands([h]), hand(x0 + (dx * i) / 12, y0 + (dy * i) / 12, 0.1));
      await sleep(40);
    }
    const pulled = await st();
    await page.evaluate((h) => window.opiSling.hands([h]), hand(x0 + dx, y0 + dy, 1));
    return pulled;
  }

  const pulled = await shoot(0.05, 0.035);
  check('pinching grabs the band and pulling moves the orb back', pulled.phase === 'pulling' && pulled.orb.x < 290 && pulled.orb.y > 600);
  await sleep(150);
  s = await st();
  check('letting go launches the orb', s.launches === 1 && s.shotsLeft === 3);
  await sleep(500);
  s = await st();
  check('the orb flies toward the tower', s.orb && s.orb.x > 400);

  // Frame rate while the world moves.
  const fps = await page.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(n / 2); }; requestAnimationFrame(f); }));
  check(`runs smoothly while things fall (${Math.round(fps)} fps)`, fps > 45);

  await waitFor(async () => (await st()).phase !== 'flying', 10000);
  for (let shot = 0; shot < 3 && (await st()).score === 0; shot++) {
    await shoot(0.05 + shot * 0.006, 0.035 + shot * 0.005);
    await waitFor(async () => (await st()).phase !== 'flying', 10000);
  }
  s = await st();
  check(`hits break pieces and score points (score ${s.score})`, s.score > 0);

  await page.evaluate(() => window.opiSling.load(3));
  s = await st();
  check('level 4 is The Keep with 5 orbs and 4 cores', s.levelName === 'The Keep' && s.shotsLeft === 5 && s.coresLeft === 4);
  check('the level list follows', (await page.textContent('#level-num')) === '4/8');
  await page.click('#restart');
  check('restart keeps the level', (await st()).level === 3);

  // Mouse play: drag back from the orb and let go.
  await page.evaluate(() => window.opiSling.load(0));
  const vp = page.viewportSize();
  const sc = Math.min(vp.width / 1600, vp.height / 900);
  const ox = (vp.width - 1600 * sc) / 2;
  const oy = (vp.height - 900 * sc) / 2;
  await page.mouse.move(ox + 290 * sc, oy + 600 * sc);
  await page.mouse.down();
  await page.mouse.move(ox + 220 * sc, oy + 660 * sc, { steps: 8 });
  await page.mouse.up();
  await sleep(100);
  check('the mouse can play too', (await st()).launches >= 1 && (await st()).phase === 'flying');

  // Phone layout: the bar fits.
  await page.setViewportSize({ width: 390, height: 844 });
  await sleep(300);
  const fits = await page.evaluate(() => [...document.querySelectorAll('.hud > *')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1 && e.getBoundingClientRect().bottom < 60));
  check('the top bar fits a phone screen', fits);
  check('no page errors', errors.length === 0, errors.join(' | '));
} catch (err) {
  check('test ran to the end', false, String(err?.stack || err));
} finally {
  await browser.close();
  console.log(`${state.passed}/${state.passed + state.failed} passed`);
  process.exit(state.failed ? 1 : 0);
}
