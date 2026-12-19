// When the movie is not playing for someone: everyone gets a note, the room pauses (the captain can turn
// that off), and a hidden person is gone from your screen entirely.
// node tests/trouble.mjs [site] [video]
import { launch, person, join, waitFor, makeChecker, openPeople } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/', videoPath = 'E:/imp/scratch/watch-party/test.mp4'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch();
const toasts = (p) => p.$$eval('.toast', (els) => els.map((e) => e.textContent));
const openSettings = (p) => p.evaluate(() => (document.getElementById('settings').open = true));
const closeSettings = (p) => p.evaluate(() => (document.getElementById('settings').open = false));
try {
  // The captain keeps the default: pause while it isn't playing for someone.
  const cap = await person(browser, 'Cap', { pro: false, init: () => localStorage.setItem('opi-pause-trouble', 'on') });
  await join(cap, 'Cap', siteUrl, { cam: false, mic: false });
  const asha = await person(browser, 'Asha', { pro: false });
  await join(asha, 'Asha', cap.url(), { cam: false, mic: false });
  await cap.setInputFiles('#file-input', videoPath);
  await waitFor(() => asha.evaluate(() => document.querySelector('#player').readyState >= 3), 60000);
  await cap.$eval('#player', (v) => v.play());
  await waitFor(() => asha.evaluate(() => !document.querySelector('#player').paused), 20000);

  // Asha's browser can't play the file.
  await asha.evaluate(() => document.querySelector('#player').dispatchEvent(new Event('error')));
  const told = await waitFor(async () => (await toasts(cap)).some((t) => t.includes("isn't playing for Asha")), 10000).catch(() => false);
  check('everyone is told the movie is not playing for someone', !!told, (await toasts(cap)).join(' | ').slice(0, 160));
  const paused = await waitFor(() => cap.evaluate(() => document.querySelector('#player').paused), 10000).catch(() => false);
  check('the room pauses while it is not playing for them', !!paused);
  check('the captain sees why it paused', (await toasts(cap)).some((t) => t.startsWith('Paused until the movie plays for Asha')));

  // With the switch off, it notifies but keeps playing.
  await openSettings(cap);
  check('the captain has the pause switch, on by default', await cap.$eval('#pause-trouble-check', (e) => e.checked && !!e.closest('label').offsetParent));
  await cap.evaluate(() => { const el = document.getElementById('pause-trouble-check'); el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await closeSettings(cap);
  await cap.$eval('#player', (v) => v.play());
  await cap.waitForTimeout(3000);
  check('with the switch off, the room keeps playing', await cap.evaluate(() => !document.querySelector('#player').paused));

  // Hiding someone takes them off your screen.
  await cap.evaluate(() => document.querySelector('#layout-select') && (document.querySelector('#layout-select').value = 'meet', document.querySelector('#layout-select').dispatchEvent(new Event('change'))));
  await openPeople(cap);
  await cap.click('#people-list .person:not(.self) .hide-cam');
  const gone = await waitFor(() => cap.$eval('#tiles .tile:not(.self)', (t) => getComputedStyle(t).display === 'none'), 5000).catch(() => false);
  check('in Cameras only, a hidden person is off your screen', !!gone);
  check('you still hear them (their sound is not muted)', await cap.$eval('#tiles .tile:not(.self) video', (v) => !v.muted));
} catch (err) {
  check('no crash', false, String(err?.message ?? err).slice(0, 300));
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
