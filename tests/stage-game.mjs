// Games on the big screen: opening one puts it on everyone's screen like a screen share, with the cameras in a
// column beside it and no window on top. The opener or the captain closes it for everyone, others only hide it,
// it never covers a film that is playing, and it fits a phone.
// Usage: node tests/stage-game.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browser = await launch();
const shots = 'E:/imp/scratch/watch-party/shots';
const status = (p) => p.$eval('#status', (e) => e.textContent).catch(() => '');
const src = (p) => p.getAttribute('#stage-game-frame', 'src');
const up = (p, g) => waitFor(async () => (await p.isVisible('#stage-game')) && (await src(p)) === g, 15000);
const open = async (p, g) => {
  await p.evaluate(() => document.getElementById('games-btn').click());
  await p.click(`.game-card[data-game="${g}"]`);
};
const place = (p) =>
  p.evaluate(() => {
    const r = (e) => {
      const b = e.getBoundingClientRect();
      return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height };
    };
    return { game: r(document.getElementById('stage-game-frame')), tiles: [...document.querySelectorAll('#tiles .tile')].map(r), w: innerWidth, h: innerHeight };
  });

try {
  const ann = await person(browser, 'ann', { viewport: { width: 1366, height: 768 }, pro: false });
  const errors = [];
  ann.on('pageerror', (e) => errors.push(e.message));
  await join(ann, 'Ann', siteUrl);
  await waitFor(() => status(ann).then((s) => s.includes('captain')), 30000);
  const [ben, cal] = await Promise.all([person(browser, 'ben', { viewport: { width: 1366, height: 768 }, pro: false }), person(browser, 'cal', { viewport: { width: 390, height: 844 }, pro: false })]);
  await Promise.all([join(ben, 'Ben', ann.url()), join(cal, 'Cal', ann.url())]);
  await waitFor(() => status(ann).then((s) => s.includes('3 aboard')), 40000);
  const layoutBefore = await ben.getAttribute('#app', 'data-layout');

  await open(ben, 'pool.html');
  check('the game goes on the big screen of whoever opened it', !!(await up(ben, 'pool.html')));
  check('no window is left on top', !(await ben.$('dialog[open]')));
  check('everyone else gets it too', !!(await up(ann, 'pool.html')) && !!(await up(cal, 'pool.html')));
  await waitFor(async () => (await place(ann)).tiles.length === 3, 15000);
  await ann.waitForTimeout(1200);
  const a = await place(ann);
  check('the cameras sit beside the game, none over it', a.tiles.length === 3 && a.tiles.every((t) => t.l >= a.game.r - 1 && t.w > 150), JSON.stringify(a));
  check('the game gets most of the screen', a.game.w > a.w * 0.68 && a.game.h > a.h * 0.6, `${Math.round(a.game.w)}x${Math.round(a.game.h)}`);
  check('all the cameras fit without scrolling', a.tiles.every((t) => t.b <= a.h), JSON.stringify(a.tiles.map((t) => Math.round(t.b))));
  check('it says who opened it', (await ann.textContent('#stage-game-by')).includes('Ben'));
  await ann.screenshot({ path: `${shots}/stage-game.png` });
  await cal.waitForTimeout(500);
  await cal.screenshot({ path: `${shots}/stage-game-phone.png` });
  const c = await place(cal);
  check('on a phone the game spans the width with the cameras under it', c.game.w > 350 && c.tiles.every((t) => t.t >= c.game.b - 1) && c.tiles[0].t < c.h, JSON.stringify(c));

  check('someone who did not open it can only hide it', (await cal.textContent('#stage-game-close')) === 'Hide');
  await cal.click('#stage-game-close');
  check('hiding is just for them', !(await cal.isVisible('#stage-game')) && (await ann.isVisible('#stage-game')) && !(await src(cal)));
  await open(cal, 'pool.html');
  check('and they can come back to it', !!(await up(cal, 'pool.html')));

  check('the captain can close it for everyone', (await ann.textContent('#stage-game-close')) === 'Close for everyone');
  await ann.click('#stage-game-close');
  check('it goes from every screen and unloads', !!(await waitFor(async () => !(await src(ann)) && !(await src(ben)) && !(await src(cal)) && !(await ben.isVisible('#stage-game')), 10000)));
  check('your own layout comes back', (await ben.getAttribute('#app', 'data-layout')) === layoutBefore, await ben.getAttribute('#app', 'data-layout'));

  // A film is playing: the game waits for a yes.
  await ann.setInputFiles('#file-input', process.env.CLIP || 'tests/media/clip.mp4');
  await waitFor(() => ann.$eval('#player', (v) => v.readyState > 1), 20000);
  await ann.evaluate(() => document.getElementById('mc-play').click());
  await waitFor(() => ann.$eval('#player', (v) => !v.paused), 15000);
  await open(ben, 'play.html');
  const toast = ann.locator('.toast.has-action');
  await toast.waitFor({ timeout: 15000 });
  check('a film that is playing is not covered', !(await ann.isVisible('#stage-game')) && (await toast.textContent()).includes('Ben opened Pinch Shot'));
  await toast.locator('button').click();
  check('Open brings the game up', !!(await up(ann, 'play.html')));
  check('no page errors', !errors.length, errors.join(' | '));
} catch (e) {
  check('no crash', false, e.message);
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
