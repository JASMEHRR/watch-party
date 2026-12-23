// Captain tools: lock everyone's layout, switch the layout when the movie starts,
// mute one person just for yourself, and mute everyone.
// Usage: node tests/captain.mjs <siteUrl> <videoPath>
import { launch, person, join, waitFor, makeChecker, sleep, openPeople } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/', videoPath] = process.argv.slice(2);
if (!videoPath) {
  console.log('Usage: node tests/captain.mjs <siteUrl> <videoPath>');
  process.exit(2);
}
const { check, state } = makeChecker();
const browser = await launch();
const sheetOpen = (p) => p.evaluate(() => document.getElementById('pro-sheet').open);
const layoutOf = (p) => p.evaluate(() => document.getElementById('app').dataset.layout);
const menuLocked = (p) => p.$eval('#layout-select', (s) => s.disabled);
const toasts = (p) => p.$$eval('.toast', (t) => t.map((x) => x.textContent).join(' | '));
const openSettings = (p) => p.evaluate(() => (document.getElementById('settings').open = true));
const closeSettings = (p) => p.evaluate(() => (document.getElementById('settings').open = false));
const micOff = (p) => p.evaluate(() => document.getElementById('mic-btn').classList.contains('off'));
// Whether someone's call sound is muted on this page, found by the name on their tile.
const tileMuted = (p, name) =>
  p.$$eval(
    '.tile',
    (tiles, who) => tiles.find((t) => t.querySelector('.label')?.textContent.includes(who))?.querySelector('video')?.muted ?? null,
    name,
  );
const hushButton = (p, name) => p.locator('#people-list .person', { hasText: name }).locator('.hush');

try {
  // ----- Without Pro, both layout tools are locked -----
  const free = await person(browser, 'free', { pro: false });
  await join(free, 'Free', siteUrl, { cam: false, mic: false });
  await waitFor(() => free.$eval('#status', (e) => e.textContent.includes('captain')));
  await openPeople(free);
  check('the captain sees the captain settings', await free.isVisible('#lock-check'));
  await free.click('#lock-check');
  check('locking the layout needs Pro', (await sheetOpen(free)) && !(await free.isChecked('#lock-check')));
  await free.evaluate(() => document.getElementById('pro-sheet').close());
  await openSettings(free);
  check('when the movie starts, the layout stays as it is by default', (await free.$eval('#onplay-select', (e) => e.value)) === 'off');
  await free.selectOption('#onplay-select', 'split');
  check(
    'switching to a Pro layout when the movie starts needs Pro',
    (await sheetOpen(free)) && (await free.$eval('#onplay-select', (e) => e.value)) === 'off',
  );
  await free.context().close();

  // ----- A Pro captain and two friends -----
  const cap = await person(browser, 'cap');
  await join(cap, 'Cap', siteUrl, { cam: false, mic: true });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('captain')));
  const roomUrl = cap.url();
  const asha = await person(browser, 'asha', { pro: false });
  const bilal = await person(browser, 'bilal', { pro: false });
  await join(asha, 'Asha', roomUrl, { cam: false, mic: true });
  await join(bilal, 'Bilal', roomUrl, { cam: false, mic: true });
  const allIn = await waitFor(async () => {
    for (const p of [cap, asha, bilal]) {
      if ((await p.$$('.tile')).length < 3) return false;
      if (!(await p.evaluate(() => document.body.classList.contains('has-pro')))) return false;
    }
    return true;
  }, 40000);
  check('three people in a Pro room', !!allIn);
  check('friends do not get the captain settings', await asha.$eval('#captain-settings', (e) => e.hidden));

  await asha.selectOption('#layout-select', 'meet');
  await openSettings(asha);
  await asha.selectOption('#onplay-select', 'big');
  await closeSettings(asha);
  check('a friend picks their own layout', (await layoutOf(asha)) === 'meet');

  // Lock
  await openPeople(cap);
  await cap.click('#lock-check');
  await cap.click('#people-close');
  const locked = await waitFor(
    async () => (await layoutOf(asha)) === 'big' && (await menuLocked(asha)) && (await layoutOf(bilal)) === 'big',
    10000,
  );
  check('the captain locks everyone to their layout', !!locked, `${await layoutOf(asha)} locked=${await menuLocked(asha)}`);
  check('friends are told', (await toasts(asha)).includes("The captain set everyone's layout to Big screen"), await toasts(asha));
  check("the captain's own menu stays open", !(await menuLocked(cap)));
  await cap.selectOption('#layout-select', 'split');
  // Nothing plays yet, so the cameras fill the screen; the menu shows what starts with the film
  const menuSays = (p) => p.$eval('#layout-select', (s) => s.value);
  const followed = await waitFor(async () => (await menuSays(asha)) === 'split' && (await menuSays(bilal)) === 'split', 10000);
  check('everyone follows when the captain changes it', !!followed);
  await openPeople(cap);
  await cap.click('#lock-check');
  await cap.click('#people-close');
  const unlocked = await waitFor(
    async () => (await layoutOf(asha)) === 'meet' && !(await menuLocked(asha)) && (await layoutOf(bilal)) === 'big',
    10000,
  );
  check('turning it off gives everyone their own layout back', !!unlocked, `${await layoutOf(asha)} ${await layoutOf(bilal)}`);

  // The layout when the movie starts
  await openSettings(bilal);
  await bilal.selectOption('#onplay-select', 'off');
  await closeSettings(bilal);
  await bilal.selectOption('#layout-select', 'split');
  await cap.setInputFiles('#file-input', videoPath);
  await waitFor(() => asha.$eval('#movie-sub', (e) => e.textContent.includes('Saved on this device')), 60000);
  await cap.$eval('#player', (v) => v.play());
  const switched = await waitFor(async () => (await layoutOf(asha)) === 'big', 30000);
  check('when the movie starts, a friend who asked switches to Big screen', !!switched, `${await layoutOf(asha)}`);
  check('someone who chose Keep my layout keeps it', (await layoutOf(bilal)) === 'split');
  await asha.selectOption('#layout-select', 'meet');
  await cap.$eval('#player', (v) => v.pause());
  await sleep(1500);
  await cap.$eval('#player', (v) => v.play());
  await sleep(4000);
  check('only the first start switches it', (await layoutOf(asha)) === 'meet');
  await cap.$eval('#player', (v) => v.pause());

  // Mute for me
  check('no Mute for me on your own tile', (await asha.locator('#people-list .person.self .hush').count()) === 0);
  await openPeople(asha);
  await hushButton(asha, 'Cap').click();
  check('Mute for me silences them on your side only', (await tileMuted(asha, 'Cap')) === true && (await tileMuted(bilal, 'Cap')) === false);
  check('the button shows it is on', (await hushButton(asha, 'Cap').getAttribute('aria-pressed')) === 'true');
  await openPeople(asha);
  await hushButton(asha, 'Cap').click();
  check('pressing it again brings them back', (await tileMuted(asha, 'Cap')) === false);

  // Mute everyone
  check('the captain sees Mute everyone', await cap.$eval('#mute-all-btn', (b) => !b.hidden));
  check('friends do not', await asha.$eval('#mute-all-btn', (b) => b.hidden));
  await cap.evaluate(() => document.getElementById('mute-all-btn').click());
  const allMuted = await waitFor(async () => (await micOff(asha)) && (await micOff(bilal)), 10000);
  check("Mute everyone turns everyone's mic off", !!allMuted);
  check('they are told', (await toasts(bilal)).includes('The captain muted your mic'));
  check("the captain's own mic stays on", !(await micOff(cap)));
  check('the button hides once nobody has a mic on', !!(await waitFor(() => cap.$eval('#mute-all-btn', (b) => b.hidden), 10000)));
} catch (err) {
  console.log('test crashed:', err);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
