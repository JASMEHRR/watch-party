// The deck's leading game and rows game, at a made-up table of two, with Slow, Stop, the form and the sheet first.
// The deck is read from the private source outside this repo (OPI_DECK_SOURCE); without it this test is skipped.
// node tests/deck-new.mjs [site] [part: first, lead1, lead2, rows, days; all of them when left out]
// The parts share nothing, so they can run at the same time.
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { launch, makeChecker, sleep, waitFor } from './helpers.mjs';
import { gameRoom } from './gameroom.mjs';

const [siteUrl = 'http://localhost:4173/', part = ''] = process.argv.slice(2);
const doing = (p) => !part || part === p;
const src = process.env.OPI_DECK_SOURCE ?? 'E:/imp/private/watch-party/deck-source.mjs';
if (!existsSync(src)) {
  console.log('No private deck here (OPI_DECK_SOURCE). Skipped.');
  process.exit(0);
}
const deck = JSON.parse(JSON.stringify((await import(pathToFileURL(src).href)).default));
const lead = deck.games.find((g) => g.type === 'lead');
const rows = deck.games.find((g) => g.type === 'rows');
const days = deck.games.find((g) => g.type === 'days');
const { check, state } = makeChecker();
const browser = await launch();
const shots = 'E:/imp/scratch/side';
const soon = (fn) => waitFor(fn, 8000).catch(() => false);
const text = (f, sel) => f.innerText(sel).then((s) => s.trim()).catch(() => '');
/** Both sit down, with the sheet done and the form filled in unless told not to. */
async function table(game, d = deck, size) {
  const r = gameRoom(browser, siteUrl, `deck.html#${game.id}`, null, { deck: d });
  const seat = async (id, name, side) => {
    const s = await r.sit(id, name, size);
    await s.f().evaluate(([side0, up, down, have, own]) => {
      localStorage.setItem('deck-agreed', JSON.stringify({ no: [], at: 1 }));
      localStorage.setItem('deck-me', JSON.stringify({ who: 'x', side: side0, up, down, have }));
      localStorage.setItem('deck-own', JSON.stringify(own));
    }, [side, deck.me.up.items[1], deck.me.down.items[1], deck.me.have.items, days.habits.map((h) => h.id)]);
    await s.page.reload();
    await waitFor(() => s.f()?.isVisible('#table').catch(() => false), 10000);
    return s;
  };
  const a = await seat('a', 'Asha', 'up');
  const b = await seat('b', 'Ben', 'down');
  for (const s of [a, b]) await waitFor(() => s.f().evaluate(() => !!document.querySelector('#days *, #lead *, #rows *, #flow *, #deal-text, #for')), 10000);
  await sleep(500);
  return { r, a, b, fa: a.f(), fb: b.f() };
}
/** The lead game with the cards cut down to one effect, so the test knows what comes. */
const only = (fx) => ({ ...deck, games: deck.games.map((g) => (g === lead ? { ...g, leads: g.leads.filter((c) => (c.fx ?? null) === fx && c.h === 1).map((c) => ({ ...c, w: 'any', need: null })) } : g)) });
try {
  // First time: the sheet, then the form
  // A pile of one: the same card comes round and must be playable again
  if (doing('again')) {
  const base = deck.games.find((g) => g.id === 'us');
  const one = base.modes.find((m) => !m.ask);
  const small = { ...base, modes: [one], cards: { [one.id]: Object.fromEntries(Object.keys(base.cards[one.id]).map((h) => [h, ['Smile at each other.']])) }, far: undefined };
  const t = await table(small, { ...deck, games: deck.games.map((g) => (g === base ? small : g)) });
  for (const f of [t.fa, t.fb]) {
    await soon(() => f.isEnabled(`#modes [data-mode="${one.id}"]`));
    await f.click(`#modes [data-mode="${one.id}"]`);
    check('again: a card that comes round again can be played again', (await soon(() => f.isVisible('.stake-did'), 4000)) && (await text(f, '#deal-text')) === 'Smile at each other.');
    await f.click('.stake-did', { timeout: 1000 }).catch(() => undefined);
    await sleep(1800);
  }
  check('again: both scored', (await t.fa.locator('.stake-score b').allInnerTexts()).every((x) => Number(x) > 0));
  await t.r.close();
  }
  if (doing('first')) {
  const fresh = gameRoom(browser, siteUrl, `deck.html#${lead.id}`, null, { deck });
  const n = await fresh.sit('n', 'Nia');
  check('the sheet comes first', (await soon(() => n.sees('#to-sheet'))) && !(await n.sees('#table')));
  await n.f().evaluate(() => localStorage.setItem('deck-agreed', JSON.stringify({ no: [], at: 1 })));
  await n.page.reload();
  check('then the form', await soon(() => n.sees('#me')));
  await n.page.screenshot({ path: `${shots}/me.png` });
  check('the form asks one thing at a time', (await n.f().locator('#me h2').count()) === 1 && (await n.f().isDisabled('.steps-next')));
  for (let k = 0; k < 9 && (await n.sees('#me')); k++) {
    // The first two questions move on by themselves
    if (await n.f().isDisabled('.steps-next')) await n.f().locator('#me .picks button').first().click();
    else await n.f().click('.steps-next');
    await sleep(320);
  }
  check('and then the game', await soon(() => n.sees('#table')));
  await fresh.close();
  }

  for (const fx of [...(doing('lead1') ? ['dark', 'hush', 'ask', 'hold'] : []), ...(doing('lead2') ? ['keep', 'next', 'title', 'hands', null] : [])]) {
    const d = only(fx);
    if (!d.games.find((g) => g.id === lead.id).leads.length) continue;
    const { r, fa, fb } = await table(lead, d);
    await fa.click('#lead .modes button:nth-child(1)');
    await soon(async () => /1|2|\w/.test(await text(fb, '#lead-draw')));
    await fb.click('#lead-draw');
    const same = await soon(async () => (await text(fa, '#deal-text')).length > 8 && (await fa.textContent('#deal-text')) === (await fb.textContent('#deal-text')));
    check(`${fx}: the same card on both screens`, !!same);
    check(`${fx}: no empty name in a card`, !/[{}]/.test(await fa.textContent('#deal-text')));
    if (fx === 'dark') {
      check('dark: the other screen goes black', await soon(() => fb.isVisible('#dark-cover')));
      check('dark: the leader still sees, and draws', !(await fa.isVisible('#dark-cover')));
      await fa.click('#lead .modes .go');
      await fa.click('#lead-draw');
      await fa.click('#ear summary');
      await fa.click('#ear .heat button');
      await sleep(400);
      await fa.page().screenshot({ path: `${shots}/lead.png` });
      await fb.click('#dark-cover', { position: { x: 300, y: 300 } });
      check('dark: a tap on the black screen stops everything for both', (await soon(() => fa.isVisible('#care-cover'))) && (await fb.isVisible('#care-cover')) && !(await fb.isVisible('#dark-cover')));
      await fb.click('#care-cover .go');
      await sleep(300);
      check('stop: one of you alone cannot carry on', await fa.isVisible('#care-cover'));
      await fa.click('#care-cover .go');
      check('stop: together you can', (await soon(async () => !(await fa.isVisible('#care-cover')) && !(await fb.isVisible('#care-cover')))) !== false);
      check('stop: nothing is left running', (await fa.locator('.running li').count()) === 0);
      await fb.click('.care-slow');
      check('slow shows on the other screen', await soon(() => fa.isVisible('#care-note')));
    }
    if (fx === 'ask') {
      await fa.click('#lead .modes .go');
      await soon(async () => !(await fb.isVisible('#lead-draw')));
      check('ask: no next card without a yes', !(await fb.isVisible('#lead-draw')));
      await fb.click('#lead .modes .go');
      await soon(async () => (await fa.locator('#lead .modes button').count()) >= 2);
      await fa.click('#lead .modes button.go');
      check('ask: a yes lets them draw', await soon(() => fb.isVisible('#lead-draw')));
    }
    if (fx === 'hold') {
      await fa.click('.deal > button');
      check('hold: the clock runs on both screens', await soon(async () => Number(await text(fb, '.clock')) > 0 && (await fb.evaluate(() => window.opiGame.state().table.until)) > 0));
    }
    if (fx === 'keep') check('keep: the rule stays up', (await fa.locator('.running .keep').count()) === 1);
    if (fx === 'next') {
      check('next: it waits on both devices for next time', (await soon(() => fa.isVisible('.later'))) && (await fb.isVisible('.later')));
      check('next: and is kept', (await fb.evaluate(() => localStorage.getItem('deck-next'))) !== null);
    }
    if (fx === null) {
      await fa.click('#lead .modes .go');
      check('done well earns points, saved on both', await soon(async () => Number(await fb.evaluate(() => localStorage.getItem('deck-purse'))) > 0));
    }
    check(`${fx}: no errors`, !r.errors?.length, r.errors?.join(' | '));
    await r.close();
  }

  if (doing('days')) {
    const { r, a, b, fa, fb } = await table(days);
    const st = (f) => f.evaluate(() => window.opiGame.state());
    const row = (f, t) => f.locator('.days-box li', { hasText: t }).first();
    await fa.evaluate(() => localStorage.removeItem('deck-runs'));
    const plain = days.habits.find((h) => h.proof === 'tick' && !h.after && !h.mins && !h.by);
    await row(fb, plain.t).locator('.go').click();
    check('days: a plain habit pays at once', (await st(fb)).purse.n === plain.pay, `${(await st(fb)).purse.n}`);
    const shown = days.habits.find((h) => !['tick', 'timer'].includes(h.proof) && !h.after && !h.by);
    await row(fb, shown.t).locator('select').selectOption(days.places[1]);
    await row(fb, shown.t).locator('.go').click();
    check('days: one with proof waits', (await st(fb)).purse.n === plain.pay);
    await soon(async () => /\(/.test(await text(fa, '[data-tab="seen"]')));
    await fa.click('[data-tab="seen"]', { timeout: 8000 });
    check('days: the other one sees where it was sent', (await text(fa, '#days')).includes(days.places[1]));
    await fa.locator('.days-box .go').first().click();
    check('days: seen by them, it pays', await soon(async () => (await st(fb)).purse.n === plain.pay + shown.pay));
    const later = days.habits.find((h) => h.after);
    check('days: a habit waits for the one before it', (await row(fb, later.t).getAttribute('class')) === 'shut');
    const timed = days.habits.find((h) => h.mins && !h.after);
    await row(fb, timed.t).locator('button').click();
    check('days: a timed one cannot be ticked early', (await row(fb, timed.t).locator('.go').count()) === 0);
    await fb.evaluate(([id, m]) => localStorage.setItem('deck-runs', JSON.stringify({ [id]: Date.now() - m * 60_000 - 1000 })), [timed.id, timed.mins]);
    await b.page.screenshot({ path: `${shots}/days.png` });

    // Left behind: the leader goes, and the follower finds it when they come in alone
    await fa.click('[data-tab="left"]');
    await fa.fill('#leave textarea', 'a little task 42');
    await fa.locator('#leave .go').first().click();
    await fa.fill('#leave textarea', 'only a note 43');
    await fa.locator('#leave .modes button').nth(1).click();
    await fa.locator('#leave .modes button').nth(2).click();
    await waitFor(async () => /\bgo\b/.test((await fa.locator('#leave .modes button').nth(2).getAttribute('class')) ?? ''), 8000);
    await sleep(2000);
    await fa.locator('#leave .modes button').nth(2).click();
    const got = await soon(async () => (await st(fb)).ops.filter((o) => o.k === 'left').length === 3);
    check('left: a task, a note and a voice note reach the other side', !!got, `${(await st(fb)).ops.filter((o) => o.k === 'left').length}`);
    await r.leave(a);
    await b.page.reload();
    await waitFor(() => b.f()?.isVisible('#leave').catch(() => false), 10000);
    const fc = b.f();
    check('left: the page opens on it when they come in alone', (await fc.locator('.days-box').first().locator('li').count()) === 3 && (await fc.locator('audio').count()) === 1);
    check('left: the text stays closed until opened', !(await text(fc, '#days')).includes('little task 42'));
    await fc.locator('.days-box').first().locator('.go').first().click();
    check('left: opened, the task shows', (await text(fc, '#days')).includes('little task 42'));
    await b.page.screenshot({ path: `${shots}/left.png` });
    const before = (await st(fc)).purse.n;
    await row(fc, 'little task 42').locator('.go').click();
    check('left: doing it earns something', (await st(fc)).purse.n === before + 2);
    await fc.evaluate(() => document.querySelector('audio').dispatchEvent(new Event('ended')));
    check('left: a voice note is gone once played', await soon(async () => !(await st(fc)).ops.some((o) => o.voice)));
    await fc.click('[data-tab="shop"]');
    const cheap = days.shop.filter((x) => !x.need).sort((x, y) => x.cost - y.cost)[0];
    const n0 = (await st(fc)).purse.n;
    if (n0 >= cheap.cost) {
      await row(fc, cheap.t).locator('.price').click();
      check('shop: it costs what it says', (await st(fc)).purse.n === n0 - cheap.cost);
    }
    check('shop: big wishes need days in a row', await row(fc, days.shop.find((x) => x.need).t).locator('.price').isDisabled());
    await b.page.screenshot({ path: `${shots}/shop.png` });
    check('days: no errors', !r.errors.length, r.errors.join(' | '));
    await r.close();
  }

  if (doing('rows')) {
  const t = await table(rows);
  const { fa, fb } = t;
  const line = (f) => f.locator('#rows b').allInnerTexts();
  const set = (f) => f.locator('#rows select').evaluateAll((all) => all.map((x) => x.selectedOptions[0].text));
  check('rows: asks who is in charge, and lights the likely one', (await text(fa, '.ask-lead .go')).startsWith('You') && (await text(fb, '.ask-lead .go')).startsWith('Asha'));
  await fa.click('.ask-lead .go');
  check('rows: only the one in charge picks the board', (await soon(() => fb.isVisible('#boards'))) && (await fb.isDisabled('#boards button >> nth=1')) && (await fa.isEnabled('#boards button >> nth=1')));
  await fb.click('#roll');
  await sleep(4000);
  const first = await line(fb);
  check('rows: one roll fills every row, the same for both', first.length === rows.boards[0].rows.length && first.every((x) => x.length > 1) && first.join() === (await set(fa)).join());
  await fa.locator('#rows select').nth(1).selectOption({ index: (await fa.locator('#rows select').nth(1).evaluate((x) => (x.selectedIndex ? 0 : 1))) });
  const want = await set(fa);
  check('rows: the one in charge sets a row by hand', want[1] !== first[1] && (await soon(async () => (await line(fb))[1] === want[1])));
  await fa.locator('#rows li').nth(2).getByText('Lock').click();
  await fa.click('#reroll');
  await sleep(4500);
  const second = await line(fb);
  check('rows: a locked row stays, the rest change', second[2] === first[2] && second.join() !== want.join());
  await fb.locator('#rows li').nth(3).getByText('Please?').click();
  check('rows: begging reaches the one in charge', await soon(() => fa.isVisible('#rows li.begged')));
  await fa.click('.rows-acts .go');
  check('rows: and a yes rolls only that row', await soon(async () => !(await fa.isVisible('#rows li.begged'))));
  await sleep(900);
  const third = await line(fb);
  check('rows: the other rows did not move', third.filter((x, i) => i !== 3).join() === second.filter((x, i) => i !== 3).join());
  await fb.locator('#rows li').last().getByText(/Skip/).click();
  check('rows: points strike out a row', await soon(() => fa.isVisible('#rows li.off')));
  if (await fa.isVisible('#clock-go')) {
    await fa.click('#clock-go');
    check('rows: the clock runs for both', await soon(() => fb.isVisible('.clock')));
  }
  await fa.page().screenshot({ path: `${shots}/rows.png` });
  await fb.click('#gamble');
  check('rows: double or nothing shows', await soon(async () => (await text(fa, '#rows-more')).length > 5));
  await fa.click('#next');
  await soon(() => fb.isVisible('#roll'));
  await fa.click('#quiet');
  await sleep(200);
  await fb.click('#roll');
  await sleep(500);
  check('rows: a secret roll stays hidden from the one who rolled', (await line(fb)).every((x) => /^[• ]+$/.test(x)));
  await fa.locator('#rows li').nth(0).getByText('Show', { exact: true }).click();
  check('rows: and shows one row at a time', await soon(async () => { const x = await line(fb); return !/•/.test(x[0]) && /•/.test(x[1]); }));
  await fa.click('#next');
  await sleep(200);
  for (const b of rows.boards) {
    await fa.click(`#boards [data-board="${b.id}"]`);
    await sleep(200);
    await fb.click('#roll');
    await sleep(300);
    check(`rows: ${b.id} rolls`, (await fa.evaluate(() => window.opiGame.state().table.got.length)) === b.rows.length);
    await fa.click('#next');
    await sleep(200);
  }
  check('rows: no errors', !t.r.errors?.length, t.r.errors?.join(' | '));
  await t.r.close();
  }

  // The night that plays itself: one press each, then no one touches anything
  if (doing('flow')) {
  const flow = deck.games.find((g) => g.type === 'flow');
  // The real cards, two seconds each, so a whole night fits in a test
  const quick = { ...deck, games: deck.games.map((g) => (g === flow ? { ...g, scenes: g.scenes.map((s) => ({ ...s, s: 2 })) } : g)) };
  const t = await table(flow, quick);
  const { fa, fb } = t;
  const st = (f) => f.evaluate(() => window.opiGame.state().table);
  check('flow: lights the one who likes to lead', (await fa.locator('.flow-row').nth(2).locator('[aria-pressed="true"]').innerText()) === 'You');
  await fa.click('#flow-go');
  check('flow: waits until both are ready', (await st(fa)).plan.length === 0 && (await soon(() => fa.isDisabled('#flow-go'))));
  await fb.click('#flow-go');
  check('flow: starts on both', (await soon(() => fa.isVisible('#scene'))) && (await soon(() => fb.isVisible('#scene'))));
  await soon(async () => (await text(fa, '#deal-text')).length > 5);
  check('flow: the same line on both screens', (await text(fa, '#deal-text')) === (await text(fb, '#deal-text')));
  const plan = (await st(fa)).plan;
  const order = ['settle', 'warm', 'build', 'peak', 'after'];
  check('flow: rises in order and ends softly', plan.every((s, i) => !i || order.indexOf(s[0]) >= order.indexOf(plan[i - 1][0])) && plan.at(-1)[0] === 'after' && order.every((p) => plan.some((s) => s[0] === p)));
  await fb.click('#scene');
  check('flow: a tap stays on the card, for both', await soon(async () => (await st(fa)).held && (await fa.isVisible('.scene-hint'))));
  const at = (await st(fa)).at;
  await sleep(1500);
  check('flow: and nothing moves meanwhile', (await st(fa)).at === at);
  await fb.click('#scene');
  for (let k = 0; k < 3; k++) {
    const x = (await st(fa)).at;
    await fa.click('#flow-skip');
    await soon(async () => (await st(fb)).at > x);
  }
  const from = (await st(fa)).at;
  await sleep(7000);
  const got = (await st(fb)).at;
  check('flow: goes on by itself with nobody touching it', got >= from + 2, `${from} to ${got}`);
  await sleep(900);
  check('flow: no empty name on a card', !/[{}]/.test(await text(fa, '#deal-text')) && (await text(fa, '#deal-text')).length > 5);
  await fa.click('.care-slow');
  check('flow: Slow holds it', await soon(async () => (await st(fb)).held));
  await fb.click('#care-stop');
  check('flow: Stop covers both and leaves the middle', (await soon(() => fa.isVisible('#care-cover'))) && (await soon(async () => { const x = await st(fa); return x.plan[x.at][0] === 'after' && x.held; })));
  await fa.click('#care-cover .go');
  await fb.click('#care-cover .go');
  check('flow: going on starts with looking after each other', await soon(async () => (await fa.isVisible('#scene')) && !(await fa.isVisible('#care-cover'))));
  for (let k = 0; k < 9 && !(await fa.isVisible('#flow-again')); k++) {
    await fa.click('#flow-skip');
    await sleep(250);
  }
  check('flow: ends, and offers another night', (await soon(() => fb.isVisible('#flow-again'))) && (await fa.isVisible('#flow-again')));
  check('flow: no errors', !t.r.errors?.length, t.r.errors?.join(' | '));
  await t.r.close();
  }
  // A card, dice and wheel game going on by itself, ten times as fast
  if (doing('auto')) {
  const ONLY = process.env.OPI_ONLY?.split(',') ?? ['us', 'dice', 'punish', 'exposure', 'pet', 'obey'];
  await Promise.all(ONLY.map(async (id) => {
    const game = deck.games.find((g) => g.id === id);
    const t = await table(game, { ...deck, auto: { ...deck.auto, pace: 12 } });
    const cards = new Set();
    const turns = new Set();
    // Role games ask who leads first
    if (await t.fb.isVisible('.ask-lead')) await t.fb.locator('.ask-lead button').first().click();
    await t.fb.click('#auto');
    check(`auto ${id}: on for both`, await soon(() => t.fa.evaluate(() => document.body.classList.contains('auto'))));
    for (let k = 0; k < 45 && !(await t.fa.isVisible('.stake-win')); k++) {
      const x = (await text(t.fa, id === 'dice' ? '#for' : '#deal-text')) || '';
      if (x.length > 5) cards.add(x);
      turns.add(await text(t.fa, '#turn'));
      await sleep(700);
    }
    check(`auto ${id}: cards come and turns pass with nobody pressing`, cards.size >= (game.roles ? 3 : 4) && turns.size === (game.roles ? 1 : 2), `${cards.size} cards, ${turns.size} turns`);
    if (!(await t.fa.isVisible('.stake-win'))) {
      await t.fa.click('#care-stop');
      check(`auto ${id}: Stop ends it for both`, await soon(async () => !(await t.fb.evaluate(() => document.body.classList.contains('auto')))));
    }
    check(`auto ${id}: no errors`, !t.r.errors?.length, t.r.errors?.join(' | '));
    await t.r.close();
  }));
  }

  if (doing('first')) {
  const p = await table(lead, deck, { width: 375, height: 760 });
  await p.fa.click('#lead .modes button:nth-child(1)');
  await sleep(300);
  await p.fb.click('#lead-draw');
  await sleep(500);
  await p.a.page.screenshot({ path: `${shots}/lead-phone.png` });
  check('phone: nothing wider than the screen', await p.fa.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById('table').scrollWidth <= document.getElementById('table').clientWidth + 1));
  await p.r.close();
  }
} catch (e) {
  check('the test ran to the end', false, e.message.split('\n').slice(0, 3).join(' '));
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
