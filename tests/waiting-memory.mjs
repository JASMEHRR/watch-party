// Waiting room memory: the captain's switch stays on for good, and people let in before come straight back in,
// even after everyone left and the room started again. A brand new person still waits.
// node tests/waiting-memory.mjs [site]
import { launch, person, join, waitFor, makeChecker, openPeople, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch();
const visible = (p, sel) => p.$eval(sel, (e) => !e.hidden && getComputedStyle(e).display !== 'none').catch(() => false);
try {
  const cap = await person(browser, 'cap');
  await join(cap, 'Cap', siteUrl, { cam: false, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('you are the captain')), 30000);
  const roomUrl = cap.url();
  await openPeople(cap);
  await cap.click('#waiting-check');
  await cap.click('#people-close');
  check('turning it on is remembered on the captain device', (await cap.evaluate(() => localStorage.getItem('opi-waiting-on'))) === 'on');

  const friend = await person(browser, 'friend');
  await join(friend, 'Friend', roomUrl, { cam: false, mic: false });
  await waitFor(() => visible(friend, '#waiting-screen'), 30000);
  await waitFor(() => visible(cap, '#knock-card'), 30000);
  await cap.click('#knock-card button.primary, #knock-yes').catch(async () => {
    await openPeople(cap);
    await cap.click('#waiting-people button.primary');
  });
  check('the friend gets in', !!(await waitFor(() => visible(friend, '#waiting-screen').then((v) => !v), 20000)));

  // Everyone leaves: the room is empty and its shared memory is gone.
  await friend.goto('about:blank');
  await cap.goto('about:blank');
  await sleep(4000);

  // The captain comes back: the waiting room switches itself back on.
  await join(cap, 'Cap', roomUrl, { cam: false, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('you are the captain')), 30000);
  await openPeople(cap);
  check('the waiting room is back on by itself', !!(await waitFor(() => cap.$eval('#waiting-check', (e) => e.checked), 15000)));
  await cap.click('#people-close');

  // The friend comes back on the same browser: straight in.
  await join(friend, 'Friend', roomUrl, { cam: false, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => /2 aboard/.test(e.textContent)), 30000);
  await sleep(2500);
  check('someone let in before comes straight back in', !(await visible(friend, '#waiting-screen')));

  // A new person still waits.
  const stranger = await person(browser, 'stranger');
  await join(stranger, 'Stranger', roomUrl, { cam: false, mic: false });
  check('a new person still waits', !!(await waitFor(() => visible(stranger, '#waiting-screen'), 30000)));
} catch (err) {
  check('no crash', false, String(err?.message ?? err).slice(0, 300));
} finally {
  await browser.close();
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
