// Every game of the private deck, at a made-up table of two (tests/gameroom.mjs). The deck is read from the private
// source outside this repo (OPI_DECK_SOURCE); without it this test is skipped. Checks that each game opens, plays in
// step on both screens, that far apart swaps the cards, and that the list game shows only shared answers.
// node tests/deck-games.mjs [site]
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
const deck0 = structuredClone(deck);
// The sheet and the form come first for people; tests/deck-new.mjs checks those
const next = deck.sheet;
delete deck.sheet;
delete deck.me;
const { check, state } = makeChecker();
const browser = await launch();
const shots = 'E:/imp/scratch/watch-party/shots';
const text = (f, sel) => f.innerText(sel).then((s) => s.trim());
try {
  // OPI_ONLY=us,call plays only those, so parts can run side by side
  for (const game of deck.games.filter((x) => !process.env.OPI_ONLY || process.env.OPI_ONLY.split(',').includes(x.id))) {
    const r = gameRoom(browser, siteUrl, `deck.html#${game.id}`, null, { deck: game.type === 'match' ? { ...deck, sheet: next } : deck });
    const a = await r.sit('a', 'Asha');
    const b = await r.sit('b', 'Ben');
    const fa = a.f();
    const fb = b.f();
    const up = await waitFor(async () => (await fa.isVisible('#table')) && (await fb.isVisible('#table')), 15000).catch(() => false);
    check(`${game.title}: opens for both`, !!up);
    if (!up) {
      await r.close();
      continue;
    }
    await sleep(500);
    const mine = (await text(fa, '#turn')).startsWith('Your') ? fa : fb;
    const theirs = mine === fa ? fb : fa;
    if (game.type === 'cards') {
      // The raw card, before names are put in
      const raw = (f) => f.getAttribute('#deal-text', 'data-raw');
      if (game.roles) {
        await mine.locator('.ask-lead button', { hasText: 'You' }).click();
        await waitFor(async () => (await theirs.isVisible('#modes')) && !(await theirs.isVisible('.ask-lead')), 8000).catch(() => undefined);
      }
      const mode = game.modes.find((m) => m.one) ?? game.modes[0];
      check(`${game.title}: long distance is on at the start`, (await mine.getAttribute('#far [data-far="1"]', 'aria-pressed')) === 'true');
      await mine.click(`#modes button[data-mode="${mode.id}"]`);
      await waitFor(async () => (await text(theirs, '#deal-text')) === (await text(mine, '#deal-text')) && (await text(mine, '#deal-text')).length > 5, 8000).catch(() => undefined);
      const shown = await text(mine, '#deal-text');
      const farList = Object.values(game.far?.cards?.[mode.id] ?? {}).flat();
      check(`${game.title}: the same long distance card on both screens`, shown === (await text(theirs, '#deal-text')) && (!farList.length || farList.includes(await raw(mine))));
      check(`${game.title}: the card says who does what`, (await text(mine, '#who-does')).length > 5 && (await text(theirs, '#who-does')).length > 5);
      if (game.roles) check(`${game.title}: names, not parts, on the card`, !new RegExp(`(your|the) (${game.roles.up}|${game.roles.down})\\b`, 'i').test(shown));
      if (game.id === 'us') {
        // Six cards each from one pile of twelve, turn about: none may come twice
        const got = [shown];
        let [p, q] = [mine, theirs];
        for (let k = 1; k < 12; k++) {
          if (k === 6) {
            await p.click('.stake-did');
            await waitFor(async () => (await text(q, '#turn')).startsWith('Your'), 8000);
            [p, q] = [q, p];
            await p.click(`#modes button[data-mode="${mode.id}"]`);
          } else await p.click('#skip');
          const was = got.at(-1);
          await waitFor(async () => (await text(q, '#deal-text')) !== was && (await text(q, '#deal-text')) === (await text(p, '#deal-text')), 8000).catch(() => undefined);
          got.push(await text(p, '#deal-text'));
        }
        check(`${game.title}: no card comes twice, whoever draws`, new Set(got).size === got.length, `${new Set(got).size} of ${got.length}`);
        await p.click('.stake-did');
        await waitFor(async () => (await text(mine, '#turn')).startsWith('Your'), 8000).catch(() => undefined);
      }
      await theirs.click('#far [data-far="0"]');
      await waitFor(async () => (await mine.getAttribute('#far [data-far="0"]', 'aria-pressed')) === 'true', 8000).catch(() => undefined);
      await mine.click(`#modes button[data-mode="${mode.id}"]`);
      await waitFor(async () => (await text(theirs, '#deal-text')) === (await text(mine, '#deal-text')) && (await text(mine, '#deal-text')).length > 5, 8000).catch(() => undefined);
      const near = await text(mine, '#deal-text');
      check(`${game.title}: Next to me deals from the in-person cards`, near === (await text(theirs, '#deal-text')) && Object.values(game.cards[mode.id]).flat().includes(await raw(mine)));
      if (mode.ask) await mine.click('#next');
      else if (await mine.isVisible('.stake-did')) await mine.click('.stake-did');
      const passed = await waitFor(async () => (game.roles ? await mine.isVisible('#modes') : (await text(theirs, '#turn')).startsWith('Your')), 8000).catch(() => false);
      check(`${game.title}: Did it passes the turn by itself`, !!passed);
      // A round ends: somebody wins, picks a prize, and a new round starts at nothing
      for (let k = 0; k < 30 && !(await mine.isVisible('.stake-win')); k++) {
        const f = game.roles || (await text(mine, '#turn')).startsWith('Your') ? mine : theirs;
        await f.click(`#modes button[data-mode="${mode.id}"]`);
        await f.click('.stake-did');
        await waitFor(async () => (await mine.isVisible('.stake-win')) || (await mine.isVisible('#modes')), 5000).catch(() => undefined);
        await sleep(120);
      }
      const ended = await waitFor(async () => (await mine.isVisible('.stake-win')) && (await theirs.isVisible('.stake-win')), 5000).catch(() => false);
      check(`${game.title}: a round has a winner`, !!ended);
      const winner = (await mine.locator('.stake-prizes button:enabled').count()) ? mine : theirs;
      await winner.locator('.stake-prizes button').first().click();
      const prize = await waitFor(async () => (await mine.isVisible('.stake-prize')) && (await theirs.isVisible('.stake-prize')), 5000).catch(() => false);
      check(`${game.title}: the winner's prize shows on both`, !!prize);
      await winner.click('.stake-win .go');
      check(`${game.title}: a new round starts`, !!(await waitFor(async () => !(await mine.isVisible('.stake-win')) && !(await theirs.isVisible('.stake-win')), 5000).catch(() => false)));
    } else if (game.type === 'dice' || game.type === 'wheel') {
      const go = game.type === 'dice' ? '#roll' : '#spin';
      const out = game.type === 'dice' ? '#d0' : '#deal-text';
      await mine.click(go);
      const lands = await waitFor(async () => {
        const x = await text(mine, out);
        return x.length > 1 && !/^[?…]$/.test(x) && x === (await text(theirs, out));
      }, 10000).catch(() => false);
      check(`${game.title}: lands the same on both screens`, !!lands);
    } else if (game.type === 'match') {
      // Asha: yes to the first two lines, no to the third. Ben: yes to the first, no to the second, maybe to the third.
      const mark = async (f, picks) => {
        await f.click('#sheet [data-pick="some"]');
        const lines = f.locator('#sheet .asks li');
        for (let i = 0; i < picks.length; i++) await lines.nth(i).locator('button').nth(picks[i]).click();
        await f.click('#sheet .steps-next');
        for (let k = 1; k < game.sets.length; k++) {
          await f.click('#sheet [data-pick="no"]');
          await sleep(260);
        }
        await f.click('#sheet .steps-next');
      };
      await mark(fa, [0, 0, 2]);
      await mark(fb, [0, 2, 1]);
      const out = await waitFor(async () => (await fa.isVisible('#matches')) && (await fb.isVisible('#matches')), 10000).catch(() => false);
      const items = (game.far?.sets ?? game.sets)[0].items;
      if (out) await fa.click('#matches summary');
      const seen = out ? await text(fa, '#matches') : '';
      check(`${game.title}: says what to play next`, !deck0.sheet?.next || (await fa.locator('.play-next button').count()) > 1);
      check(`${game.title}: only what both said yes or maybe to shows`, !!out && seen.includes(items[0]) && !seen.includes(items[1]) && !seen.includes(items[2]));
      if (game.tags) {
        const kept = await fa.evaluate(() => Object.keys(localStorage).filter((k) => /deck-agreed/.test(k)).map((k) => localStorage.getItem(k)).join(''));
        check(`${game.title}: what not both wanted is kept for the other games`, /"no":\[/.test(kept));
      }
    } else if (game.type === 'pact') {
      // Asha leads. She adds a daily task, Ben does it with a note, she approves it, and his points go up
      const tabTo = (f, t) => f.click(`#pact .pact-tabs button[data-tab="${t}"]`);
      await fa.locator('#pact .modes button').first().click();
      const led = await waitFor(async () => (await fa.locator('#pact .pact-tabs').count()) > 0 && (await fb.locator('#pact .pact-tabs').count()) > 0, 8000).catch(() => false);
      check(`${game.title}: choosing who leads shows on both screens`, !!led);
      await tabTo(fa, 'tasks');
      await fa.fill('#pact form.pact-add input', 'Test task');
      await fa.click('#pact form.pact-add button[type="submit"]');
      const got = await waitFor(async () => (await text(fb, '#pact')).includes('Test task'), 8000).catch(() => false);
      check(`${game.title}: a new task shows on the other's Today`, !!got);
      await fb.locator('#pact li', { hasText: 'Test task' }).locator('input').fill('done it');
      await fb.locator('#pact li', { hasText: 'Test task' }).locator('button.pact-go').click();
      await tabTo(fa, 'today');
      await waitFor(async () => (await fa.locator('#pact .pact-ok').count()) > 0, 8000).catch(() => undefined);
      check(`${game.title}: the lead sees the check-in with its note`, (await text(fa, '#pact')).includes('done it'));
      await fa.locator('#pact .pact-list .pact-ok').first().click();
      const pts = await waitFor(async () => Number(await text(fb, '#pact .pact-score')) > 0, 8000).catch(() => false);
      check(`${game.title}: a yes earns the points`, !!pts);
      // A rule, a confession, something owed picked for it, paid, and approved
      await tabTo(fa, 'rules');
      await fa.fill('#pact form.pact-add input', 'Test rule');
      await fa.click('#pact form.pact-add button[type="submit"]');
      await tabTo(fb, 'rules');
      await waitFor(async () => (await text(fb, '#pact')).includes('Test rule'), 8000).catch(() => undefined);
      await fb.locator('#pact li', { hasText: 'Test rule' }).locator('button.pact-no').click();
      await tabTo(fa, 'today');
      const slip = await waitFor(async () => (await fa.locator('#pact .pact-list li .pact-ideas button').count()) > 0, 8000).catch(() => false);
      check(`${game.title}: a confessed rule waits for the lead`, !!slip);
      await fa.locator('#pact .pact-list li .pact-ideas button').first().click();
      await tabTo(fb, 'today');
      const owes = await waitFor(async () => (await fb.locator('#pact .pact-box').nth(2).locator('button.pact-go').count()) > 0, 8000).catch(() => false);
      check(`${game.title}: what was picked shows as owed`, !!owes);
      await fb.locator('#pact .pact-box').nth(2).locator('button.pact-go').first().click();
      await waitFor(async () => (await fa.locator('#pact .pact-list .pact-ok').count()) > 0, 8000).catch(() => undefined);
      await fa.locator('#pact .pact-list .pact-ok').first().click();
      await tabTo(fb, 'stats');
      const paid = await waitFor(async () => (await fb.evaluate(() => window.opiGame.state().pact.owed.filter((o) => o.st === 'done').length)) === 1, 8000).catch(() => false);
      check(`${game.title}: paying it is approved and counted`, !!paid);
      // The red button stops both screens, and either can let it go
      await fb.click('#pact .pact-red');
      const red = await waitFor(async () => await fa.isVisible('#pact-stop'), 8000).catch(() => false);
      check(`${game.title}: red stops the other screen at once`, !!red);
      await fa.click('#pact-stop .pact-ok');
      const calm = await waitFor(async () => !(await fb.isVisible('#pact-stop')), 8000).catch(() => false);
      check(`${game.title}: and is let go on both`, !!calm);
      const kept = await fb.evaluate(() => (JSON.parse(localStorage.getItem('deck-pact-log') || '{}').ops ?? []).length);
      check(`${game.title}: everything is kept on the device`, kept > 8, String(kept));
      await fb.evaluate(() => window.scrollTo(0, 0));
    } else if (game.type === 'likely') {
      await mine.click('#draw');
      await waitFor(async () => (await theirs.locator('#answers button').count()) === 2, 8000).catch(() => undefined);
      await fa.locator('#answers button').nth(1).click();
      await fb.locator('#answers button').nth(1).click();
      const done = await waitFor(async () => /both think|do not agree/i.test(await text(fa, '#said')) && /both think|do not agree/i.test(await text(fb, '#said')), 8000).catch(() => false);
      check(`${game.title}: both votes count on both screens`, !!done);
    }
    await sleep(900);
    await a.page.screenshot({ path: `${shots}/deck-${game.id}.png` });
    if (game.type === 'pact') await b.page.screenshot({ path: `${shots}/deck-${game.id}-b.png` });
    if ([2, 5].includes(deck.games.indexOf(game))) {
      for (const n of [2, 3]) {
        await fa.click('#look');
        await sleep(500);
        await a.page.screenshot({ path: `${shots}/deck-${game.id}-look${n}.png` });
      }
    }
    await r.setDeck(null);
    const gone = await waitFor(async () => !(await fa.isVisible('#table')), 5000).catch(() => false);
    check(`${game.title}: putting the deck away clears the table`, !!gone);
    check(`${game.title}: no page errors`, r.errors.length === 0, r.errors.slice(0, 2).join(' | '));
    await r.close();
  }
} catch (e) {
  check('the test ran to the end', false, e.message.split('\n')[0]);
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
