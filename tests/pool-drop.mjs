// A ball that goes in a pocket falls: it keeps its way, tips over the edge, drops faster and faster, and stays in the hole.
// Usage: node tests/pool-drop.mjs [http://localhost:4173/]
import { launch, makeChecker, sleep, waitFor } from './helpers.mjs';

const siteUrl = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const { check, state } = makeChecker();
const shots = 'E:/imp/scratch/watch-party/shots';
const browser = await launch();
const p = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto(siteUrl + 'pool.html');
await p.click('#vs-friend').catch(() => p.click('text=Two players here'));
await sleep(500);
for (const [name, ball] of [['slow into a corner', [3, 60, 58, -170, -166]], ['hard into a corner', [5, 200, 200, -1500, -1500]], ['into the middle', [6, 540, 60, -200, -300]]]) {
  await p.evaluate((b) => {
    window.trail = [];
    window.opiPool.lay([b]);
    const t0 = performance.now();
    const f = () => {
      const d = window.opiPool.drops()[0];
      if (d) window.trail.push({ t: performance.now() - t0, ...d });
      if (performance.now() - t0 < 2600) requestAnimationFrame(f);
    };
    f();
  }, ball);
  if (name.startsWith('slow')) {
    await waitFor(() => p.evaluate(() => window.opiPool.drops().length), 2500, 10);
    for (let i = 0; i < 5; i++) await p.screenshot({ path: `${shots}/drop-${i}.png`, clip: { x: 80, y: 60, width: 140, height: 140 } });
  }
  await sleep(2700);
  const trail = await p.evaluate(() => window.trail);
  const deep = trail.map((d) => d.z);
  const ms = trail.length ? trail.at(-1).t - trail[0].t : 0;
  const speeds = trail.map((d) => d.vz);
  check(`${name}: it falls, faster and faster`, trail.length > 6 && deep.every((z, i) => !i || z >= deep[i - 1]) && speeds.at(-1) > speeds[0] * 3, `${Math.round(ms)} ms, ${trail.length} pictures, depth ${deep.filter((_, i) => i % 4 === 0).map(Math.round)}`);
  check(`${name}: it takes as long as a fall does`, ms > 180 && ms < 900, `${Math.round(ms)} ms`);
  check(`${name}: below the cloth it stays inside the hole`, trail.filter((d) => d.z > 14).every((d) => d.out < d.r), JSON.stringify(trail.filter((d) => d.z > 14 && d.out >= d.r).slice(0, 2)));
  check(`${name}: it does not head straight for the middle`, trail.some((d) => d.z > 40 && d.out > 2));
}
check('no page errors', !errors.length, errors.join(' | '));
await browser.close();
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
