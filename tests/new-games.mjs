// Box It, Sun and Moon, Snakes and Ladders, Sketch It: the rules and the computer (in Node), then the pages on a phone
// and with a made-up room.
// Usage: node tests/new-games.mjs [siteUrl]
import { launch, waitFor, makeChecker, sleep } from './helpers.mjs';
import { gameRoom } from './gameroom.mjs';
import { Boxes, LINES, around, think as boxThink } from '../src/boxes-engine.ts';
import { Flip, moves, think as flipThink } from '../src/flip-engine.ts';
import { LADDERS, SNAKES, Snakes, spot } from '../src/snakes-engine.ts';
import { near, plain, WORDS } from '../src/sketch-words.ts';

const siteUrl = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const { check, state } = makeChecker();
const shots = 'E:/imp/scratch/watch-party/shots';
const soon = (fn, ms = 6000) => waitFor(fn, ms, 50);

// ---- The rules
{
  const g = new Boxes();
  const [top, bottom, left, right] = around(0);
  for (const l of [top, bottom, left]) g.play(l);
  const who = g.turn;
  check('Box It: the fourth line takes the box and the same one goes again', g.play(right).join() === '0' && g.turn === who && g.count[who] === 1 && !g.legal(top) && !g.legal(LINES) && !g.legal('1'));
}
const duel = (make, think, a, b, n) => {
  let won = 0;
  let slow = 0;
  for (let i = 0; i < n; i++) {
    const g = make();
    while (!g.over) {
      const t = performance.now();
      const m = think(g, g.turn === i % 2 ? a : b);
      slow = Math.max(slow, performance.now() - t);
      if (!g.legal(m)) throw new Error(`a move that is not allowed: ${m}`);
      g.play(m);
    }
    if (g.winner === i % 2) won++;
  }
  return [won, Math.round(slow)];
};
{
  const [hard, slow] = duel(() => new Boxes(), boxThink, 'hard', 'easy', 20);
  check('Box It: hard beats easy', hard >= 17 && slow < 150, `${hard}/20, slowest ${slow} ms`);
  const f = new Flip();
  check('Sun and Moon: four first moves, and one turns a coin', moves(f.cells, 1).length === 4 && f.play(moves(f.cells, 1)[0]).length === 1 && f.count.join() === '4,1' && f.turn === 1);
  const [strong, long] = duel(() => new Flip(), flipThink, 'hard', 'easy', 8);
  check('Sun and Moon: hard beats easy', strong >= 7 && long < 900, `${strong}/8, slowest ${long} ms`);
  let bad = 0;
  let rolls = 0;
  const dice = [0, 0, 0, 0, 0, 0];
  let first = 0;
  for (let s = 1; s <= 600; s++) {
    const a = new Snakes(s * 9973);
    const b = new Snakes(s * 9973);
    while (!a.over && a.rolls < 2000) {
      const r = a.play();
      dice[r.die - 1]++;
      if (JSON.stringify(r) !== JSON.stringify(b.play()) || r.to in LADDERS || r.to in SNAKES || r.to > 100) bad++;
    }
    if (!a.over) bad++;
    if (a.winner === 0) first++;
    rolls += a.rolls;
  }
  check('Snakes and Ladders: both screens roll the same and every game ends', !bad, `${bad} bad, ${Math.round(rolls / 600)} rolls a game`);
  check('Snakes and Ladders: the die is fair', dice.every((d) => Math.abs((d / rolls) * 6 - 1) < 0.05) && first > 250 && first < 370, `${dice.map((d) => ((d / rolls) * 100).toFixed(1)).join(' ')}, first wins ${first}/600`);
  check('Snakes and Ladders: the rows run back and forth', JSON.stringify([spot(1), spot(10), spot(11), spot(100)]) === '[{"x":0,"y":9},{"x":9,"y":9},{"x":9,"y":8},{"x":0,"y":0}]');
  check('Sketch It: guesses count without spaces and capitals', plain(' Birthday  CAKE!') === plain('birthday cake') && near('elefant', 'elephant') === false && near('gutar', 'guitar') && near('lion', 'line') === false);
  check('Sketch It: no word twice, all easy to type', new Set(WORDS).size === WORDS.length && WORDS.every((w) => /^[a-z -]+$/.test(w)), `${WORDS.length} words`);
}

const browser = await launch();
/** One person against the computer on a phone, then two people and a late guest in a room. */
async function board(page, name, { tap, open, turns }) {
  const solo = await (await browser.newContext({ viewport: { width: 390, height: 760 } })).newPage();
  const errors = [];
  solo.on('pageerror', (e) => errors.push(e.message));
  await solo.goto(siteUrl + page);
  const st = () => solo.evaluate(() => window.opiGame.state());
  await solo.click('#vs-computer');
  await tap((s) => solo.click(s, { timeout: 5000 }), await st());
  // A six rolls again, so it may take more than one
  while (page === 'snakes.html' && !(await st()).at[1] && (await st()).turn === 0) {
    await soon(() => solo.evaluate(() => document.body.classList.contains('my-turn')), 9000);
    if ((await st()).at[1]) break;
    await tap((s) => solo.click(s, { timeout: 5000 }), await st());
    await sleep(300);
  }
  check(`${name}: the computer answers`, !!(await soon(async () => open(await st()) >= 2 && (await st()).turn === 0, 15000)), JSON.stringify(await st()));
  check(`${name}: fits a phone`, await solo.evaluate(() => document.documentElement.scrollWidth <= innerWidth && ['board', 'die'].every((id) => { const r = document.getElementById(id)?.getBoundingClientRect(); return !r || (r.right <= innerWidth && r.bottom <= innerHeight); })));
  await solo.context().close();
  const room = gameRoom(browser, siteUrl, page);
  const [ann, ben] = [await room.sit('a', 'Ann'), await room.sit('b', 'Ben')];
  await soon(() => ann.sees('#vs-room'));
  await ann.click('#vs-room');
  await soon(() => ben.sees('#join-room'));
  await ben.click('#join-room');
  check(`${name}: both sit down`, !!(await soon(async () => (await ann.state())?.mode === 'room' && (await ben.state())?.seat === 1)));
  await ben.send({ t: 'move', n: 0, m: 0 });
  await ben.send({ t: 'move', n: 0, m: { x: 1 } });
  await sleep(200);
  check(`${name}: a move out of turn is ignored`, open(await ann.state()) === 0);
  const same = (a, b) => JSON.stringify({ ...a, seat: 0, names: 0, mine: 0, shown: 0, can: 0 }) === JSON.stringify({ ...b, seat: 0, names: 0, mine: 0, shown: 0, can: 0 });
  for (let n = 0; n < turns; n++) {
    const s = await ann.state();
    const who = s.turn ? ben : ann;
    if (!(await soon(async () => same(await ann.state(), await ben.state()) && (await who.f().evaluate(() => document.body.classList.contains('my-turn'))), 12000))) break;
    await tap(who.click, await who.state());
    await soon(async () => open(await ann.state()) > open(s));
  }
  const cal = await room.sit('c', 'Cal', { width: 700, height: 500 });
  check(`${name}: all three screens agree, the late one too`, !!(await soon(async () => { const [a, b, c] = [await ann.state(), await ben.state(), await cal.state()]; return c && open(a) >= turns && same(a, b) && same(a, c) && c.seat === -1; })), JSON.stringify([await ann.state(), await cal.state()]).slice(0, 300));
  await ann.page.screenshot({ path: `${shots}/room-${page.replace('.html', '')}.png` });
  await room.leave(ben);
  check(`${name}: when one leaves the other is told`, !!(await soon(async () => (await ann.sees('#card')) && (await ann.text('#card-title')).includes('left'))));
  errors.push(...room.errors);
  check(`${name}: no page errors`, !errors.length, errors.join(' | '));
  await room.close();
}
/** A whole game against the easy computer, counted in the running score. */
async function finish() {
  const p = await (await browser.newContext({ viewport: { width: 900, height: 620 } })).newPage();
  await p.goto(siteUrl + 'boxes.html');
  await p.click('[data-level="easy"]');
  await p.click('#vs-computer');
  const end = Date.now() + 70000;
  while (Date.now() < end && !(await p.evaluate(() => window.opiGame.state().over))) {
    await p.evaluate(() => {
      const l = [...document.querySelectorAll('.my-turn .line:not(:disabled)')];
      l[Math.floor(Math.random() * l.length)]?.click();
    });
    await sleep(60);
  }
  await soon(() => p.isVisible('#card'));
  const s = await p.evaluate(() => [window.opiGame.state().count, JSON.parse(localStorage.getItem('opi-tally') ?? '{}').computer?.games['boxes.html'], document.getElementById('card-text').textContent]);
  check('Box It: a finished game counts once and the card says the score', s[0][0] + s[0][1] === 25 && s[1]?.reduce((a, b) => a + b) === 1 && s[2].includes('Games won'), JSON.stringify(s));
}
async function sketch() {
  const room = gameRoom(browser, siteUrl, 'sketch.html');
  const [ann, ben, cal] = [await room.sit('a', 'Ann'), await room.sit('b', 'Ben', { width: 390, height: 780 }), await room.sit('c', 'Cal')];
  const all = [ann, ben, cal];
  await soon(() => ann.sees('#vs-room'));
  await ann.click('#vs-room');
  for (const p of [ben, cal]) {
    await soon(() => p.sees('#join-room'));
    await p.click('#join-room');
  }
  await soon(async () => (await ann.text('#start-room')) === 'Start with 3');
  check('Sketch It: only who starts it sets the rules', (await ann.sees('#setup')) && !(await ben.sees('#setup')));
  await ann.f().selectOption('#set-time', '30');
  await ann.f().selectOption('#set-rounds', '2');
  await ann.f().selectOption('#set-picks', '4');
  await ann.f().selectOption('#set-hints', '5');
  await ann.f().click('#setup summary');
  await ann.f().fill('#own-words', "Rohan's car, नमस्ते, big old boat, purple hat, purple hat");
  await ann.f().check('#own-only');
  await ann.page.screenshot({ path: `${shots}/sketch-setup.png` });
  await ann.click('#start-room');
  check('Sketch It: everyone is in, the first one draws', !!(await soon(async () => (await Promise.all(all.map((p) => p.state()))).every((s) => s.play?.drawer === 'a' && s.play.phase === 'pick'))));
  check('Sketch It: only the one who draws sees the words', (await ann.sees('#picks-box')) && !(await ben.sees('#picks-box')) && !(await ben.sees('#undo')));
  check('Sketch It: as many words as were asked for, from the own list', (await ann.f().$$eval('#picks button', (l) => l.map((b) => b.textContent).sort().join())) === ["Rohan's car", 'big old boat', 'purple hat', 'नमस्ते'].sort().join());
  await ann.f().click('#picks button:has-text("big old boat")');
  await soon(async () => (await ben.state()).play.phase === 'draw');
  const { word } = await ann.state();
  const blanks = (await ben.state()).play.shown;
  check('Sketch It: the others see blanks, not the word', blanks === word.replace(/[a-z]/g, '_') && !(await ben.state()).word, `${blanks} for ${word}`);
  const r = await ann.f().locator('#paper').boundingBox();
  const m = ann.page.mouse;
  for (const [x, y, x2, y2] of [[0.2, 0.2, 0.7, 0.3], [0.3, 0.8, 0.8, 0.5]]) {
    await m.move(r.x + r.width * x, r.y + r.height * y);
    await m.down();
    await m.move(r.x + r.width * x2, r.y + r.height * y2, { steps: 25 });
    await m.up();
  }
  check('Sketch It: the drawing arrives line for line', !!(await soon(async () => { const [a, b, c] = await Promise.all(all.map((p) => p.state())); return a.strokes.length === 2 && a.ink === b.ink && a.ink === c.ink; })), JSON.stringify([(await ann.state()).strokes, (await ben.state()).strokes]));
  const say = async (p, t) => {
    await p.f().fill('#guess', t);
    await p.f().press('#guess', 'Enter');
  };
  // The bucket: the same picture on every screen
  await ann.click('#fill');
  await ann.click('.ink:nth-child(6)');
  await m.click(r.x + r.width * 0.5, r.y + r.height * 0.1);
  const dot = (p) => p.f().evaluate(() => [...document.getElementById('paper').getContext('2d').getImageData(20, 20, 1, 1).data].join());
  check('Sketch It: paint fills the paper on every screen', !!(await soon(async () => { const [a, b] = [await dot(ann), await dot(ben)]; return a === b && a === '43,139,224,255'; })), `${await dot(ann)} and ${await dot(ben)}`);
  await ann.click('#undo');
  check('Sketch It: undo takes it off again everywhere', !!(await soon(async () => (await dot(ann)) === '255,253,246,255' && (await dot(ben)) === '255,253,246,255')));
  await say(ben, 'zebra crossing');
  check('Sketch It: a wrong guess is shown to all', !!(await soon(async () => (await cal.text('#talk')).includes('Ben: zebra crossing'))));
  await ben.send({ t: 'right', n: 1, id: 'b', by: 100, draw: 25 });
  await sleep(200);
  check('Sketch It: a guesser cannot call their own guess right', !(await cal.state()).play.got.length);
  await say(cal, `  ${word.toUpperCase()} `);
  await soon(async () => (await ben.state()).play.got.includes('c'));
  await say(cal, 'that was easy');
  check('Sketch It: those who got it talk where the others cannot see', !!(await soon(async () => (await ann.text('#talk')).includes('that was easy'))) && !(await ben.text('#talk')).includes('that was easy'));
  await ben.click('#like');
  check('Sketch It: a like is shown once', !!(await soon(async () => (await ann.text('#talk')).includes('Ben likes the drawing'))) && !(await ben.sees('#like')));
  check('Sketch It: letters show along the way', !!(await soon(async () => { const x = (await ben.state()).play?.shown ?? ''; return /[a-z]/.test(x) && /_/.test(x) && [...x].every((ch, i) => ch === '_' || ch === word[i]); }, 20000)), (await ben.state()).play?.shown);
  await ben.page.screenshot({ path: `${shots}/sketch-guess.png` });
  await ann.page.screenshot({ path: `${shots}/sketch-draw.png` });
  const s = (await ben.state()).play;
  check('Sketch It: the right one earns points for both, and the word stays hidden', s.points.c > 60 && s.points.a === 40 && !(await ben.text('#talk')).toLowerCase().includes(word), JSON.stringify(s.points));
  // Someone who opens it in the middle
  const dee = await room.sit('d', 'Dee');
  await soon(() => dee.sees('#join-room'));
  if (await dee.sees('#join-room')) await dee.click('#join-room');
  check('Sketch It: a late one gets in and sees the drawing', !!(await soon(async () => (await dee.state()).ink === (await ann.state()).ink && (await dee.state()).play?.ids.length === 4)), JSON.stringify(await dee.state()).slice(0, 200));
  await say(ben, word);
  await soon(async () => (await ann.state()).play?.got.includes('b'));
  await say(dee, word);
  check('Sketch It: when all have it the word shows and the next one draws', !!(await soon(async () => (await cal.state()).play.phase === 'rest' && (await cal.text('#word')) === word && (await cal.sees('#rest')))) && !!(await soon(async () => (await dee.state()).play?.drawer === 'b', 14000)));
  // Voted out: two of the three others are enough
  for (const p of [ann, cal]) await p.f().click('#people li:has-text("Dee") .vote');
  check('Sketch It: enough votes take someone out', !!(await soon(async () => !(await dee.state()).play && /voted/.test(await dee.text('#card-text')) && !(await cal.state()).play.ids.includes('d'))));
  await room.leave(ben);
  check('Sketch It: the one drawing leaves and it goes on without them', !!(await soon(async () => { const p = (await cal.state()).play; return p?.drawer !== 'b' && p?.phase === 'pick' && !p.ids.includes('b'); }, 16000)), JSON.stringify(await cal.state()).slice(0, 200));
  await room.leave(ann);
  check('Sketch It: when the one who started it leaves, it ends', !!(await soon(async () => !(await cal.state()).play && (await cal.sees('#card')))));
  check('Sketch It: no page errors', !room.errors.length, room.errors.join(' | '));
  await room.close();
}
const count = (list) => list.filter((v) => v > 0).length;
const jobs = [
  () => board('boxes.html', 'Box It', { turns: 7, open: (s) => count(s.drawn), tap: (click, s) => click(`.line:nth-child(${26 + s.drawn.findIndex((d) => !d)})`) }),
  () => board('flip.html', 'Sun and Moon', { turns: 7, open: (s) => count(s.cells) - 4, tap: (click, s) => click(`.sq:nth-child(${s.can[0] + 1})`) }),
  () => board('snakes.html', 'Snakes and Ladders', { turns: 5, open: (s) => s.rolls, tap: (click) => click('#die:not(:disabled)') }),
  sketch,
  finish,
];
// "sketch" or "boards" runs only that part, so both can run at the same time
if (process.argv[3]) jobs.splice(0, jobs.length, ...jobs.filter((j) => (j === sketch) === (process.argv[3] === 'sketch')));
try {
  // Two at a time, so the computer keeps up
  const next = async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) await j();
  };
  await Promise.all([next(), next()]);
} catch (e) {
  check('no crash', false, e.message.slice(0, 400));
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
