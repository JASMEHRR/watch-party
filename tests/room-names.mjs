// Custom room names: the optional name on the lobby card, the link it makes, and old links still working.
// Usage: node tests/room-names.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
/** join() without loading the page again (the lobby is already open and filled in). */
async function joinHere(page, name) {
  await page.fill('#name-input', name);
  await page.uncheck('#cam-check');
  await page.uncheck('#mic-check');
  await page.click('#lobby-btn');
  await page.waitForSelector('#app:not([hidden])');
}
const browser = await launch();
try {
  const cap = await person(browser, 'cap');
  await cap.goto(siteUrl);
  await cap.waitForSelector('#room-name-input');
  check('the lobby has an optional room name', await cap.$eval('#room-name-field', (e) => !e.hidden && !document.getElementById('room-name-input').required));
  await cap.fill('#room-name-input', 'Movie Night!');
  const note = await cap.$eval('#room-name-note', (e) => e.textContent);
  check('it previews the link', /#room=movie-night-xxx/.test(note), note);
  await cap.screenshot({ path: 'E:/imp/scratch/watch-party/room-name-lobby.png' });
  await cap.setViewportSize({ width: 390, height: 844 });
  await cap.screenshot({ path: 'E:/imp/scratch/watch-party/room-name-phone.png' });
  await cap.setViewportSize({ width: 1280, height: 800 });
  await joinHere(cap, 'Cap');
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  const id = new URL(cap.url()).hash;
  check('the link is the name plus 3 random characters', /^#room=movie-night-[a-z0-9]{3}$/.test(id), id);
  const status = await cap.$eval('#status', (e) => e.textContent);
  check('the room shows its name', /^movie night · /.test(status), status);

  const friend = await person(browser, 'friend', { pro: false });
  await friend.goto(cap.url());
  await friend.waitForSelector('#lobby-title');
  const invited = await friend.$eval('#lobby-title', (e) => e.textContent);
  check('the invite names the room', invited === "You're invited to movie night", invited);
  check('someone invited is not asked for a room name', await friend.$eval('#room-name-field', (e) => e.hidden));
  await joinHere(friend, 'Sam');
  check('a friend joins the named room', !!(await waitFor(() => cap.$$eval('.tile', (t) => t.length === 2), 30000)));

  // An old random link still works, and leaving the name empty still makes a random one
  const old = await person(browser, 'old');
  await join(old, 'Old', `${siteUrl}#room=abcdefgh23456789`, { cam: false, mic: false });
  const oldOk = await waitFor(() => old.$eval('#status', (e) => (e.textContent.includes('captain') ? e.textContent : null)), 30000);
  check('an old link still works', !!oldOk && new URL(old.url()).hash === '#room=abcdefgh23456789', old.url());
  const plain = await person(browser, 'plain');
  await join(plain, 'Plain', siteUrl, { cam: false, mic: false });
  await waitFor(() => plain.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  check('no name still makes a random link', /^#room=[a-z0-9]{14}$/.test(new URL(plain.url()).hash), new URL(plain.url()).hash);
  // A name with nothing usable falls back to random
  const odd = await person(browser, 'odd');
  await odd.goto(siteUrl);
  await odd.fill('#room-name-input', '!!!');
  check('a name with no letters says so', /letters or numbers/.test(await odd.$eval('#room-name-note', (e) => e.textContent)));
} catch (e) {
  console.log('test crashed:', e.message.split('\n')[0]);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
