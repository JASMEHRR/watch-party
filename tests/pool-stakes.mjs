// Eight Ball for something: the score between the same two, a rematch that starts once both ask, coins, wishes and
// dares both agree to first, and what is owed afterwards. The room around the game is made up here (messages pass
// through this script), so it needs no call and each person has their own storage.
// Usage: node tests/pool-stakes.mjs [siteUrl]
import { launch, waitFor, makeChecker, sleep } from './helpers.mjs';

const siteUrl = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const { check, state } = makeChecker();
const browser = await launch();
const shots = 'E:/imp/scratch/watch-party/shots';
const errors = [];
const people = new Map();
/** While this is a list, messages wait in it, so two people can press at truly the same moment. */
let held = null;
async function together(...presses) {
  held = [];
  await Promise.all(presses.map(([p, sel]) => press(p, sel)));
  await sleep(100);
  const all = held;
  held = null;
  for (const go of all) await go();
  return all.length;
}
const HARNESS = `<!doctype html><body style="margin:0"><script>
  let here = false;
  addEventListener('message', (e) => {
    if (e.source === window || !e.data) return;
    if (e.data.opi === 'game-hello') { here = true; window.hello(); }
    else if (e.data.opi === 'game-send') window.out(JSON.stringify(e.data.d), e.data.to ?? '');
  });
  window.into = (m) => here && document.querySelector('iframe').contentWindow.postMessage(m, location.origin);
</script><iframe src="/pool.html" style="border:0;width:100vw;height:100vh"></iframe></body>`;

async function sit(id, name, size = { width: 1100, height: 680 }) {
  const ctx = await browser.newContext({ viewport: size });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  const me = { id, name, page, f: () => page.frames().find((x) => x.url().includes('pool.html')) };
  await page.exposeFunction('hello', () => {
    people.set(id, me);
    tellMates();
    return page.evaluate((m) => window.into(m), { opi: 'game-ready', self: { id, name }, mates: mates(id), invite: null });
  });
  await page.exposeFunction('out', (d, to) => {
    for (const p of people.values())
      if (p.id !== id && (!to || p.id === to)) {
        const go = () => p.page.evaluate((m) => window.into(m), { opi: 'game-msg', from: id, d: JSON.parse(d) }).catch(() => undefined);
        if (held) held.push(go);
        else void go();
      }
  });
  await page.route('**/harness.html', (r) => r.fulfill({ contentType: 'text/html', body: HARNESS }));
  await page.goto(siteUrl + 'harness.html');
  await waitFor(() => people.has(id), 8000, 50);
  await waitFor(() => me.f().evaluate(() => window.opiPool.room().linked), 5000, 50);
  return me;
}
const mates = (id) => [...people.values()].filter((p) => p.id !== id).map((p) => ({ id: p.id, name: p.name }));
const tellMates = () => {
  for (const p of people.values()) void p.page.evaluate((m) => window.into(m), { opi: 'game-mates', mates: mates(p.id) }).catch(() => undefined);
};
const text = (p, sel) => p.f().textContent(sel);
const seen = (p, sel) => p.f().isVisible(sel);
const press = (p, sel) => p.f().click(sel, { timeout: 4000 });
const score = (p) => p.f().evaluate(() => window.opiPool.score());
const table = (p) => p.f().evaluate(() => window.opiPool.state());
const soon = (fn) => waitFor(fn, 4000, 60);
const playing = (...ps) => soon(async () => (await Promise.all(ps.map(table))).every((s) => s?.mode === 'room' && s.phase === 'aim' && s.message));
/** Whoever breaks wins or loses at once. */
async function end(ps, winner) {
  const breaker = ps[(await table(ps[0])).seat === 0 ? 0 : 1];
  const seat = (await table(winner)).seat;
  await breaker.f().evaluate((s) => window.opiPool.finish(s), seat);
  return soon(async () => (await Promise.all(ps.map(table))).every((s) => s.phase === 'over' && s.winner === seat) && (await seen(ps[0], '#card')) && (await seen(ps[1], '#card')));
}

// It ends games with a shortcut that the live site does not have, or anyone could win a bet with it
if (!/localhost/.test(process.argv[2] ?? 'localhost')) {
  console.log('This one runs against a local copy only.');
  process.exit(0);
}

try {
  const ann = await sit('a1', 'Ann');
  const ben = await sit('b2', 'Ben', { width: 390, height: 740 });
  const both = [ann, ben];
  await soon(() => seen(ann, '#stake'));
  check('you can pick fun, money, a wish or a dare', (await ann.f().locator('#stake-kinds button').allTextContents()).join() === 'Fun,Money,A wish,A dare');

  // ---- For fun, then a rematch
  await press(ann, '#vs-room');
  await soon(() => seen(ben, '#join-room'));
  check('an invite for fun says so plainly', (await text(ben, '#offer')) === 'Ann wants to play you.' && !(await seen(ben, '#for-fun')));
  await press(ben, '#join-room');
  check('Join starts it', !!(await playing(ann, ben)));
  await end(both, ann);
  check('the winner gets a point on both screens', JSON.stringify([(await score(ann)).tally, (await score(ben)).tally]) === '[[1,0],[1,0]]' && (await text(ann, '#score-line')) === 'You 1, Ben 0' && (await text(ben, '#score-line')) === 'Ann 1, You 0', `${await text(ann, '#score-line')} / ${await text(ben, '#score-line')}`);
  await ann.page.screenshot({ path: `${shots}/stake-end-lap.png` });
  await press(ann, '#vs-room');
  await soon(() => seen(ben, '#offer'));
  check('the other one reads who wants a rematch', (await text(ben, '#offer')) === 'Ann wants a rematch.' && (await text(ann, '#card-text')).includes('Asked Ben'));
  await press(ann, '#cancel-room');
  check('it can be taken back', !!(await soon(async () => !(await seen(ben, '#offer')))) && (await seen(ann, '#vs-room')));
  await together([ann, '#vs-room'], [ben, '#vs-room']);
  check('when both ask for a rematch it starts by itself', !!(await playing(ann, ben)));
  check('the other one breaks this time and the score goes on', (await table(ben)).seat === 0 && JSON.stringify([(await score(ann)).tally, (await score(ben)).tally]) === '[[0,1],[0,1]]', JSON.stringify(await score(ann)));
  await end(both, ben);
  check('one each', (await text(ann, '#score-line')) === 'Ben 1, You 1', await text(ann, '#score-line'));

  // ---- Coins
  await press(ann, '[data-kind="coins"]');
  await press(ann, '[data-coins="250"]');
  check('money is said to be pretend', (await text(ann, '#stake-note')).includes('Pretend coins, not real money. You have 1,000'));
  await ann.page.screenshot({ path: `${shots}/stake-coins-lap.png` });
  await press(ann, '#vs-room');
  await soon(() => seen(ben, '#offer'));
  check('the offer names the coins, with a way to play for fun', (await text(ben, '#offer')) === 'Ann wants a rematch for 250 coins.' && (await seen(ben, '#for-fun')), await text(ben, '#offer'));
  await press(ben, '#vs-room');
  await playing(ann, ben);
  check('both see what it is for', (await text(ann, '#deal')) === 'For 250 coins' && (await text(ben, '#turn-line')).includes('Playing for 250 coins'));
  await end(both, ann);
  check('the coins change hands once', (await score(ann)).coins === 1250 && (await score(ben)).coins === 750, `${(await score(ann)).coins} ${(await score(ben)).coins}`);
  check('and the card says it', (await text(ben, '#card-text')).includes('You lost 250 coins. You have 750.'), await text(ben, '#card-text'));

  // ---- A dare, with words on both sides: each has to see the other's first
  await press(ben, '[data-kind="dare"]');
  await ben.f().fill('#stake-words', 'You make the chai all week <b>x</b>');
  await ben.page.screenshot({ path: `${shots}/stake-dare-phone.png` });
  await press(ben, '#vs-room');
  await soon(() => seen(ann, '#offer'));
  check('the dare is read before saying yes', (await text(ann, '#offer')) === 'Ben wants a rematch for a dare. If Ben wins, your dare: "You make the chai all week <b>x</b>"', await text(ann, '#offer'));
  await ann.f().fill('#stake-words', 'Sing in the chat');
  await press(ann, '#vs-room');
  await soon(() => seen(ben, '#deal-yes'));
  check('it does not start before the other has read mine too', (await table(ann)).phase === 'over' && (await text(ben, '#offer')) === 'If Ann wins, your dare: "Sing in the chat"' && (await text(ann, '#card-text')).includes('reading your dare'), await text(ann, '#card-text'));
  await ben.page.screenshot({ path: `${shots}/stake-deal-phone.png` });
  await press(ben, '#deal-yes');
  check('then it starts', !!(await playing(ann, ben)) && JSON.stringify((await score(ann)).deal) === JSON.stringify((await score(ben)).deal));
  await end(both, ann);
  check('the loser owes it and both have it on the list', (await text(ben, '#owed-list')).includes('You owe Ann a dare: "Sing in the chat"') && (await text(ann, '#owed-list')).includes('Ben owes you a dare: "Sing in the chat"'), await text(ben, '#owed-list'));

  // ---- Wishes are only counted: nothing to write, and nothing to read before it starts
  for (const [n, line] of [[1, 'a wish'], [2, '2 wishes'], [3, '3 wishes']]) {
    await press(ben, '[data-kind="wish"]');
    if (n === 1) {
      check('a wish has nothing to write', !(await seen(ben, '#stake-words')) && (await text(ben, '#stake-note')).includes('one wish'), await text(ben, '#stake-note'));
      await ben.page.screenshot({ path: `${shots}/stake-wish-phone.png` });
    }
    await press(ben, '#vs-room');
    await soon(() => seen(ann, '#offer'));
    if (n === 1) check('the offer just says for a wish', (await text(ann, '#offer')) === 'Ben wants a rematch for a wish.' && !(await seen(ann, '#stake-words')), await text(ann, '#offer'));
    await press(ann, '#vs-room');
    if (!(await playing(ann, ben))) check(`wish game ${n} starts at once`, false);
    await end(both, ann);
    check(`the loser owes ${line}, in one line`, (await text(ben, '#owed-list')).includes(`You owe Ann ${line}.`) && (await text(ann, '#owed-list')).includes(`Ben owes you ${line}.`) && (await ann.f().locator('#owed-list li', { hasText: 'wish' }).count()) === 1, await text(ann, '#owed-list'));
  }
  await ann.page.screenshot({ path: `${shots}/stake-wishes-lap.png` });
  await ann.f().locator('#owed-list li', { hasText: 'wishes' }).locator('button').click();
  check('using one leaves two, on both sides', !!(await soon(async () => (await text(ann, '#owed-list')).includes('2 wishes') && (await text(ben, '#owed-list')).includes('2 wishes'))), await text(ben, '#owed-list'));
  await ben.f().locator('#owed-list li', { hasText: 'wishes' }).locator('button').click();
  check('doing one leaves one, on both sides', !!(await soon(async () => (await text(ann, '#owed-list')).includes('owes you a wish.') && (await text(ben, '#owed-list')).includes('Ann a wish.'))), await text(ann, '#owed-list'));

  // ---- A dare with nothing written: the winner says it after
  await press(ann, '[data-kind="dare"]');
  await press(ann, '#vs-room');
  await soon(() => seen(ben, '#offer'));
  await press(ben, '#vs-room');
  check('a dare without words starts at once', !!(await playing(ann, ben)));
  await end(both, ben);
  await ben.f().fill('#owed-list input', 'Dance for ten seconds');
  await press(ben, '#owed-list li:first-child button');
  check('the winner names it after, and the loser reads it', !!(await soon(async () => (await text(ann, '#owed-list')).includes('You owe Ben a dare: "Dance for ten seconds"'))), await text(ann, '#owed-list'));
  await ann.page.screenshot({ path: `${shots}/stake-owed-lap.png` });
  await ben.page.screenshot({ path: `${shots}/stake-owed-phone.png` });
  await ann.f().locator('#owed-list li', { hasText: 'Dance' }).locator('button').click();
  check('done crosses it off for both', !!(await soon(async () => !(await text(ben, '#owed-list')).includes('Dance') && !(await text(ann, '#owed-list')).includes('Dance'))));

  // ---- Playing for fun instead, and different wishes at the same moment
  await press(ann, '[data-kind="coins"]');
  await press(ann, '#vs-room');
  await soon(() => seen(ben, '#for-fun'));
  await press(ben, '#for-fun');
  check('Play for fun turns the coins down and still plays', !!(await playing(ann, ben)) && (await score(ann)).deal.k === 'fun' && (await score(ben)).deal.k === 'fun');
  // Asked while the other table has not finished yet (a tab at the back is slower)
  await ann.page.evaluate(() => window.out(JSON.stringify({ t: 'again', stake: { k: 'fun' }, saw: false }), 'b2'));
  await sleep(150);
  await end(both, ann);
  check('a rematch asked for early is not lost', (await text(ben, '#offer')) === 'Ann wants a rematch.' && (await seen(ben, '#offer')));
  await ann.page.evaluate(() => window.out(JSON.stringify({ t: 'again', stake: null }), 'b2'));
  await soon(async () => !(await seen(ben, '#offer')));
  await press(ann, '[data-kind="coins"]');
  await press(ben, '[data-kind="dare"]');
  await together([ann, '#vs-room'], [ben, '#vs-room']);
  const asked = await soon(async () => ((await seen(ann, '#offer')) ? [ann, ben] : (await seen(ben, '#offer')) ? [ben, ann] : null));
  check('asking for different things at once: one gets to answer the other', !!asked && !(await seen(asked[1], '#offer')));
  if (asked) await press(asked[0], '#vs-room');
  check('and it starts with what was asked', !!(await playing(ann, ben)) && (await score(ann)).deal.k === (await score(ben)).deal.k && (await score(ann)).deal.k !== 'fun', JSON.stringify((await score(ann)).deal));

  // Both write a dare without having seen the other's: each has to say yes before it starts
  await end(both, ann);
  for (const [p, w] of [[ann, 'Cook dinner'], [ben, 'Wash the car']]) {
    await press(p, '[data-kind="dare"]');
    await p.f().fill('#stake-words', w);
  }
  await together([ann, '#vs-room'], [ben, '#vs-room']);
  await soon(async () => (await seen(ann, '#deal-yes')) && (await seen(ben, '#deal-yes')));
  await press(ann, '#deal-yes');
  await sleep(300);
  const early = (await table(ann)).phase === 'aim';
  await press(ben, '#deal-yes');
  check('two dares written at the same moment wait for both to say yes', !early && !!(await playing(ann, ben)) && (await score(ann)).deal.t.slice().sort().join() === 'Cook dinner,Wash the car', JSON.stringify((await score(ann)).deal));

  // ---- Leaving halfway, and the list and score after coming back
  const was = await score(ben);
  await ben.page.close();
  people.delete('b2');
  tellMates();
  check('leaving halfway: nobody wins and nothing is owed', !!(await soon(async () => (await text(ann, '#card-title')) === 'Ben left')) && (await text(ann, '#card-text')).includes('nothing is owed'), await text(ann, '#card-text'));
  const open = async () => (await score(ann)).owed.filter((o) => !o.done);
  const before2 = await open();
  await ann.f().locator('#owed-list li', { hasText: 'Sing' }).locator('button').click();
  await ann.f().locator('#owed-list li', { hasText: 'a wish' }).locator('button').click();
  const after2 = await open();
  check('something can be crossed off while the other is away', after2.length === before2.length - 2 && after2.every((o) => o.k === 'dare' && !o.t.includes('Sing')), JSON.stringify(after2));
  const kept = await ann.f().evaluate(() => JSON.parse(localStorage.getItem('pool-record')).b2);
  check('the score stays on the device', kept.me + kept.them === was.tally[0] + was.tally[1], JSON.stringify(kept));

  // ---- Both inviting at the same moment, and a cheat's messages
  const cat = await sit('c3', 'Cat');
  await soon(() => seen(ann, '#vs-room'));
  await press(ann, '[data-kind="fun"]');
  await together([ann, '#vs-room'], [cat, '#vs-room']);
  check('two invites at the same moment become one game', !!(await playing(ann, cat)) && JSON.stringify((await score(cat)).tally) === '[0,0]');
  const before = (await score(ann)).coins;
  await cat.page.evaluate(() => {
    window.out(JSON.stringify({ t: 'owed', list: [{ id: 'made-up', t: 'Give me your password', done: false }] }), 'a1');
    window.out(JSON.stringify({ t: 'start', seed: 5, seats: ['c3', 'a1'], deal: { k: 'coins', n: 900 }, tally: [99, 0] }), 'a1');
  });
  await sleep(400);
  check('made-up debts and stakes nobody agreed to are ignored', (await score(ann)).owed.every((o) => o.id !== 'made-up') && (await score(ann)).coins === before && (await score(ann)).deal.k === 'fun');
  check('no page errors', !errors.length, errors.join(' | '));
} catch (e) {
  check('no crash', false, e.message.slice(0, 400));
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
