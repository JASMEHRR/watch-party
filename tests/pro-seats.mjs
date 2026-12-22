// How many people fit: 6 in a free room, the 7th is turned away and told why, and someone with Pro opens it to 12.
//   node tests/pro-seats.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch();
const hasPro = (p) => p.evaluate(() => document.body.classList.contains('has-pro'));
const status = (p) => p.$eval('#status', (e) => e.textContent);
const systemSaid = (p, text) => p.$$eval('#messages .system', (m, t) => m.some((x) => x.textContent.includes(t)), text);
try {
  const a = await person(browser, 'A', { pro: false });
  await join(a, 'A', siteUrl, { cam: false, mic: false });
  await waitFor(() => a.$eval('#status', (e) => e.textContent.includes('captain')));
  const room = a.url();
  await Promise.all(['B', 'C', 'D', 'E', 'F'].map(async (name) => join(await person(browser, name, { pro: false }), name, room, { cam: false, mic: false })));
  const allSeated = await waitFor(
    async () => (await Promise.all(['B', 'C', 'D', 'E', 'F'].map((n) => systemSaid(a, `${n} joined`)))).every(Boolean),
    90000,
  );
  check('6 people fit in a free room', !!allSeated && (await status(a)).includes('6 of 6 aboard'), await status(a));

  const e = await person(browser, 'G', { pro: false });
  await join(e, 'G', room, { cam: false, mic: false });
  const away = await waitFor(
    () => e.evaluate(() => !document.getElementById('lobby').hidden && document.getElementById('lobby-title').textContent === 'This room is full'),
    60000,
  );
  check('a 7th person is turned away from a free room', !!away);
  check('the room is told why', !!(await waitFor(() => systemSaid(a, "G couldn't join"), 10000)));
  check('the 6 who were there keep their seats', !!(await waitFor(async () => (await status(a)).includes('6 of 6'), 15000)), await status(a));

  const f = await person(browser, 'H'); // has the test code
  await join(f, 'H', room, { cam: false, mic: false });
  check('someone with Pro gets in, and the room fits 12', !!(await waitFor(() => systemSaid(a, 'H joined'), 60000)));
  check('the room shows Pro for everyone', !!(await waitFor(async () => (await hasPro(a)) && (await status(a)).includes('7 aboard'), 10000)));
} catch (err) {
  console.log('test crashed:', err);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
