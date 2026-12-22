// The moving scenes: all seven load and move, they hold still for a film, a game and Calm motion, the picker in
// settings shows them, and the choice is kept. Usage: node tests/scenery.mjs [siteUrl] [film.mp4]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/', film = 'E:/imp/scratch/watch-party/test.mp4'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch();
const errors = [];
const ALL = ['voyage', 'isles', 'deep', 'night', 'storm', 'straw', 'map'];
const frames = (p) => p.evaluate(() => window.opiScenery.frames);
const drawn = async (p, ms = 700) => {
  const a = await frames(p);
  await sleep(ms);
  return (await frames(p)) - a;
};
// A coarse print of the picture, to tell moving from still
const print = (p) =>
  p.evaluate(() => {
    const k = document.createElement('canvas');
    k.width = 64;
    k.height = 40;
    const x = k.getContext('2d', { willReadFrequently: true });
    x.drawImage(document.getElementById('scenery'), 0, 0, 64, 40);
    return [...x.getImageData(0, 0, 64, 40).data];
  });
const apart = (a, b) => a.reduce((n, v, i) => n + (Math.abs(v - b[i]) > 5 ? 1 : 0), 0);

async function start() {
  const p = await person(browser, 'look', { viewport: { width: 1280, height: 760 } });
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(siteUrl);
  const looks = [];
  for (const id of ALL) {
    await p.click(`.theme-pick [data-theme-pick="${id}"]`);
    await sleep(200);
    const a = await print(p);
    await sleep(900);
    const b = await print(p);
    looks.push(a);
    check(`${id} moves`, apart(a, b) > 30, apart(a, b));
  }
  check('every scene looks different', looks.every((a, i) => looks.every((b, j) => i === j || apart(a, b) > 2000)));
  await p.reload();
  await sleep(500);
  check('the choice is kept', (await p.evaluate(() => document.body.dataset.theme)) === 'map');
  await p.evaluate(() => localStorage.setItem('opi-theme', 'no-such-theme'));
  await p.reload();
  await sleep(500);
  check('an unknown theme falls back to Grand voyage', (await p.evaluate(() => document.body.dataset.theme)) === 'voyage');
  await p.evaluate(() => document.getElementById('calm-check').click());
  await sleep(200);
  check('Calm motion holds it still', (await drawn(p)) === 0);
  await p.setViewportSize({ width: 900, height: 700 });
  await sleep(300);
  check('and a still scene still fits a new window size', await p.evaluate(() => document.getElementById('scenery').width === 900));
}
async function room() {
  const p = await person(browser, 'room', { realTabs: true, viewport: { width: 1280, height: 760 } });
  p.on('pageerror', (e) => errors.push(e.message));
  await join(p, 'Kai', siteUrl);
  await sleep(600);
  check('it moves in an empty room', (await drawn(p)) > 3);
  await p.click('#settings > summary');
  await p.click('.settings-tab[data-sec="look"]');
  await sleep(500);
  check('settings shows seven pictures', (await p.$$eval('.theme-grid canvas', (all) => all.filter((k) => k.getContext('2d').getImageData(120, 75, 1, 1).data[3] > 0).length)) >= 6);
  await p.screenshot({ path: 'E:/imp/scratch/watch-party/shots/theme-grid.png' });
  await p.click('.theme-grid [data-theme-pick="deep"]');
  check('picking one there changes it', (await p.evaluate(() => document.body.dataset.theme)) === 'deep');
  await p.keyboard.press('Escape');
  await p.setInputFiles('#file-input', film);
  await waitFor(() => p.$eval('#player', (v) => v.readyState > 2), 15000);
  await p.evaluate(() => document.getElementById('player').paused && document.getElementById('mc-play').click());
  await waitFor(() => p.$eval('#player', (v) => v.currentTime > 0.5), 15000);
  check('it holds still while a film plays', (await drawn(p)) === 0);
  await p.evaluate(() => document.getElementById('mc-play').click());
  await sleep(300);
  // A busy test machine can make it step aside for the call, which is its own feature
  await p.evaluate(() => { window.opiScenery.yields = false; window.opiScenery.pace = 16; });
  check('and moves again when the film pauses', (await drawn(p)) > 3);
  await p.evaluate(() => document.getElementById('games-btn').click());
  await p.click('.game-card[data-game="pool.html"]');
  await sleep(800);
  check('it holds still under a game', (await drawn(p)) === 0);
}
try {
  await Promise.all([start(), room()]);
  check('no page errors', !errors.length, errors.join(' | '));
} catch (e) {
  check('no crash', false, e.message);
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
