// "What am I holding": the decision (which seen thing is in the hand, steady names) with made-up detections, the
// button and JARVIS's question through the link, then the real object model loading inside the app.
import { _electron as electron } from 'playwright-core';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { makeChecker, sleep, waitFor } from './helpers.mjs';

const require = createRequire(import.meta.url);
const link = require('../desktop/bridge-link.cjs');
const { check, state } = makeChecker();
const EXE = new URL('../desktop/node_modules/electron/dist/electron.exe', import.meta.url).pathname.replace(/^\//, '');
const APP = new URL('../desktop', import.meta.url).pathname.replace(/^\//, '');
const data = mkdtempSync('E:/imp/scratch/watch-party/holding-');
process.env.OPI_BRIDGE_DIR = join(data, 'bridge');
const jarvisGot = [];
const jarvis = link.serve('unused', 'jarvis', (cmd, args) => (jarvisGot.push(`${cmd}:${args.text || ''}`), 'sent'));

/** An open hand with its wrist at (x, y). */
function hand(x, y) {
  const p = [];
  for (let i = 0; i < 21; i++) p.push({ x: x + ((i % 5) - 2) * 0.02, y: y - Math.floor(i / 5) * 0.03 });
  p[0] = { x, y };
  return p;
}
const cup = { label: 'cup', score: 0.82, x: 0.42, y: 0.3, w: 0.16, h: 0.25 };
const laptop = { label: 'laptop', score: 0.9, x: 0.02, y: 0.6, w: 0.3, h: 0.3 };
const phone = { label: 'cell phone', score: 0.6, x: 0.42, y: 0.3, w: 0.16, h: 0.25 };

async function run(mode, fn) {
  const app = await electron.launch({
    executablePath: EXE,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', APP],
    env: { ...process.env, OPI_POINTER_DRY: '1', OPI_WORKSPACE_DRY: '1', OPI_USER_DATA: join(data, `user-${mode}`), OPI_BRIDGE_DIR: process.env.OPI_BRIDGE_DIR },
    timeout: 45000,
  });
  try {
    const win = await app.firstWindow();
    await win.evaluate((m) => localStorage.setItem('opi-test', m), mode);
    await win.reload();
    await win.waitForFunction(() => window.opiHolding, null, { timeout: 20000 });
    await sleep(4000);
    await fn(win);
  } finally {
    await app.close();
  }
}

try {
  await run('holding-fake', async (win) => {
    await win.evaluate(() => window.opiHolding.on(true));
    const say = () => win.evaluate(() => window.opiHolding.sentence());
    await win.evaluate((h) => window.opiHolding.hands([h]), hand(0.5, 0.5));
    await win.evaluate((items) => window.opiHolding.feed(items), [cup, laptop]);
    check('one sighting is not enough (no flicker)', (await say()) === 'Nothing I know is in your hand. In view: laptop, cup.', await say());
    await win.evaluate((items) => window.opiHolding.feed(items), [cup, laptop]);
    check('a thing under the hand twice is what you hold', (await say()) === 'You are holding a cup (82% sure).', await say());
    check('the panel shows it and the JARVIS button wakes up', (await win.textContent('#holding-state')).startsWith('You are holding a cup') && !(await win.isDisabled('#holding-ask')));
    await win.evaluate((items) => window.opiHolding.feed(items), [phone, laptop]);
    check('one odd look does not change the name', (await say()).startsWith('You are holding a cup'));
    await win.evaluate((items) => window.opiHolding.feed(items), [phone, laptop]);
    await win.evaluate((items) => window.opiHolding.feed(items), [phone, laptop]);
    check('a new thing held steadily takes over', (await say()).startsWith('You are holding a cell phone'), await say());
    await win.evaluate((h) => window.opiHolding.hands([h]), hand(0.9, 0.9));
    for (let i = 0; i < 4; i++) await win.evaluate((items) => window.opiHolding.feed(items), [phone, laptop]);
    check('a thing away from the hand is not held', (await say()).startsWith('Nothing I know is in your hand'), await say());
    await win.evaluate(() => window.opiHolding.hands([]));
    await win.evaluate((items) => window.opiHolding.feed(items), [laptop]);
    check('no hand in view says so', (await say()) === 'I cannot see your hand. In view: laptop.', await say());
    await win.evaluate((h) => window.opiHolding.hands([h]), hand(0.5, 0.5));
    for (let i = 0; i < 3; i++) await win.evaluate((items) => window.opiHolding.feed(items), [{ ...cup, label: 'person', score: 0.99 }, cup]);
    check('people and furniture never count as held', (await say()).startsWith('You are holding a cup'));
    await win.click('#holding-ask');
    await waitFor(async () => jarvisGot.length > 0, 4000).catch(() => {});
    check('Ask JARVIS sends it as a message', jarvisGot[0] === 'say:I am holding a cup up to my camera. Tell me something useful about it.', jarvisGot.join(' | '));
    const asked = await link.call('unused', 'camera', 'holding');
    check('JARVIS asking gets the same answer', asked.startsWith('You are holding a cup'), asked);
    check('JARVIS status includes it', (await link.call('unused', 'camera', 'status')).holding === 'cup');
    await win.evaluate(() => window.opiHolding.on(false));
    check('switching off says off', (await win.textContent('#holding-state')) === 'Off');
  });
} catch (err) {
  check('fake run', false, String(err?.stack || err));
}
try {
  await run('holding-real', async (win) => {
    const errs = [];
    win.on('pageerror', (e) => errs.push(String(e)));
    await win.evaluate(() => window.opiHolding.on(true));
    await waitFor(async () => !(await win.textContent('#holding-state')).startsWith('Loading'), 60000).catch(() => {});
    const text = await win.textContent('#holding-state');
    check('the real object model downloads and runs inside the app', !text.startsWith('Loading') && !text.startsWith('Could not'), text);
    await sleep(2000);
    check('on the test camera (no hand) it says it cannot see a hand', (await win.evaluate(() => window.opiHolding.sentence())).startsWith('I cannot see your hand'));
    check('no page errors', errs.length === 0, errs.join(' | '));
  });
} catch (err) {
  check('real run', false, String(err?.stack || err));
}
jarvis.close();
rmSync(data, { recursive: true, force: true });
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
