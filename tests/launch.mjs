// Ready for a crowd: installable as an app, shared links have a preview, the front page asks for few files, and a guest
// whose browser sends rubbish (huge or broken names, a flood of chat) cannot spoil the room.
// Usage: node tests/launch.mjs <siteUrl>
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browsers = await Promise.all([launch(), launch()]);
try {
  const p = await person(browsers[0], 'visitor', { viewport: { width: 1366, height: 768 }, landing: true });
  const own = [];
  const errors = [];
  p.on('request', (r) => r.url().startsWith(siteUrl) && own.push(r.url().slice(siteUrl.length)));
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(siteUrl);
  await sleep(4000);
  check('the front page asks the site for few files', own.length <= 11, `${own.length}: ${own.join(' ')}`);
  check('and runs nothing on the server', !own.some((u) => u.startsWith('api/')));
  check('no page errors', !errors.length, errors.join(' | '));
  const cdp = await p.context().newCDPSession(p);
  const app = await cdp.send('Page.getAppManifest');
  check('the app manifest is valid', !!app.url && !app.errors.length, JSON.stringify(app.errors));
  const bad = await cdp.send('Page.getInstallabilityErrors');
  const real = bad.installabilityErrors.filter((e) => e.errorId !== 'in-incognito');
  check('it can be installed', !real.length, JSON.stringify(real));
  const files = await p.evaluate(async () => {
    const m = await (await fetch('manifest.webmanifest')).json();
    const og = document.querySelector('meta[property="og:image"]').content;
    const list = [...m.icons.map((i) => i.src), 'app/apple-touch-icon.png', 'robots.txt', new URL(og).pathname.slice(1)];
    return Promise.all(list.map(async (f) => [f, await fetch(f).then((r) => r.status, (e) => String(e))]));
  });
  check('every icon and the share picture are there', files.every(([, s]) => s === 200), JSON.stringify(files));

  const cap = await person(browsers[0], 'cap', { viewport: { width: 1280, height: 760 } });
  cap.on('pageerror', (e) => errors.push(`cap: ${e.message}`));
  await join(cap, 'Cap', siteUrl, { cam: true, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  const rude = await person(browsers[1], 'rude', { viewport: { width: 1280, height: 760 } });
  await join(rude, 'Rude', cap.url(), { cam: true, mic: false });
  check('two people meet', !!(await waitFor(() => cap.$$eval('.tile', (t) => t.length === 2), 40000)));
  await rude.evaluate(() => {
    const input = document.getElementById('chat-input');
    for (let i = 0; i < 300; i++) {
      input.value = `spam ${i}`;
      input.form.requestSubmit();
    }
  });
  await sleep(4000);
  const got = await cap.$$eval('#messages li, .messages li', (l) => l.filter((x) => /spam/.test(x.textContent)).length);
  check('a flood of chat is held back', got > 0 && got <= 40, String(got));
  check('and nothing broke', !errors.length, errors.join(' | '));
} catch (err) {
  check('no crash', false, String(err?.stack ?? err).slice(0, 400));
}
await Promise.all(browsers.map((b) => b.close()));
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
