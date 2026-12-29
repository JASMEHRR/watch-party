// Waiting room, every time: someone the captain let in has to be let in again when they come back, a captain who
// reloads does not throw out the people inside, and with the switch off they come straight back in as before.
// Usage: node tests/waiting-each.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, openPeople, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch();
const visible = (p, sel) => p.$eval(sel, (e) => !e.hidden && getComputedStyle(e).display !== 'none').catch(() => false);
const waits = (p) => waitFor(() => visible(p, '#waiting-screen'), 25000);
const inside = (p) => waitFor(async () => !(await visible(p, '#waiting-screen')), 15000);
const knocks = (p, name) => waitFor(() => p.$eval('#knock-text', (e, n) => !e.closest('#knock-card').hidden && e.textContent.includes(n), name), 25000);
const quiet = { cam: false, mic: false };
try {
  const cap = await person(browser, 'cap');
  await join(cap, 'Cap', siteUrl, quiet);
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('you are the captain')), 30000);
  const url = cap.url();
  const [mia, leo] = await Promise.all([person(browser, 'mia'), person(browser, 'leo')]);
  await join(mia, 'Mia', url, quiet);
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('2 aboard')), 30000);
  await openPeople(cap);
  check('the switch hides until the waiting room is on', !(await cap.isVisible('#waiting-each-check')));
  await cap.click('#waiting-check');
  await waitFor(() => cap.isVisible('#waiting-each-check'), 5000);
  await cap.click('#waiting-each-check');
  await sleep(600);
  await cap.screenshot({ path: 'E:/imp/scratch/watch-party/shots/waiting-each.png' });
  await cap.click('#people-close');
  await sleep(1200);
  check('whoever is in the room stays in', !(await visible(mia, '#waiting-screen')));

  await join(leo, 'Leo', url, quiet);
  await waits(leo);
  await knocks(cap, 'Leo');
  await cap.click('#knock-in');
  check('let in once, Leo is inside', !!(await inside(leo)));
  await sleep(1500);
  check('and stays inside', !(await visible(leo, '#waiting-screen')));

  await leo.goto('about:blank');
  await join(leo, 'Leo', url, quiet);
  check('coming back, Leo waits again', !!(await waits(leo)));
  check('and the captain is asked again', !!(await knocks(cap, 'Leo')));
  await cap.click('#knock-in');
  check('let in again, Leo is inside', !!(await inside(leo)));

  // The captain reloads: the others stay where they are
  await cap.goto('about:blank');
  await join(cap, 'Cap', url, quiet);
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('3 aboard')), 30000);
  await sleep(2500);
  check('a captain who reloads keeps everyone in', !(await visible(mia, '#waiting-screen')) && !(await visible(leo, '#waiting-screen')));
  await openPeople(cap);
  check('and both switches are still on', (await cap.isChecked('#waiting-check')) && (await cap.isChecked('#waiting-each-check')));

  await cap.click('#waiting-each-check');
  await sleep(800);
  await cap.click('#people-close');
  await leo.goto('about:blank');
  await sleep(1500);
  await join(leo, 'Leo', url, quiet);
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('3 aboard')), 30000);
  await sleep(1500);
  check('with it off, Leo comes straight back in', !(await visible(leo, '#waiting-screen')));
} catch (err) {
  check('no crash', false, String(err?.message ?? err).slice(0, 300));
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
