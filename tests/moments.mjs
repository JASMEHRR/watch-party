// Ready check with the 3 2 1 countdown, moments on the timeline, and the reaction timeline.
// Usage: node tests/moments.mjs <siteUrl> <videoPath>
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/', videoPath] = process.argv.slice(2);
if (!videoPath) {
  console.log('Usage: node tests/moments.mjs <siteUrl> <videoPath>');
  process.exit(2);
}
const { check, state } = makeChecker();
const browser = await launch();
const shown = (p, id) => p.evaluate((i) => !document.getElementById(i).hidden, id);
const playing = (p) => p.$eval('#player', (v) => !v.paused);
const chat = (p) => p.$$eval('#messages .system', (m) => m.map((x) => x.textContent).join(' | '));

try {
  // ----- Without Pro the ready check is locked -----
  const free = await person(browser, 'free', { pro: false });
  await join(free, 'Free', siteUrl, { cam: false, mic: false });
  await waitFor(() => free.$eval('#status', (e) => e.textContent.includes('captain')));
  await free.setInputFiles('#file-input', videoPath);
  await waitFor(() => free.$eval('#player', (v) => v.readyState >= 2), 30000);
  await waitFor(() => shown(free, 'ready-check-btn'), 5000);
  await free.click('#ready-check-btn');
  check('the ready check needs Pro', await free.evaluate(() => document.getElementById('pro-sheet').open));
  await free.context().close();

  // ----- A Pro captain and a friend -----
  const cap = await person(browser, 'cap');
  await join(cap, 'Cap', siteUrl, { cam: false, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('captain')));
  const friend = await person(browser, 'friend', { pro: false });
  await join(friend, 'Friend', cap.url(), { cam: false, mic: false });
  await waitFor(async () => (await cap.$$('.tile')).length === 2 && (await friend.$$('.tile')).length === 2, 30000);
  await cap.setInputFiles('#file-input', videoPath);
  const has = await waitFor(() => friend.$eval('#movie-sub', (e) => e.textContent.includes('Saved on this device')), 60000);
  check('the friend has the movie', !!has);

  // Ready check
  check('the captain sees Ready check', !!(await waitFor(() => shown(cap, 'ready-check-btn'), 5000)));
  check('the friend does not', !(await shown(friend, 'ready-check-btn')));
  await cap.click('#ready-check-btn');
  const asked = await waitFor(async () => (await shown(friend, 'ready-card')) && (await friend.$eval('#ready-count', (e) => e.textContent)), 8000);
  check('everyone is asked if they are ready', !!asked && asked.includes('1 of 2 ready') && asked.includes('waiting for Friend'), asked ?? '');
  check('the captain counts as ready', (await cap.$eval('#ready-title', (e) => e.textContent)) === "You're ready");
  // Cancel, then again
  await cap.click('#ready-cancel-btn');
  check('the captain can cancel it', !!(await waitFor(async () => !(await shown(friend, 'ready-card')), 8000)));
  await waitFor(() => shown(cap, 'ready-check-btn'), 5000);
  await cap.click('#ready-check-btn');
  await waitFor(() => shown(friend, 'ready-card'), 8000);
  await friend.click('#ready-btn');
  const counting = await waitFor(async () => (await shown(friend, 'count-big')) && (await shown(cap, 'count-big')), 6000, 100);
  check('once everyone is ready, a 3 2 1 countdown shows for everyone', !!counting);
  check('the movie has not started during the countdown', !(await playing(cap)));
  const started = await waitFor(async () => (await playing(cap)) && (await playing(friend)), 12000);
  check('after the countdown the movie plays for everyone', !!started);
  check('the card and the numbers go away', !(await shown(friend, 'ready-card')) && !(await shown(friend, 'count-big')));

  // Moments
  await sleep(2500);
  await friend.evaluate(() => document.activeElement?.blur());
  await friend.keyboard.press('b');
  const told = await waitFor(async () => (await chat(cap)).includes('Friend marked a moment at'), 8000);
  check('B marks a moment and the chat says so', !!told, (await chat(cap)).slice(-200));
  await friend.keyboard.press('b');
  await sleep(800);
  check('marking the same moment twice is refused', (await friend.$$('#timeline-track .timeline-mark')).length === 1);
  const dots = await waitFor(async () => (await cap.$$('#timeline-track .timeline-mark')).length === 1, 5000);
  check('the moment shows on the timeline', !!dots);
  const markAt = await cap.$eval('#timeline-track .timeline-mark', (b) => b.title);
  await cap.$eval('#player', (v) => v.pause());
  await cap.$eval('#player', (v) => (v.currentTime = Math.min(v.duration - 1, 20)));
  await sleep(500);
  await cap.click('#timeline-track .timeline-mark');
  const t = await cap.$eval('#player', (v) => v.currentTime);
  check('clicking it jumps there (a few seconds early)', t < 5, `${markAt} then ${t}`);

  // Reaction timeline (the room has Pro through the captain)
  await cap.$eval('#player', (v) => v.play());
  await sleep(1500);
  await cap.evaluate(() => document.activeElement?.blur());
  for (const k of ['1', '2', '2']) {
    await cap.keyboard.press(k);
    await sleep(200);
  }
  const heat = await waitFor(async () => (await shown(friend, 'timeline-heat')) && (await friend.$$eval('#timeline-heat span', (s) => s.some((x) => x.style.height !== '0px' && x.style.height !== '0'))), 8000);
  check('reactions build the timeline for others too', !!heat);
  check('and for the sender', await shown(cap, 'timeline-heat'));
} catch (err) {
  console.log('test crashed:', err);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
