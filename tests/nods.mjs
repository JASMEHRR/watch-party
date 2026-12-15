// The little nods: the hidden straw hat (tap the logo five times), the treasure word, and the captain lines.
// Usage: node tests/nods.mjs [siteUrl] [video]
import { launch, person, join, sleep, waitFor, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const video = process.argv[3] || 'E:/imp/scratch/watch-party/test.mp4';
const { check, state } = makeChecker();
const toasts = (p) => p.$$eval('.toast', (t) => t.map((x) => x.textContent).join(' / '));
const browser = await launch();
try {
  const cap = await person(browser, 'cap');
  await cap.goto(siteUrl);
  await cap.waitForSelector('#lobby:not([hidden])');
  for (let i = 0; i < 5; i++) await cap.click('#lobby .brand');
  check('five taps on the logo drop the hat in the lobby', !!(await waitFor(() => cap.$('.lobby-card .hat-drop'), 3000)));
  await cap.keyboard.type('treasure');
  await sleep(1200);
  await cap.screenshot({ path: 'E:/imp/scratch/watch-party/nods-hat.png' });
  check('typing treasure rains coins', !!(await waitFor(() => cap.$('.coin-rain i'), 2000)));
  check('and says so', /found the treasure/.test(await toasts(cap)));
  await cap.screenshot({ path: 'E:/imp/scratch/watch-party/nods-lobby.png' });

  await join(cap, 'Cap', siteUrl, { cam: false, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('captain')));
  const friend = await person(browser, 'friend', { pro: false });
  await join(friend, 'Sam', cap.url(), { cam: false, mic: false });
  await waitFor(() => cap.$$eval('.tile', (t) => t.length === 2), 30000);
  await sleep(1500);
  for (let i = 0; i < 5; i++) await cap.click('.topbar .brand');
  const onFriend = await waitFor(() => friend.evaluate(() => { const h = document.querySelector('.hat-drop'); const r = h?.getBoundingClientRect(); return r && r.width > 40 && r.top >= 0 && r.bottom <= innerHeight ? h.parentElement.id || h.parentElement.className : null; }), 5000);
  check('the friend sees the hat land where it can be seen', !!onFriend, onFriend || '');
  await sleep(1200);
  check('and is told who found it', /Cap found the straw hat/.test(await toasts(friend)), await toasts(friend));
  await friend.screenshot({ path: 'E:/imp/scratch/watch-party/nods-room.png' });
  await cap.keyboard.press('Escape');
  await cap.evaluate(() => document.activeElement?.blur());

  await cap.setInputFiles('#file-input', video);
  await waitFor(() => friend.$eval('#player', (v) => v.readyState >= 2), 60000);
  await cap.evaluate(() => { const v = document.getElementById('player'); v.currentTime = 0; });
  await cap.evaluate(() => document.getElementById('mc-play').click());
  const lines = ['Anchors up', 'Full sail ahead', 'All hands on deck', 'Casting off', 'Steady as she goes'];
  const castOff = await waitFor(() => friend.$eval('#messages', (e, l) => l.find((x) => e.textContent.includes(x)) ?? null, lines), 15000);
  check('a captain line greets the start of the movie', !!castOff, castOff || '');
  const capLine = await cap.$eval('#messages', (e, l) => l.find((x) => e.textContent.includes(x)) ?? null, lines);
  check('everyone gets the same line', capLine === castOff, `${capLine} / ${castOff}`);
} catch (e) {
  console.log('test crashed:', e.message.split('\n')[0]);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
