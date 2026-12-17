// Eight Ball rules and physics, run straight in Node (no browser).
import { Game, rack, rng, runOut, choosePlan, groupOf, R, W, H, FOOT_SPOT } from '../src/pool-engine.ts';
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

console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
