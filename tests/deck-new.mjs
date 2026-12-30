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
    await s.f().evaluate(([side0, up, down, have]) => {
      localStorage.setItem('deck-agreed', JSON.stringify({ no: [], at: 1 }));
      localStorage.setItem('deck-me', JSON.stringify({ who: 'x', side: side0, up, down, have }));
    }, [side, deck.me.up.items[1], deck.me.down.items[1], deck.me.have.items]);
    await s.page.reload();
    await waitFor(() => s.f()?.isVisible('#table').catch(() => false), 10000);
    return s;
  };
  const a = await seat('a', 'Asha', 'up');
  const b = await seat('b', 'Ben', 'down');
  for (const s of [a, b]) await waitFor(() => s.f().evaluate(() => !!document.querySelector('#days *, #lead *, #rows *')), 10000);
  await sleep(500);
  return { r, a, b, fa: a.f(), fb: b.f() };
}
/** The lead game with the cards cut down to one effect, so the test knows what comes. */
const only = (fx) => ({ ...deck, games: deck.games.map((g) => (g === lead ? { ...g, leads: g.leads.filter((c) => (c.fx ?? null) === fx && c.h === 1).map((c) => ({ ...c, w: 'any', need: null })) } : g)) });
try {
  // First time: the sheet, then the form
  if (doing('first')) {
  const fresh = gameRoom(browser, siteUrl, `deck.html#${lead.id}`, null, { deck });
  const n = await fresh.sit('n', 'Nia');
  await sleep(700);
  check('the sheet comes first', (await n.sees('#to-sheet')) && !(await n.sees('#table')));
  await n.f().evaluate(() => localStorage.setItem('deck-agreed', JSON.stringify({ no: [], at: 1 })));
  await n.page.reload();
  check('then the form', await soon(() => n.sees('#me')));
  await n.page.screenshot({ path: `${shots}/me.png` });
  for (const name of ['who', 'side']) await n.f().click(`#me fieldset:has(input[name="${name}"]) label:nth-of-type(1)`);
  await n.f().click('#me [type=submit]');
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
  const mine = (await text(t.fa, '#turn')).startsWith('Your') ? t.fa : t.fb;
  const theirs = mine === t.fa ? t.fb : t.fa;
  const daily = await mine.evaluate(() => localStorage.getItem('deck-rolled'));
  await mine.click('#quiet');
  await mine.click('#roll');
  await sleep(500);
  check('rows: a secret roll stays hidden from the other one', /^[• ]+$/.test((await theirs.locator('#rows b').first().innerText()).trim()) && !daily);
  await mine.evaluate(() => window.scrollTo(0, 0));
  await sleep(4000);
  await mine.click('#next');
  await theirs.click('#roll');
  await sleep(300);
  await theirs.click('#next');
  await sleep(300);
  await mine.click('#quiet');
  await mine.click('#roll');
  await sleep(5000);
  const line = (f) => f.locator('#rows b').allInnerTexts();
  const first = await line(mine);
  check('rows: one roll fills every row, the same for both', first.length === rows.boards[0].rows.length && first.every((x) => x.length > 1) && first.join() === (await line(theirs)).join());
  await mine.page().screenshot({ path: `${shots}/rows.png` });
  await mine.click('#rows li:nth-child(3) .row-tools button');
  await sleep(200);
  await mine.click('#roll');
  await sleep(5000);
  const second = await line(mine);
  check('rows: the kept row stays, the rest change', second[2] === first[2] && second.join() !== first.join());
  await theirs.click('#rows li:nth-child(1) .row-tools button');
  await sleep(500);
  const third = await line(mine);
  check('rows: the other one pushes one row, once', third[0] !== second[0] && third.slice(1).join() === second.slice(1).join() && (await theirs.locator('.row-tools').count()) === 0);
  await mine.click('#gamble');
  check('rows: double or nothing shows', await soon(async () => (await text(theirs, '#rows-more')).length > 5));
  for (const b of rows.boards) {
    await mine.click(`#boards [data-board="${b.id}"]`);
    await mine.click('#roll');
    await sleep(200);
  }
  check('rows: every board rolls', (await mine.evaluate(() => window.opiGame.state().table.got.length)) === rows.boards.at(-1).rows.length);
  check('rows: no errors', !t.r.errors?.length, t.r.errors?.join(' | '));
  await t.r.close();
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
