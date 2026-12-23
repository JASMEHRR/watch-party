// How often, and how fast, does a friend get connected? About 1 join in 7 never did before src/steadylink.ts.
//   node tests/joins.mjs <url> [rounds] [quick|slow] [tag]
import { launch, person, join, sleep } from './helpers.mjs';
const [url, rounds = '4', way = 'quick', tag = ''] = process.argv.slice(2);
const bs = await Promise.all([launch(), launch()]);
for (let i = 0; i < Number(rounds); i++) {
  const h = await person(bs[0], 'h'), f = await person(bs[1], 'f', { pro: false });
  const socks = { h: new Map(), f: new Map() };
  for (const [p, n] of [[h, 'h'], [f, 'f']]) p.on('websocket', (w) => {
    const u = new URL(w.url()).host;
    socks[n].set(u, 'open');
    w.on('close', () => socks[n].set(u, 'closed'));
    w.on('socketerror', () => socks[n].set(u, 'failed'));
    w.on('framereceived', (m) => socks[n].get(u) === 'open' && socks[n].set(u, 'heard'));
  });
  try {
    await join(h, 'Host', url, { cam: false, mic: false });
    await h.waitForFunction(() => document.querySelector('#status').textContent.includes('captain'), null, { timeout: 25000 });
    const t = Date.now();
    if (way === 'slow') {
      await f.goto(h.url());
      await sleep(4000);
      await f.fill('#name-input', 'Friend');
      await f.click('#lobby-btn');
    } else await join(f, 'Friend', h.url(), { cam: false, mic: false });
    const ok = await f.waitForFunction(() => document.querySelector('#status').textContent.includes('2 aboard'), null, { timeout: 30000 }).then(() => true, () => false);
    const heard = (n) => `${[...socks[n].values()].filter((x) => x === 'heard').length} of ${socks[n].size} relays`;
    console.log(tag, ok ? `connected in ${((Date.now() - t) / 1000).toFixed(1)} s` : 'NEVER in 30 s', '| host', heard('h'), '| friend', heard('f'), ok ? '' : JSON.stringify([[...socks.h], [...socks.f]]) + (await f.textContent('#status')));
  } catch (e) { console.log(tag, 'ERR', e.message.slice(0, 160)); }
  await Promise.all([h.context().close(), f.context().close()]);
}
await Promise.all(bs.map((b) => b.close()));
