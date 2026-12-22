// The TV home: one person opens it for the room and holds the remote, the rest see the same screen and highlight,
// apps open from it, games come back to it, it steps aside for a film, and the captain can take the remote.
// Usage: node tests/tvhome.mjs [siteUrl] [film.mp4]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/', film = 'E:/imp/scratch/watch-party/test.mp4'] = process.argv.slice(2);
const { check, state } = makeChecker();
const [b1, b2] = await Promise.all([launch(), launch()]);
const errors = [];
const shots = 'E:/imp/scratch/watch-party/shots';
const up = (p) => p.isVisible('#tv-home');
const label = (p) => p.$eval('.tvh-label', (e) => e.textContent);
const press = (p, id) => p.evaluate((k) => document.getElementById(k).click(), id);
const stageShut = (p) => p.$eval('#stage-game', (e) => e.hidden);

try {
  const kai = await person(b1, 'Kai', { viewport: { width: 1440, height: 860 } });
  const mei = await person(b2, 'Mei', { viewport: { width: 1280, height: 760 } });
  for (const p of [kai, mei]) p.on('pageerror', (e) => errors.push(e.message));
  await kai.addInitScript(() => {
    localStorage.setItem('opi-theme', 'voyage');
    localStorage.setItem('wp-sites', JSON.stringify([{ name: 'Lichess', url: 'https://lichess.org/' }]));
    window.opened = [];
    window.open = (u) => (window.opened.push(String(u)), null);
  });
  await join(kai, 'Kai', siteUrl);
  await waitFor(() => kai.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  await join(mei, 'Mei', kai.url());
  await waitFor(() => kai.$eval('#status', (e) => e.textContent.includes('2 aboard')), 30000);

  await press(kai, 'home-btn');
  check('it opens for the one who asked', !!(await waitFor(() => up(kai), 6000)));
  check('and on the other screen too', !!(await waitFor(() => up(mei), 6000)));
  await sleep(700);
  check('the first app is chosen', (await label(kai)) === 'YouTube');
  check('the viewer is told who has the remote', (await mei.$eval('.tvh-remote', (e) => e.textContent)) === 'Kai has the remote');
  await kai.keyboard.press('ArrowRight');
  await kai.keyboard.press('ArrowRight');
  check('arrow keys move the highlight', (await label(kai)) === 'Stremio');
  check('and it moves on the other screen', !!(await waitFor(async () => (await label(mei)) === 'Stremio', 5000)));
  await kai.keyboard.press('End');
  check('saved sites are apps too', (await label(kai)) === 'Lichess');
  check('and the viewer sees them by name', !!(await waitFor(async () => (await label(mei)) === 'Lichess', 5000)));
  await kai.evaluate(() => document.getElementById('toasts')?.replaceChildren());
  await sleep(500);
  await Promise.all([kai.screenshot({ path: `${shots}/tvhome-kai.png` }), mei.screenshot({ path: `${shots}/tvhome-mei.png` })]);

  await mei.locator('.tvh-tile').nth(5).click();
  await sleep(500);
  check('the viewer cannot open an app for everyone', (await up(kai)) && (await up(mei)));

  const scene = (p) => p.evaluate(() => document.querySelector('#tv-home canvas').toDataURL('image/jpeg', 0.2).length);
  const before = await scene(mei);
  await kai.locator('.tvh-tile[aria-label="Change the view"]').click();
  check('changing the view changes it for both', !!(await waitFor(async () => Math.abs((await scene(mei)) - before) > before * 0.04, 5000)));

  await kai.locator('.tvh-tile[aria-label="Stremio"]').click();
  await sleep(300);
  check('Stremio opens in its own tab with the share offer', (await kai.evaluate(() => window.opened.includes('https://web.stremio.com/'))) && (await kai.isVisible('#share-offer')));
  await press(kai, 'share-offer-x');

  await kai.locator('.tvh-tile[aria-label="YouTube"]').click();
  check('YouTube opens the search', !!(await waitFor(() => kai.isVisible('#browse-sheet'), 4000)));
  await kai.keyboard.press('Escape');
  await sleep(300);

  await kai.locator('.tvh-tile[aria-label="Eight Ball"]').click();
  check('a game opens for both', !!(await waitFor(async () => (await kai.isVisible('#stage-game-frame')) && (await mei.isVisible('#stage-game-frame')), 8000)));
  await press(kai, 'stage-game-close');
  check('closing it goes back to the TV home', !!(await waitFor(async () => (await up(kai)) && (await up(mei)), 8000)));

  await mei.evaluate(() => document.getElementById('more-menu').open = false);
  await kai.setInputFiles('#file-input', film);
  check('starting a film puts the home away for both', !!(await waitFor(async () => (await stageShut(kai)) && (await stageShut(mei)), 20000)));
  await kai.evaluate(() => document.getElementById('player').pause());
  await sleep(1200);

  await press(mei, 'home-btn');
  check('someone else can open it', !!(await waitFor(() => up(kai), 8000)));
  check('then they have the remote', (await kai.$eval('.tvh-remote', (e) => e.textContent)) === 'Mei has the remote');
  await press(kai, 'home-btn');
  check('and the captain can take it', !!(await waitFor(async () => (await mei.$eval('.tvh-remote', (e) => e.textContent)) === 'Kai has the remote', 8000)));
  await mei.setViewportSize({ width: 390, height: 800 });
  await sleep(900);
  await mei.screenshot({ path: `${shots}/tvhome-phone.png` });
  check('on a phone it stays inside the screen', await mei.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.tvh-rail').getBoundingClientRect().right <= innerWidth));
  await press(kai, 'stage-game-close');
  check('closing it closes it for everyone', !!(await waitFor(async () => (await stageShut(kai)) && (await stageShut(mei)), 8000)));
  check('no page errors', !errors.length, errors.join(' | '));
} catch (e) {
  check('no crash', false, e.message);
} finally {
  await Promise.all([b1.close(), b2.close()]);
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
