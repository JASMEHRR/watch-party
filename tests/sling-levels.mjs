// Pinch Shot levels: every tower stands still on its own, and a simple aiming robot can clear it. Runs the real game
// code in Node with a fast clock (no browser). Prints each level's win rate so the difficulty climbs sensibly.
// node tests/sling-levels.mjs [attempts per level]
import { LEVELS, PinchShot } from '../src/sling.ts';
import { makeChecker } from './helpers.mjs';

const { check, state } = makeChecker();
const ATTEMPTS = Number(process.argv[2]) || 60;
const STEP = 1000 / 60;
const G = 0.001 * STEP * STEP; // matter-js gravity per step, squared
const POWER = 0.13;
const MAX_SPEED = 170 * POWER;
const ANCHOR = { x: 290, y: 600 };

let seed = 1;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function fresh(level) {
  const g = new PinchShot(level);
  g.soundOn = false;
  let t = 1000;
  g.clock = () => t;
  g.load(level);
  return { g, run: (ms) => { for (const end = t + ms; t < end; ) { t += STEP; g.update(t); } }, now: () => t, tick: () => { t += STEP; g.update(t); } };
}

/** A launch that passes through (tx, ty), or null. */
function aim(tx, ty) {
  for (let k = 0; k < 30; k++) {
    const th = ((rand() < 0.5 ? 8 + rand() * 35 : 40 + rand() * 32) * Math.PI) / 180;
    let s = 0;
    let start = ANCHOR;
    for (let i = 0; i < 3; i++) {
      const dx = tx - start.x;
      const dy = ty - start.y;
      const den = 2 * Math.cos(th) ** 2 * (dy + dx * Math.tan(th));
      if (den <= 0) break;
      s = Math.sqrt((G * dx * dx) / den);
      start = { x: ANCHOR.x - (s * Math.cos(th)) / POWER, y: ANCHOR.y + (s * Math.sin(th)) / POWER };
    }
    if (s > 0 && s <= MAX_SPEED) return { x: (-s * Math.cos(th)) / POWER, y: (s * Math.sin(th)) / POWER };
  }
  return null;
}

function attempt(level) {
  const w = fresh(level);
  const { g } = w;
  w.run(1500);
  let guard = 0;
  while (g.state().phase === 'aim' && guard++ < 20) {
    const pieces = g.layout();
    const cores = pieces.filter((p) => p.kind === 'core');
    if (!cores.length) {
      w.run(1300); // the last one just went: the tower is about to be done
      continue;
    }
    const pool = rand() < 0.7 ? cores : pieces;
    const tg = pool[Math.floor(rand() * pool.length)];
    const pull = aim(tg.x + (rand() - 0.5) * 30, tg.y + (rand() - 0.5) * 30);
    if (!pull) continue;
    g.pointer('down', { x: 0, y: 0 }, w.now());
    g.pointer('move', { x: pull.x / 2.2, y: pull.y / 2.2 }, w.now());
    g.pointer('up', { x: pull.x / 2.2, y: pull.y / 2.2 }, w.now());
    for (let i = 0; i < 700 && g.state().phase === 'flying'; i++) w.tick();
    w.run(500);
  }
  return g.state().phase === 'won' || g.state().phase === 'done';
}

const rates = [];
for (let level = 0; level < LEVELS.length; level++) {
  const w = fresh(level);
  const before = w.g.layout();
  w.run(4000);
  const after = w.g.layout();
  const moved = after.length === before.length ? Math.max(...after.map((p, i) => Math.hypot(p.x - before[i].x, p.y - before[i].y))) : Infinity;
  check(`${LEVELS[level].name}: stands still on its own`, moved < 6, `moved ${moved.toFixed(1)} px, ${before.length - after.length} broke`);
  let wins = 0;
  for (let a = 0; a < ATTEMPTS; a++) if (attempt(level)) wins++;
  rates.push(wins / ATTEMPTS);
  check(`${LEVELS[level].name}: the robot can clear it`, wins > 0, `${wins}/${ATTEMPTS} won`);
}
console.log('win rates:', rates.map((r, i) => `${i + 1}:${Math.round(r * 100)}%`).join(' '));
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
