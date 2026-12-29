// Land Grab, the rules (in Node): loops claim land, trails can be cut, and the computer's boats play whole games.
// Usage: node tests/land-engine.mjs
import { makeChecker } from './helpers.mjs';
import { ALL, BACK_IN, Land, REACH, SIZE, STEP, eachRun, inside } from '../src/land-engine.ts';

const { check, state } = makeChecker();
const seeded = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const run = (g, s) => { for (let t = 0; t < s; t += STEP) g.step(); };
const count = (g, who) => g.grid.reduce((n, v) => n + (v === who + 1), 0);
{
  const g = new Land([null, null], 60, seeded(3));
  const [a, b] = g.boats;
  Object.assign(b, { x: 20, y: SIZE / 2 }); // out of the way
  const was = a.land;
  for (const [w, s] of [[0, 0.8], [Math.PI / 2, 0.8], [Math.PI, 0.8], [-Math.PI / 2, 1]]) { a.want = w; b.want += 1.5; run(g, s); if (!a.out && a.land > was) break; }
  check('a closed loop claims the land inside it', a.land > was + 60 && !a.out && !a.trail.length, `${was} to ${a.land}`);
  check('the count is the squares on the sheet', a.land === count(g, 0));
}
{
  const g = new Land([null, null], 60, seeded(5));
  const [a, b] = g.boats;
  Object.assign(a, { x: 60, y: 90, a: 0, want: 0, out: true, trail: Array.from({ length: 30 }, (_, i) => [40 + i * 0.7, 90]) });
  Object.assign(b, { x: 50, y: 86, a: Math.PI / 2, want: Math.PI / 2 });
  g.news = [];
  run(g, 0.4);
  check('running over a trail takes that boat out', !a.alive && b.alive && b.cuts === 1 && g.news.some((n) => n.t === 'out' && n.who === 0 && n.by === 1));
  check('its land is free again', count(g, 0) === 0);
  run(g, BACK_IN);
  check('and it comes back with a bit of land', a.alive && a.land > 40);
}
{
  const g = new Land([null, null], 60, seeded(7));
  const a = g.boats[0];
  a.want = 0; run(g, 1.2);
  for (let i = 0; i < 90 && a.alive; i++) { a.want = a.a + 1; g.step(); }
  check('your own trail takes you out too', !a.alive && g.news.some((n) => n.t === 'out' && n.who === 0 && n.by === 0));
}
let stray = 0;
let wrong = 0;
let slow = 0;
const shares = [];
const wins = { easy: 0, normal: 0, hard: 0 };
const cuts = { easy: 0, normal: 0, hard: 0 };
const t0 = performance.now();
for (let s = 1; s <= 6; s++) {
  const who = ['easy', 'normal', 'hard', 'easy', 'normal', 'hard', 'easy', 'normal', 'hard'];
  const g = new Land(who, 180, seeded(s * 77));
  const copy = new Uint8Array(SIZE * SIZE);
  while (!g.over) {
    const t = performance.now();
    g.step();
    slow = Math.max(slow, performance.now() - t);
    for (const n of g.news) {
      if (n.t === 'out') { for (let c = 0; c < copy.length; c++) if (copy[c] === n.who + 1) copy[c] = 0; } else eachRun(n.runs, (c) => (copy[c] = n.who + 1));
    }
    g.news = [];
    for (const b of g.boats) if (!Number.isFinite(b.x + b.y + b.a) || Math.hypot(b.x - SIZE / 2, b.y - SIZE / 2) > REACH + 0.01) stray++;
  }
  g.boats.forEach((b, i) => { if (b.land !== count(g, i)) wrong++; });
  if (copy.some((v, i) => v !== g.grid[i])) wrong++;
  if (g.grid.some((v, c) => v && !inside((c % SIZE) + 0.5, Math.floor(c / SIZE) + 0.5))) wrong++;
  const top = g.boats.map((b, i) => [b.land, i]).sort((x, y) => y[0] - x[0])[0];
  wins[who[top[1]]]++;
  g.boats.forEach((b, i) => (cuts[who[i]] += b.cuts));
  shares.push(`${Math.round((top[0] / ALL) * 100)}%`);
}
check('no boat leaves the sheet', !stray);
check('the news alone rebuild the same sheet on every other screen', !wrong, `${wrong} wrong`);
const each = (performance.now() - t0) / (6 * 180 * 60);
check('a step takes well under a millisecond', each < 0.5, `${each.toFixed(3)} ms, slowest ${slow.toFixed(1)} ms`);
check('hard wins more than easy', wins.hard > wins.easy && cuts.hard > cuts.easy, JSON.stringify({ wins, cuts, shares }));
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
