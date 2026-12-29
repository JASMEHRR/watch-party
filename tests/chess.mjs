// Chess: the rules against known position counts, every lesson step solved and judged by the engine, then the page:
// a lesson with a mistake in it, saved progress, the computer, take back, and a game between two people in a room.
// Usage: node tests/chess.mjs [siteUrl]
import { launch, waitFor, makeChecker, sleep } from './helpers.mjs';
import { gameRoom } from './gameroom.mjs';
import { Chess, perft, choose, uci, sq, WORTH } from '../src/chess-engine.ts';
import { UNITS, fits } from '../src/chess-lessons.ts';

const siteUrl = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const { check, state } = makeChecker();
const shots = 'E:/imp/scratch/watch-party/shots';
const soon = (fn, ms = 6000) => waitFor(fn, ms, 50);

// ---- The rules. The counts are the published ones for these positions.
for (const [name, fen, depth, count] of [
  ['the start', undefined, 4, 197281],
  ['castling, pins and passing', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -', 3, 97862],
  ['a rook endgame', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -', 4, 43238],
  ['promotions', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3, 9467],
  ['a pawn that takes and promotes', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62379],
])
  check(`every legal move is found: ${name}`, perft(new Chess(fen), depth) === count);
const after = (fen, ...ms) => {
  const g = new Chess(fen);
  for (const m of ms) g.play(g.find(m));
  return g;
};
check("fool's mate is mate", after(undefined, 'f2f3', 'e7e5', 'g2g4', 'd8h4').end() === 'mate');
check('stalemate is a draw', after('7k/8/6K1/8/8/8/8/5Q2 w', 'f1f7').end() === 'stalemate');
check('three times the same is a draw', after(undefined, 'g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8').end() === 'repeat');
check('king and bishop cannot win', new Chess('8/8/4k3/8/8/8/4KB2/8 w').end() === 'bare');
check('fifty quiet moves are a draw', new Chess('8/8/4k3/8/8/8/4KR2/8 w - - 100').end() === 'fifty');

// ---- Every step of every lesson
const steps = UNITS.flatMap((u) => u.lessons.flatMap((l) => l.steps.map((s, i) => ({ ...s, at: `${l.id} ${i + 1}`, unit: u.title }))));
const wrong = [];
/** Fewest moves for one piece to collect all stars. */
function fewest(fen, stars) {
  let front = [[fen, stars]];
  for (let n = 1; n < 6; n++) {
    const next = [];
    const seen = new Set();
    for (const [pos, left] of front) {
      const g = typeof pos === 'string' ? new Chess(pos) : pos;
      const hero = g.board.reduce((b, p, i) => (p > 0 && (b < 0 || p > g.board[b]) ? i : b), -1);
      for (const m of g.moves().filter((x) => x.from === hero)) {
        const still = left.filter((s) => s !== m.to);
        if (!still.length) return n;
        const k = `${m.to} ${still}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const c = new Chess();
        c.board = g.board.slice();
        c.castling = 0;
        c.turn = 1;
        c.make(m);
        c.turn = 1;
        c.ep = -1;
        next.push([c, still]);
      }
    }
    front = next;
  }
  return 99;
}
/** What a move is worth once the other side has answered and I have moved again. */
function gain(fen, m) {
  const g = new Chess(fen);
  const me = g.turn;
  const count = () => [...g.board].reduce((s, p) => s + Math.sign(p) * WORTH[Math.abs(p)], 0) * me;
  const before = count();
  g.play(m);
  for (let i = 0; i < 2 && !g.end(); i++) g.play(choose(g, 'hard', () => 0));
  return g.end() === 'mate' ? 9999 : count() - before;
}
let boards = 0;
for (const s of steps) {
  const bad = (why) => wrong.push(`${s.at}: ${why}`);
  if (s.k === 'pick' && !(s.ok >= 0 && s.ok < s.options.length && new Set(s.options).size === s.options.length)) bad('options');
  if (s.pic) {
    const g = new Chess(s.pic.split('|')[0]);
    if (g.board.length !== 64 || g.inCheck(-g.turn)) bad('picture');
  }
  if (s.k !== 'do') continue;
  boards++;
  const g = new Chess(s.fen);
  const [kind, what = '', least] = s.goal.split(':');
  const all = g.moves();
  if (g.inCheck(-g.turn)) bad('impossible position');
  if (kind === 'stars') {
    const n = fewest(s.fen, what.split(',').map(sq));
    if (n !== Number(least)) bad(`needs ${n} moves, says ${least}`);
  } else if (kind === 'line') {
    for (const m of what.split(',')) {
      const x = g.find(m);
      if (!x) {
        bad(`${m} is not legal`);
        break;
      }
      g.play(x);
    }
  } else {
    const ok = all.filter((m) => fits(s.goal, g, m));
    if (!ok.length) bad('no move solves it');
    if (kind === 'moves' && ok.length !== what.split(',').length) bad('a listed move is not legal');
    if (kind !== 'any' && all.length > 1 && ok.length === all.length) bad('every move solves it');
    // A wrong move must never be a mate the lesson calls a mistake
    if (kind === 'moves') for (const m of all) if (!ok.includes(m) && fits('mate', g, m)) bad(`${uci(m)} is mate`);
    // The tricks have to win something, against the best answer
    if (s.unit === 'Tricks that win') for (const m of ok) if (gain(s.fen, m) < 250) bad(`${uci(m)} wins only ${gain(s.fen, m)}`);
    if (kind === 'take') for (const m of ok) if (gain(s.fen, m) < 90) bad(`${uci(m)} gains ${gain(s.fen, m)}`);
  }
}
check(`all ${boards} board steps can be solved and teach the right thing`, !wrong.length, wrong.join('; '));
check('no lesson shares a name', new Set(UNITS.flatMap((u) => u.lessons.map((l) => l.id))).size === UNITS.flatMap((u) => u.lessons).length);

// ---- The page
const browser = await launch();
const errors = [];
const tap = async (f, m) => {
  await f.click(`[data-sq=${m.slice(0, 2)}]`, { timeout: 5000 });
  await f.click(`[data-sq=${m.slice(2, 4)}]`, { timeout: 5000 });
};
async function alone() {
  const p = await (await browser.newContext({ viewport: { width: 1100, height: 700 } })).newPage();
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(siteUrl + 'chess.html');
  const progress = () => p.evaluate(() => window.opiGame.course());
  const go = () => p.click('.player-foot .go');
  check('it opens on the lessons', await p.isVisible('.node.next'));
  await p.click('.node.next');
  await go(); // the rook goes straight
  await tap(p, 'a1b1');
  check('a detour is allowed, the star is still there', await p.isVisible('.sq .star'));
  await tap(p, 'b1b6');
  await tap(p, 'b6a6');
  await go();
  await tap(p, 'a1a7');
  await tap(p, 'a7g7');
  check('both stars in two moves', /fewest/.test(await p.textContent('.note')));
  await go();
  await p.click('.option:has-text("Yes")');
  check('a wrong answer says why', /pawn stands in the way/.test(await p.textContent('.verdict')));
  await go();
  for (const m of ['a4a5', 'a5h5', 'h5h4']) await tap(p, m);
  await go();
  check('and comes back at the end', await p.isVisible('.option'));
  await p.click('.option:has-text("No")');
  await go();
  check('the lesson ends with two stars', (await p.textContent('.big-stars')) === '★★☆');
  await p.screenshot({ path: `${shots}/chess-done.png` });
  await p.click('.player-foot button:has-text("All lessons")');
  await p.reload();
  const kept = await progress();
  check('progress is kept', kept.done === 1 && kept.points === 10 && kept.streak === 1, JSON.stringify(kept));
  check('the next lesson is lit', (await p.textContent('.node.next .node-name')) === 'The bishop');
  // A mate the wrong way, then the right one
  await p.evaluate(() => window.opiGame.open('mate1'));
  await go();
  await tap(p, 'a1a7');
  await soon(async () => /Again/.test(await p.textContent('.note')));
  await sleep(750);
  await tap(p, 'a1a8');
  check('a wrong move goes back and can be tried again', /You got there/.test(await p.textContent('.verdict')));
  await p.click('#player .icon');

  await p.click('.tabs [data-view=play]');
  await p.click('#vs-computer');
  await tap(p, 'e2e4');
  const s = () => p.evaluate(() => window.opiGame.state());
  check('the computer answers', !!(await soon(async () => (await s()).moves.length === 2)));
  await tap(p, 'e4e6');
  check('an illegal move does nothing', (await s()).moves.length === 2);
  await p.click('#back');
  check('take back undoes both moves', (await s()).moves.length === 0);
  await p.click('#tip');
  check('it can show a move', !!(await soon(() => p.isVisible('.ink .tip'))));
  // Dragging a piece
  const at = async (n) => {
    const b = await (await p.$(`#felt [data-sq=${n}]`)).boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  await p.mouse.move(...(await at('d2')));
  await p.mouse.down();
  await p.mouse.move(...(await at('d3')), { steps: 4 });
  await p.mouse.move(...(await at('d4')), { steps: 4 });
  await p.mouse.up();
  check('a piece can be dragged', (await s()).moves[0] === 'd2d4');
}
async function phone() {
  const p = await (await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true })).newPage();
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(siteUrl + 'chess.html');
  await p.click('.tabs [data-view=play]');
  await p.click('#vs-friend');
  for (const m of ['e2e4', 'd7d5', 'e4d5', 'g8f6', 'd5d6', 'f6g8', 'd6c7', 'g8f6']) await tap(p, m);
  await tap(p, 'c7b8');
  check('a pawn at the end asks what to become', (await p.$$('.promo button')).length === 4);
  await p.screenshot({ path: `${shots}/chess-phone.png` });
  await p.click('.promo button[aria-label=knight]');
  const s = await p.evaluate(() => window.opiGame.state());
  check('and becomes that', s.board[1] === 2, String(s.board[1]));
  check('nothing sticks out on a phone', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#felt .cb').getBoundingClientRect().right <= innerWidth));
}
async function room() {
  const r = gameRoom(browser, siteUrl, 'chess.html');
  const ann = await r.sit('a', 'Ann');
  const ben = await r.sit('b', 'Ben');
  await ann.click('.tabs [data-view=play]');
  await ann.click('#vs-room');
  await soon(() => ben.sees('#join-room'));
  check('an invitation brings the other to the board', await ben.sees('#join-room'));
  await ben.click('#join-room');
  await soon(async () => (await ben.state())?.mode === 'room' && (await ann.state())?.mode === 'room');
  check('the one who joins plays black, seen from black', (await ben.state()).side === -1 && (await ben.f().evaluate(() => document.querySelector('#felt .sq').dataset.sq)) === 'h1');
  const both = async (n) => !!(await soon(async () => (await ann.state()).moves.length === n && (await ben.state()).moves.length === n));
  await tap(ann.f(), 'f2f3');
  await both(1);
  await ben.send({ t: 'move', n: 1, m: 'e7e4' });
  await sleep(200);
  check('an illegal move from outside is refused', (await ann.state()).moves.length === 1);
  await tap(ben.f(), 'e7e5');
  await both(2);
  const cat = await r.sit('c', 'Cat');
  check('someone who comes later watches the same board', !!(await soon(async () => (await cat.state())?.moves.length === 2 && (await cat.state()).side === 0)));
  await tap(ann.f(), 'g2g4');
  await both(3);
  await tap(ben.f(), 'd8h4');
  await both(4);
  check('mate on both screens', (await ann.state()).over === 'mate' && (await ben.state()).over === 'mate');
  await soon(async () => (await ann.sees('#card')) && (await ben.sees('#card')));
  check('it says who won', (await ann.text('#card-title')) === 'Ben won' && (await ben.text('#card-title')) === 'You won');
  const tallies = await Promise.all([ann, ben, cat].map((x) => x.f().evaluate(() => Object.values(JSON.parse(localStorage.getItem('opi-tally') ?? '{}')).map((r) => r.name + r.games['chess.html']).join())));
  check('the win goes in the running score, not for someone who watched', tallies.join('|') === 'Ben0,1,0|Ann1,0,0|', tallies.join('|'));
  await ann.click('#vs-room');
  await ben.click('#vs-room');
  await soon(async () => (await ann.state()).side === -1);
  check('a rematch swaps the colours and keeps the score', (await ann.state()).side === -1 && (await ann.state()).wins.join() === '1,0', JSON.stringify((await ann.state()).wins));
  await r.leave(ben);
  check('leaving ends it', !!(await soon(async () => (await ann.text('#card-title')) === 'Ben left' || /left/.test(await ann.text('#card-title')))));
  errors.push(...r.errors);
}
await Promise.all([alone(), phone(), room()].map((x) => x.catch((e) => check('no crash', false, String(e?.stack ?? e).slice(0, 500)))));
check('no page errors', !errors.length, errors.join(' | '));
await browser.close();
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
