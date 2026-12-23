// Waiting room: newcomers wait until the captain lets them in; people already there stay; turning away works.
// Usage: node tests/waiting-room.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, openPeople, sleep } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browser = await launch();
const tileNames = (p) => p.$$eval('.app .tiles .tile .label', (els) => els.map((e) => e.textContent));
const visible = (p, sel) => p.$eval(sel, (e) => !e.hidden && getComputedStyle(e).display !== 'none').catch(() => false);
try {
  const cap = await person(browser, 'cap', { viewport: { width: 1280, height: 800 } });
  await cap.goto(siteUrl);
  await cap.fill('#name-input', 'Cap');
  await cap.click('#lobby-btn');
  await cap.waitForSelector('#app:not([hidden])');
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('you are the captain')), 30000);
  const roomUrl = cap.url();

  // Someone already here before the waiting room goes on stays in
  const early = await person(browser, 'early');
  await join(early, 'Early', roomUrl, { cam: true, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('2 aboard')), 30000);

  // A note for the room, written before anyone knocks
  const holds = (p, text) => p.evaluate((t) => JSON.stringify(localStorage).includes(t), text);
  await cap.keyboard.press('n');
  await cap.click('#notes-panel [data-side="all"]');
  await cap.fill('#notes-input', 'the secret plan');
  await cap.press('#notes-input', 'Enter');
  await cap.press('#notes-input', 'Escape');
  check('someone in the room has the note', !!(await waitFor(() => holds(early, 'the secret plan'), 10000).catch(() => false)));

  await openPeople(cap);
  check('the captain has a Waiting room switch in People', await visible(cap, '#waiting-check'));
  await cap.click('#waiting-check');
  check('it turns on for the room', !!(await waitFor(() => early.evaluate(() => document.body.classList.contains('in-waiting') === false), 5000)));
  await cap.click('#people-close');
  await sleep(1500);
  check('someone already here is not sent to wait', !(await visible(early, '#waiting-screen')));

  // A newcomer waits
  const late = await person(browser, 'late');
  await join(late, 'Late', roomUrl, { cam: true, mic: false });
  check('a newcomer sees the waiting screen', !!(await waitFor(() => visible(late, '#waiting-screen'), 30000)));
  const knock = await waitFor(() => cap.$eval('#knock-text', (e) => (e.closest('#knock-card').hidden ? '' : e.textContent)), 30000);
  check('the captain is asked to let them in', knock === 'Late wants to join', knock);
  await late.screenshot({ path: 'E:/imp/scratch/watch-party/waiting-guest.png' });
  await cap.screenshot({ path: 'E:/imp/scratch/watch-party/waiting-captain.png' });
  check('the captain does not see them yet', !(await tileNames(cap)).some((n) => n.includes('Late')), (await tileNames(cap)).join('|'));
  check('the newcomer sees nobody else yet', (await tileNames(late)).every((n) => /you/i.test(n)), (await tileNames(late)).join('|'));
  check('others do not see them either', !(await tileNames(early)).some((n) => n.includes('Late')));

  await cap.keyboard.press('n');
  await cap.fill('#notes-input', 'and a second one');
  await cap.press('#notes-input', 'Enter');
  await cap.press('#notes-input', 'Escape');
  await sleep(3000);
  check('nothing the room wrote reaches someone who waits', !(await holds(late, 'the secret plan')) && !(await holds(late, 'and a second one')));

  await cap.click('#knock-in');
  check('Let in takes the waiting screen away', !!(await waitFor(async () => !(await visible(late, '#waiting-screen')), 15000)));
  check('the captain sees them now', !!(await waitFor(async () => (await tileNames(cap)).some((n) => n.includes('Late')), 15000)));
  check('they see the room now', !!(await waitFor(async () => (await tileNames(late)).some((n) => n.includes('Cap')), 15000)));
  check('once in, they get the notes', !!(await waitFor(async () => (await holds(late, 'the secret plan')) && (await holds(late, 'and a second one')), 10000).catch(() => false)));
  check('the knock card goes away', !(await visible(cap, '#knock-card')));

  // Turned away
  const nope = await person(browser, 'nope');
  await join(nope, 'Nope', roomUrl, { cam: false, mic: false });
  await waitFor(() => cap.$eval('#knock-text', (e) => (e.closest('#knock-card').hidden ? '' : e.textContent)), 30000);
  await openPeople(cap);
  check('the waiting list shows in People', (await cap.$eval('#waiting-people', (e) => e.textContent)).includes('Nope'));
  await cap.click('#people-close');
  await cap.click('#knock-away');
  const out = await waitFor(() => nope.$eval('#lobby-title', (e) => (e.offsetParent ? e.textContent : '')), 15000);
  check('Turn away sends them out', /removed/i.test(out || ''), out);

  // Off again: straight in
  await openPeople(cap);
  await cap.click('#waiting-check');
  await cap.click('#people-close');
  await sleep(1000);
  const free = await person(browser, 'free');
  await join(free, 'Free', roomUrl, { cam: false, mic: false });
  await sleep(4000);
  check('with the waiting room off, people come straight in', !(await visible(free, '#waiting-screen')));
} catch (e) {
  console.log('ERROR', e);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
