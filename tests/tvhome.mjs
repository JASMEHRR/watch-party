// The TV home is the real Glass Home in a frame: one person opens it for the room and holds the remote, the rest see the
// same screens and highlight, apps open from it, games come back to it, it steps aside for a film, and the captain can
// take the remote.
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
const DOCK = '["YouTube","Free films","Stremio","A film from here","Music","Eight Ball","Pinch Shot","More games","An app or window","Send to a real TV","Lichess"]';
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
  check('the first app is chosen', (await label(kai)) === 'YouTube');
  check('the viewer is told who has the remote', !!(await waitFor(async () => (await who(mei)) === 'Kai has the remote', 5000)));
  await kai.keyboard.press('ArrowRight');
  await kai.keyboard.press('ArrowRight');
  check('arrow keys move the highlight', (await label(kai)) === 'Stremio');
  check('and it moves on the other screen', !!(await waitFor(async () => (await label(mei)) === 'Stremio', 5000)));
  await app(kai, 'Lichess').hover();
  check('pointing at a saved site chooses it', !!(await waitFor(async () => (await label(kai)) === 'Lichess', 3000)));
  check('and the viewer sees it by name', !!(await waitFor(async () => (await label(mei)) === 'Lichess', 5000)));
  await kai.evaluate(() => document.getElementById('toasts')?.replaceChildren());
  await sleep(500);
  await Promise.all([kai.screenshot({ path: `${shots}/tvhome-kai.png` }), mei.screenshot({ path: `${shots}/tvhome-mei.png` })]);

  await app(mei, 'Eight Ball').click();
  await sleep(500);
  check('the viewer cannot open an app for everyone', (await up(kai)) && (await up(mei)) && (await label(mei)) === 'Lichess');

  // The other screens
  await glass(kai).click('#ccBtn');
  check('the Command Center opens for both', !!(await waitFor(async () => (await screen(kai)) === 'command' && (await screen(mei)) === 'command', 5000)));
  await kai.keyboard.press('ArrowDown');
  check('its chosen switch is the same for both', !!(await waitFor(async () => (await label(kai)) === 'Music' && (await label(mei)) === 'Music', 4000)));
  await glass(kai).click('#roomBack');
  check('Back closes it for both', !!(await waitFor(async () => (await screen(kai)) === 'home' && (await screen(mei)) === 'home', 5000)));
  await inside(kai, () => { GHS.setPref('scene', 'dawn'); GHS.applyScene(); });
  const scene = (p) => inside(p, () => /scene-(\w+)\.jpg/.exec(document.getElementById('homeBg').src)[1]);
  check('changing the scene changes it for both', !!(await waitFor(async () => (await scene(mei)) === 'dawn', 5000)));
  await inside(kai, () => UI.go('foryou'));
  const rows = await waitFor(() => inside(kai, () => GHS.F.items.length > 3), 15000);
  check('For You fills with things to watch', !!rows);
  await kai.keyboard.press('ArrowRight');
  await kai.keyboard.press('ArrowRight');
  const title = await label(kai);
  check('and the viewer is on the same title', !!title && !!(await waitFor(async () => (await screen(mei)) === 'foryou' && (await label(mei)) === title, 15000)), title);
  await kai.evaluate(() => document.getElementById('toasts')?.replaceChildren());
  await kai.screenshot({ path: `${shots}/tvhome-foryou.png` });
  await glass(kai).click('#fyPlay');
  await sleep(300);
  check('Open in Stremio opens that title', await kai.evaluate(() => window.opened.some((u) => /web\.stremio\.com\/#\/detail\/\w+\/[^/]+/.test(u))), await kai.evaluate(() => window.opened.join(' ')));
  await press(kai, 'share-offer-x');
  await inside(kai, () => { UI.home(); UI.go('jarvis'); });
  await glass(kai).fill('#jSay', 'find naruto on youtube');
  await glass(kai).press('#jSay', 'Enter');
  check('Jarvis searches YouTube when asked', !!(await waitFor(() => kai.$eval('#browse-sheet', (e) => e.open && document.getElementById('browse-input').value === 'naruto'), 8000)));
  await kai.evaluate(() => document.getElementById('browse-sheet').close());
  await inside(kai, () => UI.home());
  await sleep(300);

  await app(kai, 'Stremio').click();
  await sleep(300);
  check('Stremio opens in its own tab with the share offer', (await kai.evaluate(() => window.opened.includes('https://web.stremio.com/'))) && (await kai.isVisible('#share-offer')));
  await press(kai, 'share-offer-x');

  await app(kai, 'YouTube').click();
  check('YouTube opens the search', !!(await waitFor(() => kai.isVisible('#browse-sheet'), 4000)));
  await kai.evaluate(() => document.getElementById('browse-sheet').close());
  await sleep(300);
  await ready(kai);

  await app(kai, 'Eight Ball').click();
  check('a game opens for both', !!(await waitFor(async () => (await kai.isVisible('#stage-game-frame')) && (await mei.isVisible('#stage-game-frame')), 8000)));
  await press(kai, 'stage-game-close');
  check('closing it goes back to the TV home', !!(await waitFor(async () => (await up(kai)) && (await up(mei)), 8000)));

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
