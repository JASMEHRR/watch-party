// Two people sit in one room for a while; every time either one stops seeing the other is counted and timed.
// node tests/soak.mjs [site] [minutes]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/', minutes = '4'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch();
try {
  const a = await person(browser, 'a');
  await join(a, 'Asha', siteUrl, { cam: false, mic: false });
  await waitFor(() => a.$eval('#status', (e) => e.textContent.includes('you are the captain')), 30000);
  const b = await person(browser, 'b');
  await join(b, 'Ben', a.url(), { cam: false, mic: false });
  await waitFor(() => a.$eval('#status', (e) => e.textContent.includes('2 ')), 30000);
  const t0 = Date.now();
  const drops = [];
  let was = [true, true];
  while (Date.now() - t0 < Number(minutes) * 60000) {
    const now = await Promise.all([a, b].map((p) => p.$eval('#status', (e) => e.textContent).then((s) => /\b2 /.test(s), () => false)));
    now.forEach((ok, i) => {
      if (was[i] && !ok) drops.push(`${['Asha', 'Ben'][i]} lost the other at ${Math.round((Date.now() - t0) / 1000)}s`);
      if (!was[i] && ok) drops.push(`${['Asha', 'Ben'][i]} back at ${Math.round((Date.now() - t0) / 1000)}s`);
    });
    was = now;
    await sleep(1000);
  }
  for (const d of drops) console.log('  ' + d);
  check(`no drops in ${minutes} minutes`, drops.length === 0, `${drops.length} changes`);
} catch (e) {
  check('the test ran to the end', false, e.message.split('\n')[0]);
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
