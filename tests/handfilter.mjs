// The hand steadier (src/handfilter.ts): a still hand with camera shake stays still, a fast move is not late.
// node tests/handfilter.mjs
import { Glide, OneEuro } from '../src/handfilter.ts';
import { makeChecker } from './helpers.mjs';

const { check, state } = makeChecker();
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);

// A still hand: camera readings shake by up to 0.6% of the picture, 25 readings a second.
{
  const f = new OneEuro();
  const raw = [];
  const out = [];
  for (let i = 0; i < 100; i++) {
    const p = { x: 0.5 + rand() * 0.012, y: 0.5 + rand() * 0.012 };
    raw.push(p);
    out.push(f.filter(p, i * 40));
  }
  const spread = (ps) => Math.max(...ps.slice(20).map((p) => Math.hypot(p.x - 0.5, p.y - 0.5)));
  const before = spread(raw);
  const after = spread(out);
  check('a still hand shakes at least 3 times less', after * 3 <= before, `${(before * 1000).toFixed(1)} to ${(after * 1000).toFixed(1)} thousandths`);
}
// A fast sweep across half the picture in 0.4 s: the filtered point keeps up.
{
  const f = new OneEuro();
  let lag = 0;
  for (let i = 0; i <= 10; i++) {
    const x = 0.25 + (0.5 * i) / 10;
    const o = f.filter({ x, y: 0.5 }, i * 40);
    if (i === 10) lag = x - o.x;
  }
  check('a fast move is less than 5% of the picture behind', lag < 0.05, `${(lag * 100).toFixed(1)}%`);
}
// Glide: 60 drawn frames a second between 25 readings a second move in small even steps.
{
  const g = new Glide();
  g.step({ x: 0, y: 0 }, 16);
  const steps = [];
  let last = 0;
  for (let i = 1; i <= 3; i++) {
    const p = g.step({ x: 100, y: 0 }, 16);
    steps.push(p.x - last);
    last = p.x;
  }
  check('the drawn point moves part of the way each frame, not in one jump', steps[0] < 50 && steps.every((s) => s > 0), steps.map((s) => s.toFixed(0)).join(', '));
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
