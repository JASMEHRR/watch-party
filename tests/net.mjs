// Connection strength: each person measures their own line and everyone sees bars next to their name.
// node tests/net.mjs [site]
import { launch, person, join, waitFor, makeChecker, openPeople } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch();
try {
  const a = await person(browser, 'A');
  await join(a, 'Asha', siteUrl, { cam: false, mic: false });
  const b = await person(browser, 'B');
  await join(b, 'Bilal', a.url(), { cam: false, mic: false });
  await openPeople(a);
  const bars = await waitFor(() => a.$$eval('#people-list .net-bars', (els) => els.length >= 2 && els.map((e) => e.title)), 20000);
  check('both people show connection bars in People', !!bars, JSON.stringify(bars));
  check('the bars say what they mean (delay in ms)', !!bars && bars.every((t) => /connection: \d+ ms delay/.test(t)));
  check('two browsers on one computer read as a strong connection', !!bars && bars.every((t) => t.startsWith('Strong')));
  await a.screenshot({ path: 'E:/imp/scratch/watch-party/shots/net-bars.png' });
} catch (err) {
  check('no crash', false, String(err?.message ?? err).slice(0, 300));
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
