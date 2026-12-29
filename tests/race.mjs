// Lap Dash: every track can be driven, laps cannot be cheated, then the page: the keys, a race against the computer,
// the phone's buttons, and three people racing each other in a room.
// Usage: node tests/race.mjs [siteUrl]
import { launch, waitFor, makeChecker, sleep } from './helpers.mjs';
import { gameRoom } from './gameroom.mjs';
import { TRACKS, Track, Car, Driver, places, clock, STEP } from '../src/race-engine.ts';

const siteUrl = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const { check, state } = makeChecker();
/** The shortcut to the end of a race works only here, so on the live site those checks are left out. */
const local = new URL(siteUrl).hostname === 'localhost';
if (!local) console.log('Live site: the checks that need a finished race run locally only.');
const soon = (fn, ms = 8000) => waitFor(fn, ms, 50);

// ---- Driving
for (const look of TRACKS) {
  const t = new Track(look);
  const time = {};
  let off = 0;
  for (const level of ['easy', 'hard']) {
    const c = new Car(t);
    const d = new Driver(level, 0);
    while (!c.done && c.time < 200) {
      c.step(d.drive(c));
      if (c.onGrass) off++;
    }
    time[level] = c.done;
  }
  let close = Infinity;
  for (let i = 0; i < t.length; i += 2)
    for (let j = i + 50; j < t.length && t.length + i - j > 50; j += 2) close = Math.min(close, Math.hypot(t.line[i][0] - t.line[j][0], t.line[i][1] - t.line[j][1]));
  const fine = time.hard > 30 && time.easy > time.hard + 3 && time.easy < 100 && !off && close > look.width * 2;
  check(`${look.name} can be driven, hard is faster, and the road never touches itself`, fine, `${clock(time.easy)} and ${clock(time.hard)}`);
}
const bay = new Track(TRACKS[0]);
const flat = new Car(bay);
for (let i = 0; i < 30 / STEP; i++) flat.step({ gas: 1, steer: 0 });
check('only holding the gas does not finish a lap', flat.lap === 0);
const sly = new Car(bay);
for (let i = 0; i < 40 / STEP; i++) sly.step({ gas: i % 2400 < 1200 ? 1 : -1, steer: 0 });
check('going back and forth over the line counts no laps', sly.lap <= 0 && sly.best === 0);
const lost = new Car(bay);
lost.x += 4000;
lost.step({ gas: 0, steer: 0 });
check('far off the road puts you back on it', lost.off < 1);
const bend = new Car(bay);
for (let i = 0; i < 2 / STEP; i++) bend.step({ gas: 1, steer: 0 });
const before = bend.a;
for (let i = 0; i < 0.3 / STEP; i++) bend.step({ gas: 1, steer: 1 });
check('steering right turns right', bend.a > before + 0.1);
const order = places([
  { n: 1, done: 0, way: 90 },
  { n: 2, done: 50, way: 3 },
  { n: 3, done: 49, way: 2 },
  { n: 4, done: 0, way: 95 },
]);
check('the first one home wins, then whoever is further', order.map((x) => x.n).join('') === '3241');

// ---- The page
const browser = await launch();
const errors = [];
async function alone() {
  const p = await (await browser.newContext({ viewport: { width: 1100, height: 700 } })).newPage();
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(siteUrl + 'race.html');
  const s = () => p.evaluate(() => window.opiGame.state());
  await p.click('[data-track=dune]');
  await p.click('#vs-computer');
  await p.keyboard.down('ArrowUp');
  await sleep(600);
  check('nobody moves before Go', (await s()).speed === 0 && (await s()).wait > 0);
  await soon(async () => (await s()).speed > 120);
  check('the up arrow drives', (await s()).speed > 120 && (await s()).track === 'dune');
  check('the others drive as well', (await s()).others.length === 3 && (await s()).others.every((o) => o.way > -25));
  await p.keyboard.up('ArrowUp');
  await p.keyboard.press('KeyR');
  check('R stops the car on the road', !!(await soon(async () => (await s()).speed < 60, 2000)));
  if (!local) return;
  await p.evaluate(() => window.opiGame.hurry(120));
  check('three laps finish it', (await s()).done > 30 && (await s()).lap >= 3);
  await soon(() => p.isVisible('#card'));
  check('the card lists everyone', (await p.$$('#results li')).length === 4 && /won|came/.test(await p.textContent('#card-title')));
  await p.click('#alone');
  await sleep(200);
  const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('race-best')).dune);
  check('the clock alone has no other cars, and the best lap is kept', (await s()).others.length === 0 && kept > 5);
}
async function phone() {
  const p = await (await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true })).newPage();
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(siteUrl + 'race.html');
  await p.tap('#alone');
  const s = () => p.evaluate(() => window.opiGame.state());
  check('a phone gets buttons to drive with', await p.isVisible('[data-pad=gas]'));
  await soon(async () => (await s()).wait <= 0);
  const pad = await (await p.$('[data-pad=gas]')).boundingBox();
  await p.mouse.move(pad.x + 30, pad.y + 40);
  await p.mouse.down();
  check('and they work', !!(await soon(async () => (await s()).speed > 60, 4000)));
  await p.mouse.up();
}
async function room() {
  const r = gameRoom(browser, siteUrl, 'race.html');
  const ann = await r.sit('a', 'Ann');
  const ben = await r.sit('b', 'Ben');
  const cat = await r.sit('c', 'Cat');
  const other = async (who, name) => (await who.state()).others.find((o) => o.name === name);
  await ann.click('[data-track=city]');
  await ann.click('#vs-room');
  await soon(() => ben.sees('#join-room'));
  check('the invitation names the track', (await ben.text('#join-room')) === 'Join Ann: Night City');
  await ben.click('#join-room');
  await soon(() => ann.sees('#start-room'));
  await cat.click('#join-room');
  await soon(async () => (await ann.text('#start-room')) === 'Start with 3');
  check('the one who invited sees who is in', /Ben, Cat/.test(await ann.text('#card-text')));
  await ann.click('#start-room');
  await soon(async () => (await ben.state())?.mode === 'room' && (await cat.state())?.mode === 'room');
  check('everyone starts on the same track', (await ben.state()).track === 'city' && (await cat.state()).others.length === 2);
  await soon(async () => (await ann.state()).wait <= 0);
  await ann.page.bringToFront();
  await ann.f().evaluate(() => window.focus());
  await ann.page.keyboard.down('KeyW');
  await soon(async () => (await ann.state()).speed > 100);
  const seen = await soon(async () => {
    const x = await ann.state();
    const y = await other(ben, 'Ann');
    return Math.hypot(x.x - y.x, x.y - y.y) < 160 && y.way > -3;
  });
  check('my car moves on the other screens', !!seen);
  await ann.page.keyboard.up('KeyW');
  await cat.send({ t: 'at', id: 1, p: ['x', 1, 1, 1, 1, 1] });
  await r.leave(cat);
  check('someone who leaves is marked', !!(await soon(async () => (await other(ann, 'Cat')).gone)));
  errors.push(...r.errors);
  if (!local) return;
  await ben.f().evaluate(() => window.opiGame.hurry(120));
  check('Ann sees that Ben finished', !!(await soon(async () => (await other(ann, 'Ben')).done > 0)));
  await ann.f().evaluate(() => window.opiGame.hurry(120));
  await soon(async () => (await ann.sees('#results')) && (await ben.sees('#results')) && !/still/.test(await ben.text('#results')));
  const rows = (x, me) => x.f().evaluate((n) => [...document.querySelectorAll('#results li')].map((l) => l.textContent.replace('You', n)), me);
  const [ra, rb] = [await rows(ann, 'Ann'), await rows(ben, 'Ben')];
  check('both screens agree on the result', ra.length === 3 && ra.join() === rb.join(), `${ra} | ${rb}`);
  const tallies = await Promise.all([ann, ben].map((x) => x.f().evaluate(() => Object.values(JSON.parse(localStorage.getItem('opi-tally') ?? '{}')).map((r) => r.name + r.games['race.html']).join())));
  check('the race counts between the two who finished, opposite ways round', tallies.join('|') === (ra[0].startsWith('Ann') ? 'Ben1,0,0|Ann0,1,0' : 'Ben0,1,0|Ann1,0,0'), tallies.join('|'));
  await ben.click('#vs-room');
  await soon(() => ann.sees('#join-room'));
  check('racing again goes the same way', /Join Ben/.test(await ann.text('#join-room')));
}
await Promise.all([alone(), phone(), room()].map((x) => x.catch((e) => check('no crash', false, String(e?.stack ?? e).slice(0, 600)))));
check('no page errors', !errors.length, errors.join(' | '));
await browser.close();
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
