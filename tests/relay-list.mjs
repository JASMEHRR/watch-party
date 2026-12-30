// The relay list must reach every connection even when it is slow to arrive: a first visit waits for it, and a
// later visit uses the list kept from last time when the server is slow or failing. Prints no logins.
// Usage: node tests/relay-list.mjs [siteUrl]   (the live site: only it asks its own server for the list)
import { launch, person, join, waitFor, sleep, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'https://onepieceit.vercel.app/';
const { check, state } = makeChecker();
const spy = () => {
  window.configs = [];
  const Plain = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Plain {
    constructor(c) {
      super(c);
      window.configs.push(JSON.stringify(c?.iceServers ?? []));
    }
  };
};
const offered = (page) => page.evaluate(() => window.configs.length > 0 && window.configs.every((c) => c.includes('turn:'))).catch(() => false);
const browser = await launch();
try {
  const ctx = await browser.newContext();
  const page = await person(browser, 'rl-ann', { init: spy });
  const pctx = page.context();
  let mode = 'slow';
  await pctx.route('**/api/turn', async (route) => {
    if (mode === 'fail') return route.fulfill({ status: 500, body: '{"error":"down"}', contentType: 'application/json' });
    await sleep(mode === 'slow' ? 5000 : 20000);
    return route.continue().catch(() => undefined);
  });
  // A second person to connect to, with the plain list
  const ben = await person(browser, 'rl-ben');
  await join(ben, 'Ben', siteUrl, { cam: false, mic: false });
  await waitFor(() => ben.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  const room = ben.url();

  const visit = async (label) => {
    await page.goto('about:blank');
    const t0 = Date.now();
    await join(page, 'Ann', room, { cam: false, mic: false });
    const met = await waitFor(() => page.$eval('#status', (e) => e.textContent.includes('2 aboard')), 40000).catch(() => false);
    const s = Math.round((Date.now() - t0) / 1000);
    check(`${label}: joins, with the relay on offer`, !!met && (await offered(page)), `${s} s; ${await page.$eval('#status', (e) => e.textContent).catch(() => '?')}; ${await page.evaluate(() => window.configs.length).catch(() => '?')} links`);
    return s;
  };
  await visit('first visit, the list takes 5 s');
  mode = 'fail';
  await visit('later visit, the server fails');
  mode = 'hang';
  const s = await visit('later visit, the server hangs');
  check('and the hang does not hold the join up long', s <= 15, `${s} s`);
  await ctx.close();
} catch (e) {
  check('the test ran to the end', false, e.message.split('\n')[0]);
} finally {
  await browser.close();
}
console.log(`\n${state.passed ?? ''} passed, ${state.failed ?? 0} failed`);
process.exit(state.failed ? 1 : 0);
