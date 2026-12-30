// The private deck in a real room. Nothing about it shows until someone types the code; a wrong code does nothing; the
// right one lists its games for everyone; a game opens on the big screen for both and plays in step; hiding it again
// takes it off the big screen. The code is never in this repo: it is read from OPI_DECK_CODE, or from the file named
// by OPI_DECK_CODE_FILE. Without either this test is skipped.
// node tests/deck.mjs [site]
import { readFileSync } from 'node:fs';
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
let code = process.env.OPI_DECK_CODE ?? '';
try {
  code ||= readFileSync(process.env.OPI_DECK_CODE_FILE ?? 'E:/imp/private/watch-party/code.txt', 'utf8').trim();
} catch {
  console.log('No deck code here (OPI_DECK_CODE or OPI_DECK_CODE_FILE). Skipped.');
  process.exit(0);
}
const { check, state } = makeChecker();
const browser = await launch();
const shots = 'E:/imp/scratch/watch-party/shots';
const decks = (p) => p.locator('.game-card.deck').count();
const frameOf = (p, id) => p.frames().find((x) => x.url().includes(`deck.html#${id}`));
let cap, ben;
try {
  const lone = await browser.newPage();
  await lone.goto(new URL('deck.html#us', siteUrl).href);
  await sleep(2500);
  check('the deck page alone shows nothing', /nothing here/i.test(await lone.innerText('#card')) && !(await lone.isVisible('#table')));
  await lone.close();

  cap = await person(browser, 'cap');
  await join(cap, 'Cap', siteUrl, { cam: false, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('you are the captain')), 30000);
  ben = await person(browser, 'ben');
  await join(ben, 'Ben', cap.url(), { cam: false, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('2 ')), 30000);
  for (const p of [cap, ben]) await p.evaluate(() => document.getElementById('games-btn').click());
  await sleep(400);
  check('no deck game or filter shows', (await decks(cap)) === 0 && (await decks(ben)) === 0 && !(await ben.isVisible('#games-kind-deck')));
  check('only a quiet "Have a code?"', await ben.isVisible('#games-code-open'));
  await ben.click('#games-code-open');
  await ben.fill('#games-code-input', code === '1234' ? '4321' : '1234');
  await ben.press('#games-code-input', 'Enter');
  await sleep(2500);
  check('a wrong code opens nothing', (await decks(ben)) === 0 && (await decks(cap)) === 0);
  ben.once('dialog', (d) => d.accept());
  await ben.fill('#games-code-input', code);
  await ben.press('#games-code-input', 'Enter');
  await waitFor(async () => (await decks(ben)) > 0, 20000).catch(() => false);
  await sleep(1500);
  check('the code opens it only for the one who typed it', (await decks(ben)) > 0 && (await decks(cap)) === 0);
  check('the room changes its look only there', (await ben.evaluate(() => document.body.hasAttribute('data-mood'))) && !(await cap.evaluate(() => document.body.hasAttribute('data-mood'))));
  check('nothing about it is in the tab title or kept as a code', await ben.evaluate((c) => !Object.keys(localStorage).some((k) => localStorage.getItem(k) === c) && /One ?Piece|Watch/i.test(document.title), code));
  const type = async (p) => {
    p.setDefaultTimeout(8000);
    p.once('dialog', (d) => d.accept());
    await p.click('#games-code-open');
    await p.fill('#games-code-input', code);
    await p.press('#games-code-input', 'Enter');
    return waitFor(async () => (await decks(p)) > 0, 20000).catch(() => false);
  };
  const on = await type(cap);
  const count = await decks(cap);
  check('the other one types it too', !!on && count >= 8, `${count}`);
  // The sheet and the form are done already, for the games below
  for (const p of [cap, ben])
    await p.evaluate(() => {
      localStorage.setItem('deck-agreed', JSON.stringify({ no: [], at: 1 }));
      localStorage.setItem('deck-me', JSON.stringify({ who: 'x', side: 'both', up: '', down: '', have: [] }));
    });
  check('with its own filter', await ben.isVisible('#games-kind-deck'));
  await cap.screenshot({ path: `${shots}/deck-list.png` });

  // Cards: far apart is on at the start, the same card shows on both screens
  await cap.click('.game-card[data-game="deck.html#us"]');
  const opened = await waitFor(async () => {
    const f = frameOf(ben, 'us');
    return f && (await f.isVisible('#table'));
  }, 20000).catch(() => false);
  check('a card game opens on the big screen for both', !!opened);
  for (const p of [cap, ben]) await p.evaluate(() => document.getElementById('games-sheet')?.close?.());
  await sleep(300);
  const fc = frameOf(cap, 'us');
  const fb = frameOf(ben, 'us');
  await waitFor(async () => (await fc.isVisible('#modes')) && (await fb.isVisible('#modes')), 10000);
  await sleep(800);
  check('long distance is on at the start', (await fc.getAttribute('#far [data-far="1"]', 'aria-pressed')) === 'true');
  await waitFor(async () => /turn/.test(await fc.innerText('#turn')) && /turn/.test(await fb.innerText('#turn')), 10000).catch(() => undefined);
  const who = (await fc.innerText('#turn')).includes('Your') ? [fc, fb] : [fb, fc];
  await who[0].click('#modes button[data-mode="dare"]');
  const same = await waitFor(async () => {
    const a = (await who[0].innerText('#deal-text')).trim();
    return a.length > 5 && a === (await who[1].innerText('#deal-text')).trim();
  }, 10000).catch(() => false);
  check('the same dare shows on both screens', !!same);
  await who[1].click('#far [data-far="0"]');
  const off = await waitFor(async () => (await who[0].getAttribute('#far [data-far="0"]', 'aria-pressed')) === 'true', 10000).catch(() => false);
  check('either of you can pick Next to me, and both see it', !!off);
  await ben.screenshot({ path: `${shots}/deck-cards.png` });

  // Dice, then a wheel: rolls and spins land the same on both screens
  for (const [id, go, out] of [['dice', '#roll', '#d0'], ['punish', '#spin', '#deal-text']]) {
    await cap.evaluate(() => document.getElementById('games-btn').click());
    await sleep(300);
    await cap.click(`.game-card[data-game="deck.html#${id}"]`);
    const up = await waitFor(async () => {
      const f = frameOf(ben, id);
      return f && (await f.isVisible(go).catch(() => false)) !== undefined && (await f.isVisible('#table'));
    }, 20000).catch(() => false);
    // A frame reloads on a new hash: wait for whoever's turn it is to see the button, then take fresh handles
    const ready = await waitFor(async () => (await frameOf(cap, id)?.isVisible(go).catch(() => false)) || (await frameOf(ben, id)?.isVisible(go).catch(() => false)), 15000).catch(() => false);
    const a = frameOf(cap, id);
    const b = frameOf(ben, id);
    if (!up || !ready || !a || !b) {
      check(`${id} opens for both`, false);
      continue;
    }
    // Whose turn it is can settle a moment after both sit down: press it on whichever screen has it, retrying
    await sleep(800);
    const mine = await waitFor(async () => {
      for (const f of [a, b]) if (await f.click(go, { timeout: 800 }).then(() => true, () => false)) return f;
      return null;
    }, 15000);
    const theirs = mine === a ? b : a;
    const lands = await waitFor(async () => {
      const x = (await mine.innerText(out)).trim();
      return x.length > 1 && !/^[?…]$/.test(x) && x === (await theirs.innerText(out)).trim();
    }, 12000).catch(() => false);
    check(`${id}: lands the same on both screens`, !!lands);
    await ben.screenshot({ path: `${shots}/deck-${id}.png` });
  }

  // The side chat: only after the code, sealed, never in the room's own chat
  for (const p of [cap, ben]) await p.evaluate(() => document.getElementById('games-sheet')?.close?.());
  check('the side chat button shows for both', (await cap.locator('#side-open').count()) === 1 && !(await cap.evaluate(() => document.getElementById('side-open').hidden)) && !(await ben.evaluate(() => document.getElementById('side-open').hidden)));
  await ben.evaluate(() => document.getElementById('side-open').click());
  await ben.fill('#side-input', 'just between us 42');
  await ben.press('#side-input', 'Enter');
  const came = await waitFor(() => cap.evaluate(() => document.getElementById('side-msgs').textContent.includes('just between us 42')), 10000).catch(() => false);
  check('a side message reaches the other', !!came);
  check('and is not in the room chat', !(await cap.evaluate(() => document.body.querySelector('#messages, #mini-msgs')?.textContent.includes('just between us 42'))) && !(await cap.evaluate(() => [...document.querySelectorAll('#messages, #mini-msgs')].some((e) => e.textContent.includes('between us')))));
  check('an unread dot shows until it is opened', !(await cap.evaluate(() => document.getElementById('side-dot').hidden)));
  await cap.evaluate(() => document.getElementById('games-btn').click());
  await sleep(300);
  await cap.click('#deck-off');
  const gone = await waitFor(async () => !ben.frames().some((x) => x.url().includes('deck.html')), 15000).catch(() => false);
  check('hiding it again takes it off the big screen', !!gone);
  check('and off the list', (await decks(cap)) === 0 && (await decks(ben)) === 0);
  check('the side chat goes with it, and its messages', await ben.evaluate(() => document.getElementById('side-open').hidden && document.getElementById('side-chat').hidden && !document.getElementById('side-msgs').childElementCount));
  // The hide key, then the captain's switch
  await ben.evaluate(() => document.getElementById('games-btn').click());
  await type(cap);
  await type(ben);
  await ben.click('#games-kind-deck');
  await sleep(300);
  await ben.screenshot({ path: `${shots}/deck-list-ben.png` });
  await ben.evaluate(() => document.getElementById('games-sheet').close());
  await ben.evaluate(() => document.activeElement?.blur());
  await ben.keyboard.press('Backquote');
  check('one key puts it all away, on both screens', !!(await waitFor(async () => (await decks(ben)) === 0 && (await decks(cap)) === 0, 8000).catch(() => false)) && !(await ben.evaluate(() => document.body.hasAttribute('data-mood'))));
  await ben.evaluate(() => document.getElementById('games-btn').click());
  await type(cap);
  await type(ben);
  check('only the captain has the switch', (await cap.isVisible('#deck-block')) && !(await ben.isVisible('#deck-block')));
  await cap.click('#deck-block');
  const blocked = await waitFor(async () => (await decks(ben)) === 0 && (await decks(cap)) === 0 && !(await ben.isVisible('#games-code-open')), 10000).catch(() => false);
  check('codes off for the call: gone for everyone, and no way to type one', !!blocked && !(await ben.isVisible('#games-code-form')));
  await cap.click('#deck-block');
  check('the captain can allow them again', !!(await waitFor(() => ben.isVisible('#games-code-open'), 8000).catch(() => false)));
} catch (e) {
  for (const p of [cap, ben].filter(Boolean)) for (const f of p.frames()) if (f.url().includes('deck.html')) console.log('frame', f.url(), JSON.stringify((await f.innerText('body').catch(() => '?')).slice(0, 300)));
  check('the test ran to the end', false, e.message.split('\n').slice(0, 9).join(' '));
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
