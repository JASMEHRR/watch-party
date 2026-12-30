// The private pact game keeps going when only one person is there: each side uses it alone, and the two logs join up
// next time both are in. A daily task left undone becomes something owed, the same on every screen.
// node tests/deck-pact.mjs [site]
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { launch, makeChecker, sleep, waitFor } from './helpers.mjs';
import { gameRoom } from './gameroom.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const src = process.env.OPI_DECK_SOURCE ?? 'E:/imp/private/watch-party/deck-source.mjs';
if (!existsSync(src)) {
  console.log('No private deck here (OPI_DECK_SOURCE). Skipped.');
  process.exit(0);
}
const deck = JSON.parse(JSON.stringify((await import(pathToFileURL(src).href)).default));
// The sheet and the form come first for people; tests/deck-new.mjs checks those
delete deck.sheet;
delete deck.me;
const game = deck.games.find((g) => g.type === 'pact');
const { check, state } = makeChecker();
const browser = await launch();
const st = (who) => who.f().evaluate(() => window.opiGame.state().pact);
const tabTo = (who, t) => who.f().click(`#pact .pact-tabs button[data-tab="${t}"]`);
const add = async (who, tab, text) => {
  await tabTo(who, tab);
  await who.f().fill('#pact form.pact-add input', text);
  await who.f().click('#pact form.pact-add button[type="submit"]');
};
try {
  const r = gameRoom(browser, siteUrl, `deck.html#${game.id}`, null, { deck });
  // Set up alone: the follower is learned when they first use it
  let a = await r.sit('a', 'Asha');
  await a.f().locator('#pact .modes button').first().click();
  await add(a, 'tasks', 'Daily one');
  let b = await r.sit('b', 'Ben');
  await waitFor(async () => (await st(b)).lists.tasks.length === 1, 8000).catch(() => undefined);
  check('set up alone, the other gets it on joining', (await st(b)).lead === 'Asha' && (await st(b)).lists.tasks.length === 1);
  await b.f().click('#pact .pact-ideas button'); // Good morning
  await waitFor(async () => (await st(a)).sub === 'Ben', 8000).catch(() => undefined);
  check('the first thing they do makes them the follower, on both screens', (await st(a)).sub === 'Ben' && (await st(b)).sub === 'Ben');

  // Apart: each changes it alone
  const actx = a.page.context();
  const bctx = b.page.context();
  await r.leave(b);
  await add(a, 'rules', 'Rule made alone');
  await r.leave(a);
  b = await r.sit('b', 'Ben', undefined, bctx);
  await waitFor(async () => (await st(b)).lists.tasks.length === 1, 8000);
  check('alone again, the pact is still there', (await st(b)).lists.rules.length === 0 && (await st(b)).lead === 'Asha');
  await b.f().locator('#pact li', { hasText: 'Daily one' }).locator('input').fill('did it on the train');
  await b.f().locator('#pact li', { hasText: 'Daily one' }).locator('button.pact-go').click();
  await tabTo(b, 'journal');
  await b.f().fill('#pact textarea', 'A day written alone');
  await b.f().click('#pact .pact-write button');
  await r.leave(b);

  // Together again: both logs join
  a = await r.sit('a', 'Asha', undefined, actx);
  b = await r.sit('b', 'Ben', undefined, bctx);
  const joined = await waitFor(async () => {
    const [x, y] = [await st(a), await st(b)];
    return x.lists.rules.length === 1 && y.lists.rules.length === 1 && x.done.length === 1 && Object.keys(x.journal).length === 1;
  }, 10000).catch(() => false);
  if (!joined) console.log(JSON.stringify([await st(a), await st(b)].map((x) => ({ r: x.lists.rules.length, d: x.done.length, j: Object.keys(x.journal).length, pid: x.pid }))));
  check('back together, what each did alone is on both screens', !!joined);
  check('the task done alone waits for a yes', (await st(a)).done[0]?.st === 'wait' && (await st(a)).done[0]?.note === 'did it on the train');
  await r.close();

  // Misses: a daily task set three days ago and never done is owed for, three times, the same on every screen
  const day = 864e5;
  const t0 = Date.now() - 3 * day - 60000;
  const log = { pid: 'testpact01', ops: [
    { id: 'o1', at: t0, by: 'Asha', k: 'setup', lead: 'Asha', sub: 'Cy' },
    { id: 'o2', at: t0 + 1000, by: 'Asha', k: 'add', l: 'tasks', text: 'Never done', pts: 2 },
    { id: 'o3', at: t0 + 2000, by: 'Asha', k: 'add', l: 'owe', text: 'Owed thing' },
  ] };
  const r2 = gameRoom(browser, siteUrl, `deck.html#${game.id}`, null, { deck });
  const c = await r2.sit('c', 'Cy');
  await c.f().evaluate((l) => localStorage.setItem('deck-pact-log', JSON.stringify(l)), log);
  const cctx = c.page.context();
  await r2.leave(c);
  const c2 = await r2.sit('c', 'Cy', undefined, cctx);
  const p = await st(c2);
  const misses = p.owed.filter((o) => o.id.startsWith('m:'));
  check('three missed days, three things owed', misses.length === 3, String(misses.length));
  check('each picked from the menu', misses.every((o) => o.text === 'Owed thing'));
  const d = await r2.sit('d', 'Asha');
  await d.f().evaluate((l) => localStorage.setItem('deck-pact-log', JSON.stringify(l)), log);
  const dctx = d.page.context();
  await r2.leave(d);
  const d2 = await r2.sit('d', 'Asha', undefined, dctx);
  await sleep(500);
  check('the lead sees the same three', (await st(d2)).owed.filter((o) => o.id.startsWith('m:')).length === 3);
  // Paying one: marked on one screen, approved on the other
  await tabTo(c2, 'today');
  await c2.f().locator('#pact .pact-box').nth(2).locator('button.pact-go').first().click();
  await waitFor(async () => (await d2.f().locator('#pact .pact-list .pact-ok').count()) > 0, 8000).catch(() => undefined);
  await d2.f().locator('#pact .pact-list .pact-ok').first().click();
  const paid = await waitFor(async () => (await st(c2)).owed.filter((o) => o.st === 'done').length === 1, 8000).catch(() => false);
  check('a missed day paid and approved is settled on both', !!paid && (await st(d2)).owed.filter((o) => o.st === 'done').length === 1);
  const errs = r.errors.concat(r2.errors);
  check('no page errors', errs.length === 0, errs.join(' | '));
  await r2.close();
} catch (e) {
  check('the test ran to the end', false, e.message.split('\n')[0]);
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
