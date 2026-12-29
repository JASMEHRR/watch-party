// Stock School: the made-up market adds up, every lesson step is sound, and the page: tasks, buying, waiting orders,
// saved money and what the others in the room see.
// Usage: node tests/stocks.mjs [siteUrl]
import { launch, waitFor, makeChecker, sleep } from './helpers.mjs';
import { gameRoom } from './gameroom.mjs';
import { Market, COMPANIES, FUND, FEE, CASH, isSaved } from '../src/market-engine.ts';
import { UNITS } from '../src/stocks-lessons.ts';

const siteUrl = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const { check, state } = makeChecker();
const soon = (fn, ms = 6000) => waitFor(fn, ms, 50);
const near = (a, b, d = 0.02) => Math.abs(a - b) <= d;

// ---- The market
const m = new Market(7);
const p0 = m.price('MARI');
check('you start with one lakh', m.cash === CASH && m.day === 0 && m.worth() === CASH);
check('buying costs the price and the fee', m.trade('MARI', 'buy', 10) === null && near(m.cash, CASH - 10 * p0 * (1 + FEE)));
check('you cannot sell what you do not have', !!m.trade('BANY', 'sell', 1) && !!m.trade('MARI', 'sell', 11));
check('you cannot spend more than you have', !!m.trade('MARI', 'buy', m.most('MARI') + 1) && m.trade('MARI', 'buy', m.most('MARI')) === null && m.cash >= 0);
check('odd amounts are refused', [0, -3, 1.5, NaN].every((n) => m.trade('MARI', 'buy', n) !== null));
const all = m.held.MARI.n;
m.trade('MARI', 'sell', all);
check('selling all gives it back, less the costs', !m.held.MARI && m.cash < CASH && m.cash > CASH * 0.997);
const fills = [];
for (let seed = 1; seed <= 12; seed++) {
  const g = new Market(seed);
  const limit = g.price('SPAR') * 0.97;
  g.wait({ id: 'SPAR', side: 'buy', n: 5, limit });
  for (let i = 0; i < 400; i++)
    if (g.next().length) {
      fills.push(g.price('SPAR') <= limit && g.held.SPAR.n === 5 && !g.orders.length);
      break;
    }
}
check('a waiting order goes through only at my price or better', fills.length > 6 && fills.every(Boolean), `${fills.length} of 12 markets got there`);
for (let i = 0; i < 30; i++) m.next();
const copy = new Market(7, JSON.parse(JSON.stringify(m.save())));
check('a saved market comes back the same', copy.day === m.day && copy.worth() === m.worth() && copy.price('FIRE') === m.price('FIRE'));
check('broken saves are refused', isSaved(JSON.parse(JSON.stringify(m.save()))) && [null, {}, { ...m.save(), day: -1 }, { ...m.save(), held: { NOPE: { n: 1, paid: 1 } } }, { ...m.save(), cash: 'x' }].every((x) => !isSaved(x)));
const years = [];
let lowest = Infinity;
let fundWild = 0;
let oneWild = 0;
for (let s = 1; s <= 60; s++) {
  const g = new Market(s * 977);
  for (let i = 0; i < 250; i++) g.next();
  years.push(g.result().fund);
  const swing = (id) => g.prices[id].slice(1).reduce((a, v, i) => a + Math.abs(v / g.prices[id][i] - 1), 0) / 340;
  fundWild += swing(FUND);
  oneWild += COMPANIES.reduce((a, c) => a + swing(c.id), 0) / COMPANIES.length;
  for (const c of COMPANIES) lowest = Math.min(lowest, ...g.prices[c.id]);
}
const mean = years.reduce((a, b) => a + b) / years.length;
check('years are believable: some up, some down', mean > -0.03 && mean < 0.2 && years.some((y) => y < 0) && years.some((y) => y > 0.1) && Math.max(...years) < 1, `mean ${(mean * 100).toFixed(1)}%, from ${(Math.min(...years) * 100).toFixed(0)}% to ${(Math.max(...years) * 100).toFixed(0)}%`);
check('the fund is calmer than single companies', fundWild < oneWild * 0.8 && lowest >= 1);

// ---- The lessons
const wrong = [];
const lessons = UNITS.flatMap((u) => u.lessons);
for (const l of lessons)
  l.steps.forEach((s, i) => {
    const bad = (t) => wrong.push(`${l.id} ${i + 1}: ${t}`);
    if (s.k === 'pick' && (!(s.ok < s.options.length) || new Set(s.options).size !== s.options.length)) bad('options');
    if (s.k === 'pairs' && new Set(s.pairs.flat()).size !== s.pairs.length * 2) bad('the same word twice');
    if (s.k === 'do' && s.task === 'tap') {
      const d = s.data.split(',').map(Number);
      if ([s.answer].flat().some((a) => !(a >= 0 && a < d.length))) bad('answer');
      if (/lowest/.test(s.q) && d[s.answer] !== Math.min(...d)) bad('not the lowest');
      if (/excited/.test(s.q) && d[s.answer] !== Math.max(...d)) bad('not the top');
      if (/bad news/.test(s.q) && d.slice(1).reduce((b, v, k) => (v - d[k] < d[b + 1] - d[b] ? k : b), 0) + 1 !== s.answer) bad('not the biggest fall');
    }
  });
check('every lesson step is sound', !wrong.length, wrong.join('; '));
check('every wrong answer is explained', lessons.every((l) => l.steps.every((s) => s.k === 'say' || s.k === 'pairs' || s.why.length > 10)));
check('it never tells anyone what to buy', !/you should (buy|sell)|best share|we recommend/i.test(JSON.stringify(UNITS)));

// ---- The page
const browser = await launch();
const errors = [];
async function lessonsPage() {
  const q = await (await browser.newContext({ viewport: { width: 1100, height: 700 } })).newPage();
  q.setDefaultTimeout(6000);
  q.on('pageerror', (e) => errors.push(e.message));
  await q.goto(siteUrl + 'stocks.html');
  check('the path says it is not advice', /not what to buy/.test(await q.textContent('.path-foot')));
  /** Goes through a whole lesson with the right answers. */
  const through = async (id) => {
    const l = lessons.find((x) => x.id === id);
    await q.evaluate((x) => window.opiGame.open(x), id);
    for (const s of l.steps) {
      if (s.k === 'pick') await q.click(`.option[data-i="${s.ok}"]`);
      else if (s.k === 'pairs')
        for (let i = 0; i < s.pairs.length; i++) {
          await q.click(`.option[data-side="0"][data-i="${i}"]`);
          await q.click(`.option[data-side="1"][data-i="${i}"]`);
        }
      else if (s.task === 'tap') {
        const b = await (await q.$(`.dot[data-i="${[s.answer].flat()[0]}"]`)).boundingBox();
        const g = await (await q.$('.plot')).boundingBox();
        await q.mouse.click(b.x + 8, g.y + g.height / 2);
      } else if (s.task === 'split') {
        for (const [i, v] of [2000, 2000, 2000, 2000, 2000].entries()) await q.locator('.sliders input').nth(i).fill(String(v));
        await q.click('.task .go');
      } else if (s.task === 'years') {
        await q.locator('.years input').fill('4');
        await q.click('.task .go');
        check('too few years is explained', /Longer/.test(await q.textContent('.note')));
        await q.locator('.years input').fill('9');
        await q.click('.task .go');
      }
      await q.click('.player-foot .go');
    }
    // Something answered at the second try comes back once
    if (id === 'compound') {
      await q.locator('.years input').fill('9');
      await q.click('.task .go');
      await q.click('.player-foot .go');
    }
    return q.textContent('.big-stars');
  };
  const stars = [];
  for (const l of lessons) stars.push(await through(l.id));
  check('every lesson can be finished', stars.every((s, i) => s === (lessons[i].id === 'compound' ? '★★☆' : '★★★')), stars.join(' '));
  await q.click('.player-foot .go');
  const c = await q.evaluate(() => window.opiGame.course());
  check('the whole course is done', c.done === c.all && c.all === lessons.length, JSON.stringify(c));
}
async function phone() {
  const q = await (await browser.newContext({ viewport: { width: 390, height: 780 } })).newPage();
  q.setDefaultTimeout(6000);
  q.on('pageerror', (e) => errors.push(e.message));
  await q.goto(siteUrl + 'stocks.html');
  await q.click('.tabs [data-view=play]');
  const s = () => q.evaluate(() => window.opiGame.state());
  await q.fill('#count', '20');
  await q.click('.ticket [value=buy]');
  check('buying works', (await s()).held.MARI?.n === 20);
  await q.click('[data-kind=limit]');
  await q.fill('#limit', '1');
  await q.click('.ticket [value=buy]');
  await q.click('#next');
  check('an order at my price waits', (await s()).orders === 1 && (await s()).day === 1);
  await q.fill('#count', '9999');
  await q.click('.ticket [value=sell]');
  check('selling too many is refused in words', /cannot sell more/.test(await q.textContent('#told')));
  await q.click('#run');
  await soon(async () => (await s()).day >= 3);
  await q.click('#run');
  const before = await s();
  await q.reload();
  await q.click('.tabs [data-view=play]');
  check('the money is there after a reload', (await s()).worth === before.worth && (await s()).day === before.day);
  check('nothing sticks out on a phone', await q.evaluate(() => document.querySelector('.desk').scrollWidth <= innerWidth));
}
async function room() {
  const r = gameRoom(browser, siteUrl, 'stocks.html');
  const [ann, ben] = [await r.sit('a', 'Ann'), await r.sit('b', 'Ben')];
  for (const x of [ann, ben]) await x.click('.tabs [data-view=play]');
  await ann.click('#next');
  check('the room sees how everyone does', !!(await soon(async () => /Ann: .*day 1/.test(await ben.text('#others-list')))));
  await ben.send({ t: 'how', me: 'x', day: 2 });
  await sleep(150);
  check('nonsense from outside is ignored', !/NaN|x/.test((await ann.text('#others-list')).replace(/on day/g, '')));
  errors.push(...r.errors);
}
await Promise.all([lessonsPage(), phone(), room()].map((x) => x.catch((e) => check('no crash', false, String(e?.stack ?? e).slice(0, 500)))));
check('no page errors', !errors.length, errors.join(' | '));
await browser.close();
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
