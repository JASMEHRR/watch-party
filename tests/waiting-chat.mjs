// Chat stays inside: while someone waits to be let in, they do not get what the room writes, and the room does not
// get what they write. Usage: node tests/waiting-chat.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, openPeople, sleep } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browser = await launch();
const has = (p, text) => p.$eval('#messages', (e, t) => e.textContent.includes(t), text);
const say = (p, text) => p.evaluate((t) => { const i = document.getElementById('chat-input'); i.value = t; i.form.requestSubmit(); }, text);
const off = { cam: false, mic: false };
try {
  const [cap, early, late] = await Promise.all(['cap', 'early', 'late'].map((n) => person(browser, n, { pro: false })));
  await join(cap, 'Cap', siteUrl, off);
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('you are the captain')), 30000);
  await join(early, 'Early', cap.url(), off);
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('2 aboard')), 30000);
  await openPeople(cap);
  await cap.click('#waiting-check');
  await cap.click('#people-close');
  await join(late, 'Late', cap.url(), off);
  const knocked = await waitFor(() => cap.$eval('#knock-card', (e) => !e.hidden), 30000);
  check('someone waits to be let in', !!knocked);

  await say(cap, 'only for us in here');
  await say(late, 'hello from outside');
  check('the room gets its chat', !!(await waitFor(() => has(early, 'only for us in here'), 8000)));
  await sleep(3000);
  check('someone who waits does not', !(await has(late, 'only for us in here')));
  check('the room does not get theirs', !(await has(early, 'hello from outside')) && !(await has(cap, 'hello from outside')));

  await cap.click('#knock-in');
  await waitFor(() => late.$eval('#waiting-screen', (e) => e.hidden), 15000);
  await say(cap, 'welcome in');
  check('once in, they get the chat', !!(await waitFor(() => has(late, 'welcome in'), 8000)));
  await say(late, 'thank you');
  check('and the room gets theirs', !!(await waitFor(() => has(early, 'thank you'), 8000)));
} catch (e) {
  console.log('ERROR', e);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
