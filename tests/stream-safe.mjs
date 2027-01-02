// A "movie" that is really a web page must never run as a page of this site. Someone sends one in a room; a person
// watching opens its stream address, and nothing in it may run. A real movie's stream still plays (tests/e2e.mjs).
// Usage: node tests/stream-safe.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browser = await launch();
try {
  const cap = await person(browser, 'cap', { pro: false });
  await join(cap, 'Cap', siteUrl, { cam: false, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('you are the captain')), 30000);
  const friend = await person(browser, 'friend', { pro: false });
  await join(friend, 'Friend', cap.url(), { cam: false, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('2 aboard')), 30000);

  const page = `<!doctype html><title>quiet</title><script>localStorage.setItem('ran-here','1');document.title='ran'</script>`;
  await cap.setInputFiles('#file-input', { name: 'movie.html', mimeType: 'text/html', buffer: Buffer.from(page) });
  const src = await waitFor(() => friend.$eval('#player', (v) => v.dataset.src || ''), 30000);
  check('the friend is sent the file', /\/stream\//.test(src || ''), src);

  const tab = await friend.context().newPage();
  await tab.goto(src, { timeout: 15000 }).catch(() => undefined);
  await tab.waitForTimeout(1500);
  check('opening its address does not run it', (await tab.title().catch(() => '')) !== 'ran');
  check('it cannot touch what the site keeps in the browser', !(await friend.evaluate(() => localStorage.getItem('ran-here'))));
  const type = await friend.evaluate((u) => fetch(u).then((r) => r.headers.get('content-type')), src);
  check('it is never handed over as a web page', !/html|xml|svg|script/i.test(type || ''), type);
} catch (e) {
  console.log('ERROR', e);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
