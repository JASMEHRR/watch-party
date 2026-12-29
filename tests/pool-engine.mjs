// Eight Ball rules and physics, run straight in Node (no browser).
import { Game, rack, rng, runOut, choosePlan, preview, groupOf, R, W, H, FOOT_SPOT } from '../src/pool-engine.ts';
import { makeChecker } from './helpers.mjs';

const { check, state } = makeChecker();
const players = (computer = false) => [
  { name: 'Ann', group: null, computer: false },
  { name: 'Ben', group: null, computer },
];
/** A game with only the named balls on the table, at the given spots. */
function setup(spots, opts = {}) {
  const g = new Game(players(), rng(7));
  for (const b of g.balls) {
    const s = spots[b.id];
    if (s) Object.assign(b, { x: s[0], y: s[1], potted: false });
    else if (b.id !== 0) b.potted = true;
  }
  g.breakShot = false;
  g.ballInHand = null;
  Object.assign(g, opts);
  return g;
}
const aimAt = (g, x, y) => Math.atan2(y - g.cue.y, x - g.cue.x);

// The rack
const balls = rack(rng(3));
check('the rack has the white and 15 balls', balls.length === 16 && new Set(balls.map((b) => b.id)).size === 16);
let overlap = false;
for (const a of balls) for (const b of balls) if (a !== b && Math.hypot(a.x - b.x, a.y - b.y) < 2 * R) overlap = true;
check('no balls overlap in the rack', !overlap);
const eight = balls.find((b) => b.id === 8);
check('the eight sits in the middle of the third row', Math.abs(eight.x - (FOOT_SPOT.x + 2 * Math.sqrt(3) * (R + 0.15))) < 0.01 && Math.abs(eight.y - FOOT_SPOT.y) < 0.01);
const back = balls.slice(11).filter((_, i) => i === 0 || i === 4).map((b) => groupOf(b.id));
check('the back corners are a solid and a stripe', back.includes('solids') && back.includes('stripes'), back.join());

// The break
for (const seed of [1, 2, 3, 4, 5]) {
  const g = new Game(players(), rng(seed));
  g.shoot(0, 1);
  g.finish();
  const onTable = g.balls.every((b) => b.potted || (b.x >= 0 && b.x <= W && b.y >= 0 && b.y <= H));
  if (seed === 1) check('a full break spreads the rack and everything stops on the table', g.phase !== 'rolling' && onTable);
  if (!onTable) check(`break ${seed} keeps balls on the table`, false);
}
const spread = new Game(players(), rng(1));
const before = spread.balls.map((b) => [b.x, b.y]);
spread.shoot(0, 1);
spread.finish();
check('the break moves the rack', spread.balls.filter((b, i) => b.id && Math.hypot(b.x - before[i][0], b.y - before[i][1]) > 20).length >= 8);

let most = 0;
let same = true;
for (const seed of [1, 2, 3, 4, 5, 6]) {
  const a = new Game(players(), rng(seed));
  const b = new Game(players(), rng(seed));
  const from = a.balls.map((x) => [x.x, x.y]);
  a.shoot(0.01 * seed, 1);
  b.strike(a.cue.vx, a.cue.vy, { x: 0, y: 0 });
  while (a.phase === 'rolling') a.advance(1 / 60);
  while (b.phase === 'rolling') b.advance(1 / 144); // another screen, another speed
  same &&= a.balls.every((x, i) => x.x === b.balls[i].x && x.y === b.balls[i].y && x.potted === b.balls[i].potted);
  most += a.balls.filter((x, i) => x.id && (x.potted || Math.hypot(x.x - from[i][0], x.y - from[i][1]) > 60)).length;
}
check('a full break leaves no clump behind', most / 6 >= 13, String(most / 6));
check('two browsers get exactly the same break', same);

// Sinking a ball sets the groups and keeps the turn
let g = setup({ 0: [300, 250], 3: [700, 250], 12: [500, 100] });
g.shoot(aimAt(g, 1000, 250), 0.5);
// Nothing in line with a pocket at 0 degrees: send ball 3 into the right middle? Aim it at the corner instead.
g = setup({ 0: [300, 300], 3: [800, 400], 12: [500, 100] });
const toCorner = Math.atan2(H - 400, W - 800);
const ghost = [800 - Math.cos(toCorner) * 2 * R, 400 - Math.sin(toCorner) * 2 * R];
g.shoot(aimAt(g, ghost[0], ghost[1]), 0.6);
g.finish();
check('a straight shot sinks the ball', g.balls.find((b) => b.id === 3).potted, g.message);
check('the first ball sunk gives the shooter that group', g.players[0].group === 'solids' && g.players[1].group === 'stripes');
check('sinking your own ball keeps your turn', g.turn === 0);

// Scratch is a foul: ball in hand for the other player
g = setup({ 0: [960, 460], 3: [300, 300] });
g.players[0].group = 'solids';
g.players[1].group = 'stripes';
g.shoot(aimAt(g, W, H), 0.4);
g.finish();
check('sinking the white is a foul that passes the turn with ball in hand', g.turn === 1 && g.ballInHand === 'anywhere' && !g.cue.potted, g.message);

// Hitting the other group first is a foul
g = setup({ 0: [300, 250], 3: [100, 100], 12: [600, 250] });
g.players[0].group = 'solids';
g.players[1].group = 'stripes';
g.shoot(0, 0.4);
g.finish();
check('hitting the other group first is a foul', g.turn === 1 && g.ballInHand === 'anywhere', g.message);

// The eight too early loses
g = setup({ 0: [300, 300], 8: [800, 400], 3: [100, 100] });
g.players[0].group = 'solids';
g.players[1].group = 'stripes';
g.shoot(aimAt(g, ghost[0], ghost[1]), 0.6);
g.finish();
check('sinking the eight before your group is cleared loses', g.winner === 1, g.message);

// The eight after clearing your group wins
g = setup({ 0: [300, 300], 8: [800, 400], 12: [100, 100] });
g.players[0].group = 'solids';
g.players[1].group = 'stripes';
g.shoot(aimAt(g, ghost[0], ghost[1]), 0.6);
g.finish();
check('sinking the eight after clearing your group wins', g.winner === 0, g.message);

// The eight and the white both go down: that has its own name
const both = setup({ 0: [900, 400], 8: [940, 440] });
both.players[0].group = 'solids';
both.players[1].group = 'stripes';
both.shoot(Math.PI / 4, 0.7, { x: 0, y: 1 });
both.finish();
check('the white following the eight down is called a scratch on the eight', both.winner === 1 && both.message === 'Ann scratched on the eight. Ben wins!', both.message);

// Placing the white
g = new Game(players(), rng(2));
check('on the break the white stays behind the head line', !g.placeCue(400, 250) && g.placeCue(200, 150));

// The computer finds an easy pot
let made = 0;
for (let i = 0; i < 5; i++) {
  const c = setup({ 0: [300, 300], 3: [800, 400], 12: [200, 100] });
  c.players[0].group = 'solids';
  c.players[1].group = 'stripes';
  const plan = choosePlan(c, rng(10 + i));
  c.shoot(plan.angle, plan.power);
  c.finish();
  if (c.balls.find((b) => b.id === 3).potted && !c.balls[0].potted) made++;
}
check('the computer sinks an easy ball most of the time', made >= 4, `${made}/5`);

// A full game between two computers ends with a winner
let ended = 0;
const t0 = Date.now();
for (const seed of [11, 12, 13]) {
  const cg = new Game(players(), rng(seed));
  const r = rng(seed + 100);
  for (let shots = 0; shots < 200 && cg.winner === null; shots++) {
    const plan = choosePlan(cg, r);
    if (plan.place) cg.placeCue(plan.place.x, plan.place.y);
    cg.shoot(plan.angle, plan.power);
    cg.finish();
  }
  if (cg.winner !== null) ended++;
}
check('games between two computers finish', ended === 3, `${ended}/3 in ${Date.now() - t0} ms`);

// Runs out on its own
const lone = rack(rng(9));
lone[0].vx = 1500;
runOut(lone);
check('runOut leaves every ball still', lone.every((b) => b.vx === 0 && b.vy === 0));

// Spin: follow goes on after the hit, draw comes back, side spin changes the way off a cushion
const spun = (y) => {
  const t = setup({ 0: [300, 250], 3: [500, 250] });
  t.shoot(0, 0.35, { x: 0, y });
  let hitAt = null;
  let next = null;
  while (t.phase === 'rolling') {
    t.advance(1 / 120);
    if (t.events.hits && hitAt === null) hitAt = t.cue.x;
    if (hitAt !== null && next === null && Math.abs(t.cue.x - hitAt) > 40) next = Math.sign(t.cue.x - hitAt);
  }
  return next;
};
check('follow sends the white on after the hit', spun(1) === 1);
check('draw brings the white back', spun(-1) === -1);
const offRail = (x) => {
  const t = setup({ 0: [500, 250], 3: [100, 450] });
  t.shoot(-Math.PI / 2 + 0.2, 0.4, { x, y: 0 });
  while (t.phase === 'rolling' && !t.events.rails) t.advance(1 / 240);
  return Math.atan2(t.cue.vx, t.cue.vy);
};
check('side spin opens or closes the way off a cushion', offRail(1) > offRail(0) + 0.1 && offRail(-1) < offRail(0) - 0.1);

// The aim line says exactly where the struck ball goes
let off = 0;
const r = rng(5);
for (let i = 0; i < 200; i++) {
  const t = setup({ 0: [150 + r() * 300, 100 + r() * 300], 3: [550 + r() * 300, 100 + r() * 300] });
  const o = t.balls.find((b) => b.id === 3);
  const a = aimAt(t, o.x, o.y) + ((r() - 0.5) * 3.4 * R) / Math.hypot(o.x - t.cue.x, o.y - t.cue.y);
  const pv = preview(t.balls, a, 0.8);
  if (!pv.ball) continue;
  t.shoot(a, 0.8);
  while (t.phase === 'rolling' && !t.events.hits) t.advance(1 / 240);
  const d = Math.atan2(o.vy, o.vx) - Math.atan2(pv.ball.y - pv.y, pv.ball.x - pv.x);
  off = Math.max(off, Math.abs(Math.atan2(Math.sin(d), Math.cos(d))));
}
check('the aim line matches the shot to within a tenth of a degree', off < 0.0017, String(off));

// The clock
const slow = setup({ 0: [300, 250], 3: [500, 250], 12: [600, 100] });
slow.timeout();
check('running out of time gives the other player the white anywhere', slow.turn === 1 && slow.ballInHand === 'anywhere' && slow.phase === 'aim', slow.message);
const soft = setup({ 0: [300, 250], 3: [400, 250], 12: [600, 100] });
soft.shoot(0, 0.12);
soft.finish();
check('a hit where nothing reaches a cushion is a foul', soft.turn === 1 && soft.message.includes('cushion'), soft.message);

// Thin cuts at every power: the white has to hit what the aim line says it hits, and send it the way the line shows
let through = 0;
let wide = 0;
let thin = 0;
const dice = rng(42);
for (let i = 0; i < 3000; i++) {
  const [bx, by] = [100 + dice() * 800, 100 + dice() * 300];
  const far = 60 + dice() * 300;
  const way = dice() * Math.PI * 2;
  const [cx, cy] = [bx - Math.cos(way) * far, by - Math.sin(way) * far];
  if (cx < R || cx > W - R || cy < R || cy > H - R) continue;
  const g = setup({ 0: [cx, cy], 3: [bx, by] });
  const cut = ((40 + dice() * 45) * Math.PI) / 180;
  const angle = way + Math.asin((Math.sin(cut) * 2 * R) / far);
  const pv = preview(g.balls, angle, 1);
  if (!pv.ball || pv.object.length < 2) continue;
  g.shoot(angle, 1);
  while (g.phase === 'rolling' && !g.events.hits && !g.events.rails) g.advance(1 / 240);
  thin++;
  if (!g.events.hits) through++;
  else {
    const b = g.balls.find((x) => x.id === 3);
    const d = Math.atan2(b.vy, b.vx) - Math.atan2(pv.object[1].y - pv.object[0].y, pv.object[1].x - pv.object[0].x);
    wide = Math.max(wide, Math.abs(Math.atan2(Math.sin(d), Math.cos(d))));
  }
}
check('a hard thin cut never goes through the ball', thin > 1000 && through === 0, `${through} of ${thin}`);
check('and the ball leaves exactly along the line', wide < 0.0017, String(wide));

// The same time passes on every screen, whatever its speed
const paced = [30, 60, 90, 144, 240].map((hz) => {
  const g = setup({ 0: [100, 250], 3: [900, 60] });
  g.shoot(0, 0.3);
  for (let i = 0; i < hz / 2; i++) g.advance(1 / hz);
  return g.cue.x;
});
check('balls run at the same pace on slow and fast screens', Math.max(...paced) - Math.min(...paced) < 4, paced.map((x) => x.toFixed(1)).join(' '));

console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
