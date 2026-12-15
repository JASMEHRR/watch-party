// Anyone can present a movie: a friend picks a file, it is sent ahead to the captain, and the friend can
// play it even when only the captain controls playback. The captain can switch "Everyone can add movies" off.
//   node tests/present.mjs [siteUrl] [videoPath]
import { launch, person, join, sleep, waitFor, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const videoPath = process.argv[3] || 'E:/imp/scratch/watch-party/test.mp4';
const { check, state } = makeChecker();
const browser = await launch();
/** Flips a switch the way a click does: new value, then the change event. */
const flip = (p, id, on) => p.evaluate(([i, v]) => {
  const el = document.getElementById(i);
  el.checked = v;
  el.dispatchEvent(new Event('change', { bubbles: true }));
}, [id, on]);
const toasts = (p) => p.$$eval('.toast', (t) => t.map((x) => x.textContent).join(' | '));
try {
  const cap = await person(browser, 'cap');
  await join(cap, 'Cap', siteUrl, { cam: false, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('captain')));
  const friend = await person(browser, 'friend', { pro: false });
  await join(friend, 'Sam', cap.url(), { cam: false, mic: false });
  await waitFor(() => cap.$$eval('.tile', (t) => t.length === 2), 30000);

  check('the friend can add a movie by default', await friend.evaluate(() => !document.querySelector('.add-options').hidden && document.getElementById('waiting-note').hidden));

  // Captain keeps playback to themselves; the friend presents a file anyway
  await flip(cap, 'everyone-check', false);
  await sleep(800);
  await friend.setInputFiles('#file-input', videoPath);
  const capHas = await waitFor(() => cap.evaluate(() => window.opiMedia().ready >= 2 && document.getElementById('movie-name').textContent.length > 0), 60000);
  check("the friend's movie reaches the captain", !!capHas, capHas ? '' : await toasts(friend));
  check('it is marked as theirs', await friend.evaluate(() => !document.getElementById('mc-play').hidden));

  await friend.evaluate(() => document.getElementById('mc-play').click());
  const playing = await waitFor(() => cap.evaluate(() => !!window.opiMedia().room?.playing && !window.opiMedia().paused), 20000);
  check('the friend plays their own movie for everyone, even with captain-only control', !!playing, playing ? '' : await toasts(friend));
  await friend.evaluate(() => document.getElementById('mc-play').click());
  await waitFor(() => cap.evaluate(() => window.opiMedia().room?.playing === false), 10000);

  // Captain turns the switch off: the friend is told and can no longer add
  await flip(cap, 'everyone-adds-check', false);
  const told = await waitFor(() => friend.$$eval('.toast', (t) => t.some((x) => x.textContent.includes('Only the captain can add movies now'))), 10000);
  check('the friend is told when the captain turns it off', !!told);
  check('the friend loses the Change movie button', await friend.evaluate(() => document.getElementById('change-movie-btn')?.hidden !== false));
  // the add panel is closed while a movie is on, so send the link form directly
  await friend.evaluate(() => {
    document.getElementById('link-input').value = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';
    document.getElementById('link-form').requestSubmit();
  });
  const refused = await waitFor(() => friend.$$eval('.toast', (t) => t.some((x) => x.textContent.includes('Only the captain can add movies in this room'))), 10000);
  check('a link from the friend is refused', !!refused);

  // And on again
  await flip(cap, 'everyone-adds-check', true);
  check('the friend is told when it is back on', !!(await waitFor(() => friend.$$eval('.toast', (t) => t.some((x) => x.textContent.includes('lets everyone add movies'))), 10000)));
} catch (e) {
  console.log('test crashed:', e.message.split('\n')[0]);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
