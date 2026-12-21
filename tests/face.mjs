// Sleep timer and privacy guard: locked without Pro, the real face model loads and runs on the
// camera, and (with readings handed in, since a test camera has no face) someone walking in hides
// the screen and turns the camera and mic off, and closed eyes end in leaving the room.
// Usage: node tests/face.mjs <siteUrl>
import { launch, person, join, waitFor, makeChecker, sleep, tileVideoState } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch();
const sheetOpen = (p) => p.evaluate(() => document.getElementById('pro-sheet').open);
const hint = (p) => p.$eval('#face-hint', (e) => e.textContent);
const openSettings = (p) => p.evaluate(() => (document.getElementById('settings').open = true));

// Hands the page a run of readings, `step` ms apart on the reading clock, starting after the last one.
let clock = Date.now();
async function feed(p, ms, reading, step = 250) {
  const looks = [];
  for (let t = 0; t <= ms; t += step) looks.push({ at: (clock += step), faces: reading.people, people: reading.people, eyesClosed: reading.eyesClosed });
  await p.evaluate((list) => list.forEach((r) => window.opiFaceReading(r)), looks);
}

try {
  // ----- Locked without Pro -----
  const free = await person(browser, 'free', { pro: false });
  await join(free, 'Free', siteUrl, { cam: false, mic: false });
  await waitFor(() => free.$eval('#status', (e) => e.textContent.includes('captain')));
  await openSettings(free);
  await free.selectOption('#sleep-select', '5');
  check('the sleep timer is locked without Pro', (await sheetOpen(free)) && (await free.$eval('#sleep-select', (e) => e.value)) === 'off');
  await free.evaluate(() => document.getElementById('pro-sheet').close());
  await openSettings(free);
  await free.click('#guard-check');
  check('the privacy guard is locked without Pro', (await sheetOpen(free)) && !(await free.isChecked('#guard-check')));
  await free.context().close();

  // ----- The real face model on the test camera -----
  const real = await person(browser, 'real');
  await join(real, 'Real', siteUrl, { cam: true, mic: false });
  await waitFor(() => real.$eval('#status', (e) => e.textContent.includes('captain')));
  await openSettings(real);
  await real.selectOption('#sleep-select', '2');
  const loaded = await waitFor(async () => (await hint(real)).startsWith('Watching'), 120000, 500);
  check('the face model loads and watches the camera', !!loaded, await hint(real));
  await sleep(3000);
  check(
    'no face on the test camera: no false alarm',
    (await hint(real)).includes('No face') &&
      (await real.evaluate(() => document.getElementById('shield').hidden && !document.querySelector('.leave-warning'))),
    await hint(real),
  );
  await real.context().close();

  // ----- Someone walks in -----
  const guard = await person(browser, 'guard', { init: () => localStorage.setItem('opi-test', 'faces') });
  await join(guard, 'Guard', siteUrl, { cam: true, mic: true });
  await waitFor(() => guard.$eval('#status', (e) => e.textContent.includes('captain')));
  await waitFor(async () => (await tileVideoState(guard, 'Guard'))?.shown, 10000);
  await openSettings(guard);
  await guard.click('#guard-check');
  await feed(guard, 400, { people: 2, eyesClosed: false });
  check('a second face for under a second does nothing', await guard.$eval('#shield', (e) => e.hidden));
  await feed(guard, 250, { people: 1, eyesClosed: false });
  await feed(guard, 1200, { people: 2, eyesClosed: false });
  check('someone in view for a second hides the screen', !(await guard.$eval('#shield', (e) => e.hidden)));
  check('the page behind is blurred', await guard.evaluate(() => getComputedStyle(document.getElementById('app')).filter.includes('blur')));
  const camOff = await waitFor(() => guard.evaluate(() => document.getElementById('cam-btn').classList.contains('off')), 5000);
  check('the camera turns off', !!camOff);
  check('the mic turns off', await guard.evaluate(() => document.getElementById('mic-btn').classList.contains('off')));
  await guard.click('#shield-btn');
  check('Show the screen brings it back', await guard.evaluate(() => document.getElementById('shield').hidden && !document.body.classList.contains('shielded')));
  check('the camera stays off after', await guard.evaluate(() => document.getElementById('cam-btn').classList.contains('off')));
  // Only warn me: a note, nothing turns off or hides.
  await openSettings(guard);
  await guard.selectOption('#guard-mode', 'warn');
  await feed(guard, 2000, { people: 1, eyesClosed: false });
  await feed(guard, 1500, { people: 2, eyesClosed: false });
  const walkNote = await waitFor(() => guard.evaluate(() => [...document.querySelectorAll('.toast')].some((e) => e.textContent.includes('walked into your camera view'))), 3000);
  check('Only warn me: a note says someone walked in', !!walkNote);
  check('Only warn me: the screen is not hidden', await guard.$eval('#shield', (e) => e.hidden));
  await guard.selectOption('#guard-mode', 'hide');
  await guard.click('#guard-check').catch(() => undefined);

  // ----- Falling asleep -----
  await openSettings(guard);
  if (await guard.isChecked('#guard-check')) await guard.click('#guard-check');
  await guard.selectOption('#sleep-select', '2');
  await feed(guard, 119000, { people: 1, eyesClosed: true });
  check('just under 2 minutes of closed eyes: still here', !(await guard.$('.leave-warning')));
  await feed(guard, 1500, { people: 1, eyesClosed: true });
  const warned = await waitFor(() => guard.$eval('.leave-warning', (e) => e.textContent), 3000);
  check('2 minutes of closed eyes starts the countdown', !!warned && warned.includes('asleep') && warned.includes("I'm awake"), warned ?? '');
  await feed(guard, 2500, { people: 1, eyesClosed: false });
  check('opening your eyes stops it', !!(await waitFor(async () => !(await guard.$('.leave-warning')), 3000)));
  await feed(guard, 121000, { people: 1, eyesClosed: true });
  check('falling asleep again warns again', !!(await waitFor(() => guard.$('.leave-warning'), 3000)));
  const left = await waitFor(() => guard.evaluate(() => !document.getElementById('lobby').hidden), 75000, 1000);
  check('a minute later the room is left', !!left);
} catch (err) {
  console.log('test crashed:', err);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
