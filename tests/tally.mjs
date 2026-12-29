// The running score: kept from every game, shown in the games panel, cleared on request. Also the coin sounds.
// Usage: node tests/tally.mjs [siteUrl]
import { launch, person, waitFor, makeChecker, sleep } from './helpers.mjs';

const siteUrl = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const { check, state } = makeChecker();
const shots = 'E:/imp/scratch/watch-party/shots';
const soon = (fn, ms = 6000) => waitFor(fn, ms, 50);
const browser = await launch();
const errors = [];
const p = await person(browser, 'host', { viewport: { width: 1280, height: 860 }, pro: false });
const ctx = p.context();
p.on('pageerror', (e) => errors.push(e.message));

await p.goto(siteUrl);
await p.click('#lobby-games-btn');
check('with nothing played yet it says how to start', !!(await soon(async () => (await p.textContent('#games-score')).includes('Finish a game'))));

// A real game against the computer, in the panel, until someone wins
await p.click('[data-game="four.html"]');
await soon(() => p.frames().some((x) => x.url().includes('four.html')));
const f = p.frames().find((x) => x.url().includes('four.html'));
await f.waitForFunction(() => !!window.opiGame);
await f.click('[data-level="easy"]');
await f.click('#vs-computer');
const st = () => f.evaluate(() => window.opiGame.state());
await f.hover('.col:nth-child(4)');
await sleep(300);
await p.screenshot({ path: `${shots}/four-aim.png` });
check('my coin waits above the column', await f.$eval('.col:nth-child(4)', (e) => getComputedStyle(e, '::before').opacity === '1' && Number(getComputedStyle(e, '::after').opacity) > 0.2));
const end = Date.now() + 45000;
while (!(await st()).over && Date.now() < end) {
  const s = await st();
  if (s.turn !== 0) {
    await sleep(60);
    continue;
  }
  const c = [3, 2, 4, 1, 5, 0, 6].find((x) => s.cells.slice(x * 6, x * 6 + 6).some((v) => !v));
  await f.click(`.col:nth-child(${c + 1})`);
}
const over = await st();
await sleep(900);
await p.screenshot({ path: `${shots}/four-line.png` });
await soon(() => f.isVisible('#card'));
check('the score is in the game too', over.wins[0] + over.wins[1] === (over.winner === null ? 0 : 1), JSON.stringify(over.wins));
await p.click('#games-back');
await soon(() => p.isVisible('.score-row'));
const want = over.winner === null ? ['0', '0'] : over.winner === 0 ? ['1', '0'] : ['0', '1'];
check('the panel shows it', (await p.textContent('.score-side.me b')) === want[0] && (await p.textContent('.score-side.them b')) === want[1], await p.textContent('#games-score'));
check('and so does the card of that game', over.winner === null || (await p.textContent('[data-game="four.html"] .game-score')) === `You ${want[0]}, Computer ${want[1]}`);

// Scores with several people, an older pool score, and odd data
await p.evaluate(() => {
  localStorage.setItem(
    'opi-tally',
    JSON.stringify({
      ben: { name: 'Ben', games: { 'four.html': [5, 3, 1], 'chess.html': [1, 4, 0], 'race.html': [6, 2, 0] }, run: 3, at: 50 },
      computer: { name: 'Computer', games: { 'memory.html': [2, 7, 0] }, run: -2, at: 40 },
      img: { name: '<img src=x onerror=alert(1)>', games: { 'four.html': ['x', -4, 1.5], 'chess.html': [1, 0, 0] }, run: 'no', at: 30 },
      broken: null,
    }),
  );
  localStorage.setItem('pool-record', JSON.stringify({ ben: { me: 4, them: 2, at: 60 } }));
  localStorage.setItem('race-best', JSON.stringify({ a: 31.254, b: 28.9 }));
});
await p.click('#games-sheet .sheet-x-form button');
await p.click('#lobby-games-btn');
await soon(async () => (await p.textContent('.score-side.me b')) === '16');
check('every game adds up, the pool score included', (await p.textContent('.score-side.me b')) === '16' && (await p.textContent('.score-side.them b')) === '11', await p.textContent('#games-score'));
check('it says who leads and the winning run', (await p.textContent('.score-foot p')) === 'You lead by 5. You won the last 3. 1 draw.', await p.textContent('.score-foot p'));
check('the best lap shows too', (await p.textContent('[data-game="race.html"] .own')) === 'Best lap 0:28.90');
await sleep(400);
await p.screenshot({ path: `${shots}/scores.png` });
check('a name is only ever text', (await p.$$('#games-score img')).length === 0 && (await p.$$('.score-tabs button')).length === 3);
await p.click('.score-tabs button:nth-child(2)');
check('another person can be picked', (await p.textContent('.score-foot p')) === 'Computer leads by 5. Computer won the last 2.', await p.textContent('.score-foot p'));
await p.click('.score-tabs button:nth-child(1)');
p.once('dialog', (d) => d.dismiss());
await p.click('.score-foot button');
check('clearing asks first', (await p.textContent('.score-side.me b')) === '16');
p.once('dialog', (d) => d.accept());
await p.click('.score-foot button');
check('and then clears that person only', !!(await soon(async () => !(await p.textContent('.score-tabs')).includes('Ben'))) && (await p.evaluate(() => !localStorage.getItem('pool-record').includes('ben') && localStorage.getItem('opi-tally').includes('computer'))));

// Memory: a real game against the computer lands in the same place
const m = await ctx.newPage();
m.on('pageerror', (e) => errors.push(e.message));
await m.goto(siteUrl + 'memory.html');
await m.click('[data-size="0"]');
await m.click('#vs-computer');
const { cards } = await m.evaluate(() => window.opiGame.state());
for (const face of new Set(cards)) for (const [i, c] of cards.entries()) if (c === face) await m.click(`.mcard:nth-child(${i + 1})`);
const kept = () => p.evaluate(() => JSON.parse(localStorage.getItem('opi-tally')).computer.games['memory.html'].join());
check('Memory counts too', !!(await soon(async () => (await kept()) === '3,7,0')), await kept());
check('and an open panel follows', !!(await soon(async () => (await p.textContent('.score-side.me b')) === '3')));

const phone = await person(browser, 'phone', { viewport: { width: 375, height: 760 }, pro: false });
await phone.goto(siteUrl);
await phone.evaluate((v) => localStorage.setItem('opi-tally', v), await p.evaluate(() => localStorage.getItem('opi-tally')));
await phone.click('#lobby-games-btn');
await soon(() => phone.isVisible('.score-row'));
await sleep(400);
await phone.screenshot({ path: `${shots}/scores-phone.png` });
check('it fits a phone', await phone.$eval('#games-sheet', (e) => e.scrollWidth <= e.clientWidth + 1));

// The coin sounds, rendered without speakers: heard, never clipped
const snd = await (await browser.newContext()).newPage();
await snd.addInitScript(() => {
  window.AudioContext = class {
    constructor() {
      return (window.rec ??= new OfflineAudioContext(1, 48000, 48000));
    }
  };
  Object.defineProperty(OfflineAudioContext.prototype, 'resume', { value: async () => undefined });
});
await snd.goto(siteUrl + 'four.html');
await snd.click('#vs-friend');
await snd.click('.col:nth-child(4)');
await sleep(900);
const loud = await snd.evaluate(async () => {
  const d = (await window.rec.startRendering()).getChannelData(0);
  let peak = 0;
  let last = 0;
  d.forEach((v, i) => {
    peak = Math.max(peak, Math.abs(v));
    if (Math.abs(v) > 0.01) last = i;
  });
  return { peak: +peak.toFixed(2), ms: Math.round(last / 48) };
});
check('a coin makes a sound that does not clip', loud.peak > 0.1 && loud.peak < 1, JSON.stringify(loud));

check('no page errors', !errors.length, errors.join(' | '));
await browser.close();
console.log(`${state.passed} passed, ${state.failed} failed`);
process.exitCode = state.failed ? 1 : 0;
