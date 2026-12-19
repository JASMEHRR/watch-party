// Pro gifts, the parts a test browser can reach (it cannot sign in to Google): a gift link waits for sign-in,
// the owner's tools stay hidden for everyone else, and the Pro button lights up for your own Pro.
// node tests/gift.mjs [site]
import { launch, person, join, waitFor, makeChecker, openPeople } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch();
try {
  const a = await person(browser, 'A', { pro: false });
  await a.goto(new URL('#pro=PRO-ABCD-EFGH-JKMN-PQRS', siteUrl).href);
  await waitFor(() => a.evaluate(() => document.getElementById('pro-sheet').open), 10000);
  check('a gift link opens the Pro sheet', await a.evaluate(() => document.getElementById('pro-sheet').open));
  const msg = (await waitFor(() => a.$eval('#pro-error', (e) => !e.hidden && e.textContent), 10000)) || '';
  check(
    'signed out, it says to sign in and keeps the gift for this tab',
    /Sign in with Google/.test(msg) && (await a.evaluate(() => sessionStorage.getItem('opi-pending-gift'))) === 'ABCDEFGHJKMNPQRS',
    msg,
  );
  check('the gift code leaves the address bar', !(await a.evaluate(() => location.hash)).includes('PRO-'));
  check('only the owner sees Give Pro tools', await a.$eval('#pro-owner', (e) => e.hidden));
  await a.evaluate(() => document.getElementById('pro-sheet').close());

  await join(a, 'A', siteUrl, { cam: false, mic: false });
  const b = await person(browser, 'B');
  await join(b, 'B', a.url(), { cam: false, mic: false });
  await openPeople(a);
  await waitFor(() => a.$$eval('#people-list .person', (els) => els.length >= 2), 20000);
  check('no Give Pro button for people who are not the owner', (await a.$$('#people-list .give-pro')).length === 0);
  const lit = await waitFor(
    () => b.$eval('#pro-btn', (e) => e.classList.contains('on') && e.classList.contains('mine') && e.textContent.includes("You're Pro")),
    15000,
  );
  check("your own Pro lights up the button and says You're Pro", !!lit);
  const glow = await b.$eval('#pro-btn', (e) => getComputedStyle(e).boxShadow);
  check('the lit button glows', glow !== 'none', glow.slice(0, 60));
  await b.screenshot({ path: 'E:/imp/scratch/watch-party/shots/pro-lit.png', clip: { x: 0, y: 0, width: 1280, height: 120 } });
  check('A (no Pro of their own) is not lit as theirs', await a.$eval('#pro-btn', (e) => !e.classList.contains('mine')));
} catch (err) {
  check('no crash', false, String(err?.message ?? err).slice(0, 300));
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
