// The room's maker is its captain. When they leave, the people left get a captain by themselves, and the moment the
// maker comes back the wheel goes back to them.
// node tests/handback.mjs [site]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch();
const captain = (p) => p.$eval('#status', (e) => e.textContent.includes('you are the captain')).catch(() => false);
try {
  const maker = await person(browser, 'maker');
  await join(maker, 'Maya', siteUrl, { cam: false, mic: false });
  await waitFor(() => captain(maker), 30000);
  const room = maker.url();
  const b = await person(browser, 'b');
  await join(b, 'Ben', room, { cam: false, mic: false });
  const c = await person(browser, 'c');
  await join(c, 'Cara', room, { cam: false, mic: false });
  await waitFor(() => maker.$eval('#status', (e) => e.textContent.includes('3 ')), 30000);
  check('the maker is captain', (await captain(maker)) && !(await captain(b)) && !(await captain(c)));

  await maker.click('#leave-btn');
  const took = await waitFor(async () => (await captain(b)) !== (await captain(c)), 40000).catch(() => false);
  check('with the maker gone, one of the others becomes captain by itself', !!took);
  await sleep(3000);
  check('only one of them', (await captain(b)) !== (await captain(c)));

  const back = await maker.context().newPage();
  await join(back, 'Maya', room, { cam: false, mic: false });
  const home = await waitFor(async () => (await captain(back)) && !(await captain(b)) && !(await captain(c)), 40000).catch(() => false);
  check('the maker comes back and is captain again', !!home);
} catch (e) {
  check('the test ran to the end', false, e.message.split('\n')[0]);
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
