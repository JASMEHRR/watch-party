// Desktop app hand control: made-up hands move the real cursor; clicks and scrolls are recorded, not made.
// Usage: node tests/desktop-control.mjs   (builds nothing: run `npm run build` in desktop/ first)
import { _electron as electron } from 'playwright-core';
import { makeChecker, sleep } from './helpers.mjs';

const { check, state } = makeChecker();
const EXE = new URL('../desktop/node_modules/electron/dist/electron.exe', import.meta.url).pathname.replace(/^\//, '');
const APP = new URL('../desktop', import.meta.url).pathname.replace(/^\//, '');

/** A right hand, wrist at (x, y) in camera units. up: [index, middle, ring, pinky]; pinch: 'index' | 'middle' | null. */
function hand(x, y, { up = [1, 1, 1, 1], pinch = null } = {}) {
  const s = 0.12;
  const p = [];
  p[0] = { x, y };
  const cols = [0.2, 0, -0.18, -0.33];
  for (let f = 0; f < 4; f++) {
    const mcp = { x: x + cols[f] * s, y: y - 0.8 * s };
    const at = (k) => ({ x: mcp.x, y: mcp.y - k * s });
    const base = 5 + f * 4;
    p[base] = mcp;
    p[base + 1] = at(0.3);
    p[base + 2] = up[f] ? at(0.55) : at(0.12);
    p[base + 3] = up[f] ? at(0.75) : at(0.08);
  }
  p[1] = { x: x + 0.25 * s, y: y - 0.2 * s };
  p[2] = { x: x + 0.45 * s, y: y - 0.35 * s };
  p[3] = { x: x + 0.6 * s, y: y - 0.5 * s };
  p[4] = { x: x + 0.75 * s, y: y - 0.62 * s };
  if (pinch === 'index') p[4] = { x: p[8].x + 0.01, y: p[8].y };
  if (pinch === 'middle') p[4] = { x: p[12].x - 0.004, y: p[12].y };
  return p;
}

const app = await electron.launch({
  executablePath: EXE,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', APP],
  env: { ...process.env, OPI_POINTER_DRY: '1' },
  timeout: 45000,
});
try {
  const win = await app.firstWindow();
  await win.evaluate(() => localStorage.setItem('opi-test', 'control'));
  await win.reload();
  await win.waitForFunction(() => window.opiControl, null, { timeout: 20000 });
  await sleep(6000);
  const st = () => win.evaluate(() => window.opiApp.pointer.state());
  const s0 = await st();
  check('the mouse driver loads on this computer', s0.available, s0.error ?? '');
  const feed = async (h, times = 1) => {
    for (let i = 0; i < times; i++) {
      await win.evaluate((x) => window.opiControl.hands(x ? [x] : []), h);
      await sleep(40);
    }
  };
  await win.evaluate(() => window.opiControl.on(true));
  check('switching it on shows it is waiting for a hand', (await win.textContent('#control-state')).includes('Show your hand'));

  // Knuckles at the middle of the tracking box: wrist (0.5, 0.43 + 0.8 * 0.12).
  await feed(hand(0.508, 0.526), 12);
  let s = await st();
  const { w, h } = s.position.screen;
  check(`pointing puts the cursor in the middle (${s.position.x}, ${s.position.y} of ${w}x${h})`, Math.abs(s.position.x - w / 2) < w * 0.06 && Math.abs(s.position.y - h / 2) < h * 0.08);
  check('the panel says pointing', (await win.textContent('#control-state')).includes('Pointing'));
  // Moving the hand left in the camera picture moves the cursor right (it is a mirror).
  await feed(hand(0.4, 0.526), 12);
  s = await st();
  check('moving the hand moves the cursor the same way you see it', s.position.x > w * 0.62);

  // One jump of the hand: the cursor should glide there through many small steps, not leap.
  await win.evaluate((x) => window.opiControl.hands([x]), hand(0.55, 0.526));
  const xs = [];
  for (let i = 0; i < 25; i++) {
    xs.push((await st()).position.x);
    await sleep(8);
  }
  const steps = new Set(xs).size;
  const biggest = Math.max(...xs.slice(1).map((v, i) => Math.abs(v - xs[i])));
  check(`the cursor glides (${steps} positions, biggest step ${biggest}px)`, steps >= 8 && biggest < w * 0.2);
  await win.screenshot({ path: 'E:/imp/scratch/watch-party/app-control.png' });
  await feed(hand(0.4, 0.526), 12);

  const before = (await st()).log.length;
  await feed(hand(0.4, 0.526, { pinch: 'index' }), 2);
  await feed(hand(0.4, 0.526), 2);
  let log = (await st()).log.slice(before);
  check('a quick pinch clicks', log.join(',') === 'left down,left up', log.join(','));

  const b2 = (await st()).log.length;
  await feed(hand(0.4, 0.526, { pinch: 'index' }), 12);
  check('a held pinch starts a drag', (await win.evaluate(() => window.opiControl.mode())) === 'drag');
  await feed(hand(0.45, 0.5, { pinch: 'index' }), 5);
  await feed(hand(0.45, 0.5), 2);
  log = (await st()).log.slice(b2);
  check('letting go ends the drag', log.join(',') === 'left down,left up', log.join(','));

  const b3 = (await st()).log.length;
  await feed(hand(0.45, 0.5, { pinch: 'middle' }), 3);
  await feed(hand(0.45, 0.5), 2);
  log = (await st()).log.slice(b3);
  check('thumb to middle finger right clicks', log.join(',') === 'right down,right up', log.join(','));

  const b4 = (await st()).log.length;
  for (let i = 0; i < 10; i++) await feed(hand(0.45, 0.55 - i * 0.012, { up: [1, 1, 0, 0] }));
  log = (await st()).log.slice(b4);
  check('two fingers up and moving up scrolls up', log.length > 0 && log.every((l) => l.startsWith('scroll ') && Number(l.split(' ')[1]) > 0), log.join(','));

  await feed(hand(0.45, 0.5, { up: [0, 0, 0, 0] }), 28);
  check('holding a fist pauses', (await win.evaluate(() => window.opiControl.mode())) === 'paused');
  const b5 = (await st()).log.length;
  await feed(hand(0.45, 0.5, { pinch: 'index' }), 2);
  await feed(hand(0.45, 0.5), 2);
  check('nothing clicks while paused', (await st()).log.length === b5);
  await feed(hand(0.45, 0.5, { up: [0, 0, 0, 0] }), 28);
  await feed(hand(0.45, 0.5), 2);
  check('another fist resumes', (await win.evaluate(() => window.opiControl.mode())) === 'pointing');

  await feed(hand(0.45, 0.5, { pinch: 'index' }), 12);
  await feed(null, 1);
  log = (await st()).log;
  check('losing the hand mid-drag lets go of the button', log[log.length - 1] === 'left up');
  check('the panel says it is waiting for a hand again', (await win.textContent('#control-state')).includes('Show your hand'));
  await win.evaluate(() => window.opiControl.on(false));
  check('switching it off says off', (await win.textContent('#control-state')) === 'Off');
} catch (err) {
  check('test ran to the end', false, String(err?.stack || err));
} finally {
  await app.close();
  console.log(`${state.passed}/${state.passed + state.failed} passed`);
  process.exit(state.failed ? 1 : 0);
}
