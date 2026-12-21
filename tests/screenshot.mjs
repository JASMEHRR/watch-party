// Screenshot notices: pressing a screenshot shortcut in a call tells everyone else in the room.
// node tests/screenshot.mjs [site]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch();
const toasts = (p) => p.$$eval('#toasts *', (els) => els.map((e) => e.textContent).join(' | '));
try {
  const a = await person(browser, 'A');
  await join(a, 'A', siteUrl, { cam: false, mic: false });
  const b = await person(browser, 'B');
  await join(b, 'B', a.url(), { cam: false, mic: false });
  await waitFor(() => a.evaluate(() => document.body.textContent.includes('B joined')), 30000);
  await sleep(1000);
  await b.keyboard.press('PrintScreen');
  const seen = await waitFor(() => toasts(a).then((t) => /B may have taken a screenshot \(Print Screen\)/.test(t) && t), 10000);
  check('Print Screen tells the others', !!seen);
  check('the person who pressed it is told too', /room was told/.test(await toasts(b)));
  check('it shows in chat', await a.evaluate(() => document.body.textContent.includes('B may have taken a screenshot.')));
  await sleep(3500);
  await b.keyboard.down('Meta'); await b.keyboard.down('Shift'); await b.keyboard.press('4'); await b.keyboard.up('Shift'); await b.keyboard.up('Meta');
  await sleep(5500);
  await b.keyboard.press('PrintScreen');
  const n = await waitFor(() => a.evaluate(() => (document.body.textContent.match(/B may have taken a screenshot\./g) || []).length).then((c) => c >= 2 && c), 10000);
  check('later presses are noted again', !!n, String(n));
} catch (err) {
  check('no crash', false, String(err?.message ?? err).slice(0, 300));
} finally {
  await browser.close();
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
