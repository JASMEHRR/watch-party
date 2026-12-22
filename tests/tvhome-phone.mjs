// The TV home, second half: it steps aside for a film, someone else can open it, the captain can take the remote, and a
// phone gets remote buttons under the picture. The screens and apps are in tvhome.mjs.
// Usage: node tests/tvhome.mjs [siteUrl] [film.mp4]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/', film = 'E:/imp/scratch/watch-party/test.mp4'] = process.argv.slice(2);
const { check, state } = makeChecker();
const [b1, b2] = await Promise.all([launch(), launch()]);
const errors = [];
const shots = 'E:/imp/scratch/watch-party/shots';
const up = (p) => p.isVisible('#tv-home');
/** Glass Home's own window inside a person's page. */
const glass = (p) => p.frames().find((f) => f.url().includes('/glass/'));
const inside = (p, fn, arg) => glass(p)?.evaluate(fn, arg).catch(() => null);
const ready = (p) => waitFor(() => inside(p, () => !!window.GHR), 15000);
const label = (p) => inside(p, () => GHR.chosen());
const screen = (p) => inside(p, () => GHS.top());
const who = (p) => inside(p, () => document.getElementById('roomWho').textContent);
const app = (p, name) => glass(p).locator('#dockTrack > *').nth(1 + JSON.parse(DOCK).indexOf(name));
const DOCK = '["YouTube","Free films","Stremio","A film from here","Music","Eight Ball","Pinch Shot","An app or window","Send to a real TV","Lichess"]';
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
  await ready(kai);
  await ready(mei);
  await sleep(500);
  await press(kai, 'stage-game-close');
  check('closing it closes it for both', !!(await waitFor(async () => (await stageShut(kai)) && (await stageShut(mei)), 8000)));
  await mei.evaluate(() => document.getElementById('more-menu').open = false);
  await kai.setInputFiles('#file-input', film);
  check('starting a film puts the home away for both', !!(await waitFor(async () => (await stageShut(kai)) && (await stageShut(mei)), 20000)));
  await kai.evaluate(() => document.getElementById('player').pause());
  await sleep(1200);

  await press(mei, 'home-btn');
  check('someone else can open it', !!(await waitFor(() => up(kai), 8000)));
  await ready(kai);
  check('then they have the remote', !!(await waitFor(async () => (await who(kai)) === 'Mei has the remote', 8000)));
  await press(kai, 'home-btn');
  check('and the captain can take it', !!(await waitFor(async () => (await who(mei)) === 'Kai has the remote', 8000)));
  await mei.setViewportSize({ width: 390, height: 800 });
  await sleep(900);
  await mei.screenshot({ path: `${shots}/tvhome-phone.png` });
  check('on a phone it stays inside the screen', await mei.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById('tv-home').getBoundingClientRect().right <= innerWidth));
  await press(mei, 'stage-game-close');
  await press(kai, 'stage-game-close');
  await waitFor(() => stageShut(kai), 5000);
  await press(mei, 'home-btn');
  await ready(mei);
  check('a phone with the remote gets buttons under the picture', !!(await waitFor(() => inside(mei, () => !document.getElementById('pad').hidden), 6000)));
  await glass(mei).click('#pad [data-k="right"]', { timeout: 5000 });
  check('and they work it', !!(await waitFor(async () => (await label(mei)) === 'Free films' && (await label(kai)) === 'Free films', 8000)));
  await sleep(500);
  await mei.screenshot({ path: `${shots}/tvhome-phone-remote.png` });
  check('no page errors', !errors.length, errors.join(' | '));
} catch (e) {
  check('no crash', false, e.message);
} finally {
  await Promise.all([b1.close(), b2.close()]);
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
