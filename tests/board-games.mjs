// Four in a Row and Memory: the rules and the computer (in Node), then the pages alone, on a phone and with a room.
// Usage: node tests/board-games.mjs [siteUrl]
import { launch, waitFor, makeChecker, sleep } from './helpers.mjs';
import { gameRoom } from './gameroom.mjs';
import { Four, think } from '../src/four-engine.ts';
import { Pairs, Recall, SIZES } from '../src/memory-engine.ts';

const siteUrl = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const { check, state } = makeChecker();
const shots = 'E:/imp/scratch/watch-party/shots';
const soon = (fn, ms = 5000) => waitFor(fn, ms, 50);

// ---- The rules
const played = (...cols) => {
  const g = new Four();
  for (const c of cols) g.drop(c);
  return g;
};
check('four upright wins', played(0, 1, 0, 1, 0, 1, 0).winner === 0);
check('four across wins', played(0, 0, 1, 1, 2, 2, 3).winner === 0);
check('four slanting wins', played(0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3).winner === 0);
check('three does not', played(0, 1, 0, 1, 0).winner === null);
const full = played(0, 0, 0, 0, 0, 0);
check('a full column takes no more', !full.legal(0) && full.legal(1) && !full.legal(7) && !full.legal('1'));
check('the computer takes a win', think(played(0, 1, 0, 1, 0, 2), 'hard') === 0);
check('the computer blocks a win', think(played(0, 1, 0, 1, 0), 'normal') === 0);
let hard = 0;
const t0 = performance.now();
let slowest = 0;
for (let i = 0; i < 6; i++) {
  const g = new Four();
  while (!g.over) {
    const t = performance.now();
    const c = think(g, g.turn === i % 2 ? 'hard' : 'easy');
    slowest = Math.max(slowest, performance.now() - t);
    g.drop(c);
  }
  if (g.winner === i % 2) hard++;
}
check('hard beats easy', hard >= 5, `${hard}/6 in ${Math.round(performance.now() - t0)} ms, slowest move ${Math.round(slowest)} ms`);
for (const [i, [a, d]] of SIZES.entries()) {
  const g = new Pairs(77, i, true);
  const n = {};
  for (const c of g.cards) n[c] = (n[c] ?? 0) + 1;
  check(`${a * d} cards make ${(a * d) / 2} pairs`, g.cards.length === a * d && Object.values(n).every((x) => x === 2));
}
check('the same seed deals the same cards', new Pairs(5, 1, true).cards.join() === new Pairs(5, 1, true).cards.join());
const wins = { hard: 0, easy: 0 };
for (let i = 0; i < 30; i++) {
  const g = new Pairs(i + 1, 1, true);
  const mind = [new Recall('hard'), new Recall('easy')];
  while (!g.over) {
    const c = mind[g.turn].pick(g);
    if (!g.legal(c)) throw new Error('the computer picked a card it may not');
    for (const m of mind) m.see(c, g.cards[c]);
    if (g.flip(c) === 'miss') g.close();
  }
  if (g.found[0] > g.found[1]) wins.hard++;
  else if (g.found[1] > g.found[0]) wins.easy++;
}
check('a better memory wins more', wins.hard > wins.easy + 5, JSON.stringify(wins));

const browser = await launch();
async function four() {
  const solo = await (await browser.newContext({ viewport: { width: 390, height: 760 } })).newPage();
  await solo.goto(siteUrl + 'four.html');
  const st = () => solo.evaluate(() => window.opiGame.state());
  await solo.click('#vs-computer');
  await solo.click('.col:nth-child(4)');
  check('Four: the computer answers', !!(await soon(async () => (await st()).cells.filter(Boolean).length === 2)));
  check('Four: fits a phone', await solo.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.four-board').getBoundingClientRect().right <= innerWidth));
  await sleep(500);
  await solo.screenshot({ path: `${shots}/four-phone.png` });

  const room = gameRoom(browser, siteUrl, 'four.html');
  const [ann, ben] = [await room.sit('a', 'Ann'), await room.sit('b', 'Ben')];
  await soon(() => ann.sees('#vs-room'));
  await ann.click('#vs-room');
  await soon(() => ben.sees('#join-room'));
  check('Four: the invite names who asks', (await ben.text('#join-room')) === 'Join Ann');
  await ben.click('#join-room');
  check('Four: both sit down', !!(await soon(async () => (await ann.state())?.mode === 'room' && (await ben.state())?.seat === 1)));
  await ben.click('.col:nth-child(1)');
  await sleep(150);
  check('Four: only whose turn it is can play', (await ann.state()).cells.every((c) => !c));
  await ben.send({ t: 'move', n: 0, m: 2 });
  await sleep(150);
  check('Four: a move out of turn from a cheat is ignored', (await ann.state()).cells.every((c) => !c));
  const cal = await room.sit('c', 'Cal', { width: 700, height: 500 });
  let n = 0;
  for (const c of [1, 2, 1, 2, 1, 2]) {
    const who = n % 2 ? ben : ann;
    await soon(async () => (await who.state()).turn === n % 2 && (await who.state()).cells.filter(Boolean).length === n);
    await who.click(`.col:nth-child(${c})`);
    n++;
  }
  await soon(async () => (await cal.state())?.cells.filter(Boolean).length === 6);
  check('Four: someone who comes later watches the same board', (await cal.state())?.cells.join() === (await ann.state()).cells.join() && (await cal.state()).seat === -1);
  await soon(async () => (await ann.state()).cells.filter(Boolean).length === 6);
  await ann.click('.col:nth-child(1)');
  check('Four: the win shows for both', !!(await soon(async () => (await ann.sees('#card')) && (await ben.sees('#card')))) && (await ann.text('#card-title')) === 'You won' && (await ben.text('#card-title')) === 'Ann won', await ben.text('#card-title'));
  await ann.page.screenshot({ path: `${shots}/four-won.png` });
  const kept = (who) => who.f().evaluate(() => JSON.parse(localStorage.getItem('opi-tally') ?? '{}'));
  const [ka, kb, kc] = [await kept(ann), await kept(ben), await kept(cal)];
  check('Four: the win is kept on both sides, once', ka.b?.games['four.html'].join() === '1,0,0' && ka.b.name === 'Ben' && kb.a?.games['four.html'].join() === '0,1,0', JSON.stringify([ka, kb]));
  check('Four: someone who only watched has no score from it', !Object.keys(kc).length, JSON.stringify(kc));
  await ann.click('#vs-room');
  await soon(async () => (await ben.text('#card-text')).includes('wants a rematch'));
  await ben.click('#vs-room');
  check('Four: both ask, so a rematch starts and the other one begins', !!(await soon(async () => (await ben.state()).seat === 0 && (await ann.state()).seat === 1 && !(await ann.state()).over)));
  check('Four: the score goes on', JSON.stringify([(await ann.state()).wins, (await ann.state()).names]) === '[[0,1],["Ben","You"]]', JSON.stringify(await ann.state()));
  await ben.click('.col:nth-child(4)');
  await soon(async () => (await ann.state()).cells.filter(Boolean).length === 1);
  await room.leave(ben);
  check('Four: when one leaves the other is told', !!(await soon(async () => (await ann.text('#card-title')).includes('left') && (await ann.sees('#card')))), await ann.text('#card-title'));
  check('Four: no page errors', !room.errors.length, room.errors.join(' | '));
}
async function memory() {
  const solo = await (await browser.newContext({ viewport: { width: 390, height: 760 } })).newPage();
  await solo.goto(siteUrl + 'memory.html');
  const st = () => solo.evaluate(() => window.opiGame.state());
  await solo.click('[data-size="0"]');
  await solo.click('#alone');
  const { cards } = await st();
  await solo.click('.mcard:nth-child(1)');
  await solo.click(`.mcard:nth-child(${cards.findIndex((c) => c !== cards[0]) + 1})`);
  await sleep(300);
  await solo.screenshot({ path: `${shots}/memory-phone.png` });
  check('Memory: two that differ turn back', !!(await soon(async () => !(await st()).up.length && !(await st()).closing)));
  for (const f of new Set(cards)) for (const [i, c] of cards.entries()) if (c === f) await solo.click(`.mcard:nth-child(${i + 1})`);
  check('Memory: all found ends it with a count', !!(await soon(async () => (await solo.textContent('#card-text')).startsWith('7 tries'))), await solo.textContent('#card-text'));
  check('Memory: fits a phone', await solo.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  const room = gameRoom(browser, siteUrl, 'memory.html');
  const [ann, ben] = [await room.sit('a', 'Ann'), await room.sit('b', 'Ben')];
  await soon(() => ann.sees('#vs-room'));
  await ann.click('[data-size="2"]');
  await Promise.all([ann, ben].map((p) => p.f().evaluate(() => document.getElementById('vs-room').click())));
  await soon(async () => (await ann.state())?.mode === 'room' && (await ben.state())?.mode === 'room');
  const a = await ann.state();
  const b = await ben.state();
  check('Memory: two invites at once become one game with the same cards', a?.cards.join() === b?.cards.join() && a?.seat + b?.seat === 1, JSON.stringify([a?.seat, b?.seat, a?.cards.length, b?.cards.length]));
  const seats = a.seat === 0 ? [ann, ben] : [ben, ann];
  const other = a.cards.findIndex((c) => c !== a.cards[0]);
  await seats[0].click('.mcard:nth-child(1)');
  await seats[0].click(`.mcard:nth-child(${other + 1})`);
  await ann.page.screenshot({ path: `${shots}/memory-room.png` });
  await soon(async () => (await seats[1].state()).turn === 1 && !(await seats[1].state()).closing);
  const mate = a.cards.lastIndexOf(a.cards[0]);
  await seats[1].click('.mcard:nth-child(1)');
  await seats[1].click(`.mcard:nth-child(${mate + 1})`);
  check('Memory: a pair counts for the one who found it, on both screens', !!(await soon(async () => (await ann.state()).found.join() === '0,1' && (await ben.state()).found.join() === '0,1')));
  check('Memory: no page errors', !room.errors.length, room.errors.join(' | '));
}
try {
  await Promise.all([four(), memory()]);
} catch (e) {
  check('no crash', false, e.message.slice(0, 300));
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
