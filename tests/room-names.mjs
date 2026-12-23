// Room names and looking in: the captain names the room, everyone sees the name, someone opening the link sees
// who is inside before joining (without counting as aboard), and the start page lists rooms by name, pinned first.
// node tests/room-names.mjs [site]
import { launch, person, join, waitFor, makeChecker, openPeople, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch();
try {
  const cap = await person(browser, 'cap');
  await join(cap, 'Cap', siteUrl, { cam: false, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('you are the captain')), 30000);
  const roomUrl = cap.url();
  const friend = await person(browser, 'friend');
  await join(friend, 'Zoro', roomUrl, { cam: false, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('2 ')), 30000);
  const before = await cap.$eval('#status', (e) => e.textContent);
  check('an unnamed room gets a two-word name', /^[A-Z][a-z]+ [A-Z][a-z]+ ·/.test(before), before);

  await openPeople(cap);
  await cap.fill('#captain-room-name', 'Friday One Piece night');
  await cap.press('#captain-room-name', 'Enter');
  await cap.click('#people-close').catch(() => undefined);
  const named = await waitFor(() => friend.$eval('#status', (e) => e.textContent.startsWith('Friday One Piece night') && e.textContent), 15000);
  check('the name reaches everyone', !!named, String(named));

  const look = await person(browser, 'look');
  await look.goto(roomUrl);
  const seen = await waitFor(() => look.$eval('#peek-line', (e) => (/2 inside/.test(e.textContent) ? e.textContent : '')), 30000).catch(() => null); // they show one by one, as each is reached
  check('the invite page says who is inside', /2 inside/.test(seen || ''), seen);
  const chips = await look.$$eval('#peek-people li', (els) => els.map((e) => e.textContent));
  check('it names them', chips.some((t) => t.includes('Cap')) && chips.some((t) => t.includes('Zoro')), chips.join(', '));
  check('the invite title uses the room name', (await look.textContent('#lobby-title')).includes('Friday One Piece night'));
  const count = await cap.$eval('#status', (e) => e.textContent);
  check('looking in does not count as aboard', !/3 /.test(count), count);
  check('someone looking in is not a tile or a name in the room', (await cap.$$('.tile')).length === 2 && (await cap.$$('#people-list .person')).length === 2);

  // Pressing buttons while the room is still connecting
  const errors = [];
  look.on('pageerror', (e) => errors.push(e.message));
  await look.fill('#name-input', 'Early');
  await look.evaluate(() => {
    document.getElementById('lobby-form').requestSubmit();
    for (const id of ['hand-btn', 'mic-btn', 'viz-btn']) document.getElementById(id).click();
  });
  check('buttons pressed while connecting do no harm', !!(await waitFor(() => cap.$$eval('.tile', (t) => t.length === 3), 30000)) && !errors.length, errors.join(' | '));
  await look.close();

  await cap.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await cap.goto(siteUrl);
  await sleep(500);
  const title = await cap.$eval('#recent-list .recent-title', (e) => e.textContent).catch(() => '');
  check('the start page lists the room by name, not by who was in it', title === 'Friday One Piece night', title);
  await cap.click('#recent-list .recent-pin');
  await sleep(200);
  check('pinning puts it under Pinned rooms', (await cap.$eval('#pinned-head', (e) => !e.hidden)) && (await cap.$$('#pinned-list li')).length === 1);
  await cap.screenshot({ path: 'E:/imp/scratch/watch-party/shots/lobby-rooms.png' });
} catch (err) {
  check('no crash', false, String(err?.message ?? err).slice(0, 300));
} finally {
  await browser.close();
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
