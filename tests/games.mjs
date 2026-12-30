// The Games panel: opens from the start page, the room's More menu and the effects menu, plays each game inside
// the site (no new tab), stops a game when you leave it, and fits a phone.
import { launch, person, join, waitFor, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browser = await launch();
const shots = 'E:/imp/scratch/watch-party/shots';
const frameHas = (p, sel) =>
  waitFor(async () => {
    const f = p.frame({ url: /\/(play|pool)\.html/ });
    return f && (await f.$(sel));
  }, 15000);

try {
  const p = await person(browser, 'host', { viewport: { width: 1280, height: 800 }, pro: false });
  let newTabs = 0;
  p.context().on('page', () => newTabs++);
  await p.goto(siteUrl);
  await p.click('#lobby-games-btn');
  check('Games opens from the start page', await p.isVisible('#games-sheet'));
  const cards = await p.$$eval('.game-card:not([hidden]) b', (e) => e.map((x) => x.textContent));
  check('it lists the games', cards.join() === 'Pinch Shot,Eight Ball,Sketch It,Land Grab,Glow Worms,Snakes and Ladders,Four in a Row,Memory,Sun and Moon,Box It,Lap Dash,Chess,Stock School', cards.join());
  check('the game pictures load', !!(await waitFor(() => p.$$eval('.game-card:not([hidden]) img', (imgs) => imgs.every((i) => i.complete && i.naturalWidth > 0)), 15000)));
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${shots}/games-list.png` });

  await p.click('.game-card[data-game="pool.html"]');
  const full = await p.$eval('#games-sheet', (e) => {
    const r = e.getBoundingClientRect();
    return r.left === 0 && r.top === 0 && r.width === innerWidth && r.height === innerHeight;
  });
  check('on the start page a game covers the whole page', full);
  check('Eight Ball plays there', !!(await frameHas(p, '#vs-computer')));
  check('the panel says which game', (await p.textContent('#games-title')) === 'Eight Ball');
  const f = p.frame({ url: /pool\.html/ });
  await f.click('#vs-computer');
  await p.waitForTimeout(600);
  await p.screenshot({ path: `${shots}/games-pool.png` });
  await p.click('#games-back');
  check('All games goes back to the list and unloads the game', (await p.isVisible('.games-list')) && !(await p.getAttribute('#games-frame', 'src')));
  await p.keyboard.press('Escape');
  check('Escape closes the panel', !(await p.isVisible('#games-sheet')));

  // In the room: from More.
  await join(p, 'Host', siteUrl);
  await p.click('#more-menu > summary');
  await p.click('#games-btn');
  check('Games opens from the More menu in the room', await p.isVisible('#games-sheet'));
  await p.click('.game-card[data-game="play.html"]');
  check('Pinch Shot plays on the big screen', !!(await frameHas(p, '#card-mouse')) && (await p.isVisible('#stage-game')));
  check('the list is out of the way', !(await p.isVisible('#games-sheet')));
  await p.click('#stage-game-close');
  check('closing it unloads the game', !!(await waitFor(async () => !(await p.getAttribute('#stage-game-frame', 'src')), 5000)));
  check('nothing opened in a new tab', newTabs === 0, String(newTabs));
  await p.keyboard.press('Escape');

  // Quicker than the room: the game is picked in the very moment the room shows, before it has connected
  const r = await person(browser, 'quick', { viewport: { width: 1280, height: 800 }, pro: false });
  await r.goto(siteUrl);
  await r.fill('#name-input', 'Quick');
  const early = await r.evaluate(async () => {
    document.getElementById('lobby-btn').click();
    while (document.getElementById('app').hidden) await new Promise((ok) => setTimeout(ok, 2));
    document.querySelector('.game-card[data-game="play.html"]').click();
    return document.getElementById('stage-game').hidden;
  });
  check('a game picked before the room has connected still opens on the big screen', !!(await waitFor(() => r.isVisible('#stage-game'), 15000)) && !(await r.isVisible('#games-sheet')) && early, `picked early: ${early}`);

  // Phone
  const q = await person(browser, 'phone', { viewport: { width: 390, height: 844 }, pro: false });
  await q.goto(siteUrl);
  // The theme icons, then the links in even rows of three, none past the card's edge
  const rows = await q.$$eval('.lobby-foot > .link-btn, .lobby-foot > a', (els) => {
    const card = document.querySelector('.lobby-foot').getBoundingClientRect();
    const tops = {};
    for (const e of els) {
      const r = e.getBoundingClientRect();
      tops[Math.round(r.top / 10)] = (tops[Math.round(r.top / 10)] ?? 0) + (r.left >= card.left - 1 && r.right <= card.right + 1 ? 1 : 100);
    }
    return Object.values(tops);
  });
  check('the start card footer stays tidy on a phone', rows.length === 2 && rows.every((n) => n === 3), JSON.stringify(rows));
  await q.screenshot({ path: `${shots}/games-phone-lobby.png` });
  await q.click('#lobby-games-btn');
  await q.screenshot({ path: `${shots}/games-phone-list.png` });
  await q.click('.game-card[data-game="pool.html"]');
  await frameHas(q, '#vs-computer');
  const box = await q.$eval('#games-frame', (e) => {
    const r = e.getBoundingClientRect();
    return r.width >= 340 && r.height >= 700 && r.right <= innerWidth;
  });
  check('a game fills the phone screen', box);
  await q.screenshot({ path: `${shots}/games-phone-pool.png` });
} catch (e) {
  check('no crash', false, e.message);
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
