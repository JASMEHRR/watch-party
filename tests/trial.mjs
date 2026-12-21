// The 3-day free Pro trial: starts the first time a device joins a room, is Pro for that person only (the room
// does not get it), and ends after 3 days.
// node tests/trial.mjs [site]
import { launch, person, join, waitFor, makeChecker, openPeople, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch();
try {
  const a = await person(browser, 'A', { pro: false, trial: true });
  await a.goto(siteUrl);
  check('no trial before joining a room', (await a.evaluate(() => localStorage.getItem('opi-trial'))) === null);
  await join(a, 'A', siteUrl, { cam: false, mic: false });
  const note = await waitFor(() => a.$$eval('#toasts *', (els) => els.map((e) => e.textContent).join(' | ')).then((t) => /free 3-day Pro trial/.test(t) && t), 10000);
  check('joining starts the trial with a note', !!note);
  const start = await a.evaluate(() => JSON.parse(localStorage.getItem('opi-trial') || 'null')?.start);
  check('the start is saved', typeof start === 'number' && Math.abs(Date.now() - start) < 60_000);
  await a.click('#pro-btn').catch(() => undefined);
  const status = await waitFor(() => a.$eval('#pro-status-text', (e) => e.textContent), 5000).catch(() => '');
  check('the Pro sheet says how much trial is left', /Free trial: 3 days of Pro left/.test(status || ''), status);
  await a.evaluate(() => document.getElementById('pro-sheet')?.close?.());

  const b = await person(browser, 'B', { pro: false });
  await join(b, 'B', a.url(), { cam: false, mic: false });
  await openPeople(b);
  await waitFor(() => b.$$eval('#people-list .person', (els) => els.length >= 2), 20000);
  await sleep(1500);
  const roomPro = await b.evaluate(() => (document.getElementById('profile-pro')?.textContent ?? ''));
  check("someone else's trial does not switch Pro on for the room", !/thanks to/.test(roomPro), roomPro);

  // A device whose trial began over 3 days ago has no Pro, and joining again does not restart it.
  const c = await person(browser, 'C', { pro: false, trial: true, init: () => localStorage.setItem('opi-trial', JSON.stringify({ start: Date.now() - 3 * 86_400_000 - 60_000 })) });
  await join(c, 'C', siteUrl, { cam: false, mic: false });
  await sleep(800);
  const cToasts = await c.$$eval('#toasts *', (els) => els.map((e) => e.textContent).join(' | '));
  check('an old trial does not restart on joining', !/trial has started/.test(cToasts));
  await c.click('#pro-btn').catch(() => undefined);
  await sleep(300);
  const cStatus = await c.$eval('#pro-status', (e) => (e.hidden ? '' : e.textContent));
  check('after 3 days the trial is over', !/Free trial/.test(cStatus), cStatus);
} catch (err) {
  check('no crash', false, String(err?.message ?? err).slice(0, 300));
} finally {
  await browser.close();
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
