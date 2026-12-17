// The Vanish switch at the top of the effects menu: off hides the vanish choices and stops the button, G and
// hand signs; switching it off while gone brings you back; the choice is remembered.
import { launch, person, join, waitFor, sleep, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browser = await launch();
const fxState = (p) => p.evaluate(() => window.opiFx());
const shown = (p, sel) => p.$eval(sel, (e) => !!e.offsetParent).catch(() => false);

try {
  const p = await person(browser, 'host', { init: () => localStorage.setItem('opi-test', 'fx') });
  await join(p, 'Host', siteUrl);
  await p.click('#fx-menu > summary');
  check('the Vanish switch is on by default', await p.isChecked('#fx-vanish-check'));
  check('the effect choices show while it is on', await shown(p, '#fx-grid'));

  // Vanish, then switch Vanish off: you come back.
  await p.click('#fx-go');
  check('vanishing works while it is on', !!(await waitFor(async () => (await fxState(p)).gone, 20000)));
  await p.click('#fx-vanish-check');
  check('switching it off while gone brings you back', !!(await waitFor(async () => !(await fxState(p)).gone, 20000)));

  check('off hides the effect choices', !(await shown(p, '#fx-grid')) && !(await shown(p, '#fx-go')));
  check('off hides the hand sign choice too', !(await shown(p, '#fx-hand-check')));

  // G does nothing while off.
  await p.mouse.click(5, 400);
  await p.keyboard.press('g');
  await sleep(1500);
  check('G does nothing while off', !(await fxState(p)).gone);

  // Remembered after a reload.
  await p.reload();
  await join(p, 'Host', p.url());
  await p.click('#fx-menu > summary');
  check('off is remembered after a reload', !(await p.isChecked('#fx-vanish-check')));

  // On again: G vanishes.
  await p.click('#fx-vanish-check');
  check('on shows the effect choices again', await shown(p, '#fx-grid'));
  await p.mouse.click(5, 400);
  await p.keyboard.press('g');
  check('G vanishes again once it is on', !!(await waitFor(async () => (await fxState(p)).gone, 40000)));
} catch (e) {
  check('no crash', false, e.message);
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
