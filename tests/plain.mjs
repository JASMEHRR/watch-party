// All graphics off: one switch stops everything drawn for looks, on this device only, and brings it all back.
// Usage: node tests/plain.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, openPeople, sleep } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const shots = 'E:/imp/scratch/watch-party/shots';
const { check, state } = makeChecker();
const browsers = await Promise.all([launch(), launch()]); // one browser per person
const isPlain = (p) => p.evaluate(() => document.documentElement.classList.contains('plain'));
const frames = (p) => p.evaluate(() => window.opiScenery.frames);
/** Everything on screen that still moves, blurs what is behind it, or lets it show through. */
const leftovers = (p) =>
  p.evaluate(() => {
    const seen = [...document.querySelectorAll('body *')].filter((e) => e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }));
    const name = (e) => e.id || e.className?.baseVal || e.className || e.tagName;
    const blurs = [];
    for (const e of seen) for (const part of [null, '::before', '::after']) if (getComputedStyle(e, part).backdropFilter !== 'none') blurs.push(name(e) + (part ?? ''));
    return { moving: document.getAnimations().filter((a) => a.animationName !== 'mini-fade' && a.playState === 'running').map((a) => a.animationName || a.transitionProperty), blurs };
  });
/** How busy the page is over a few seconds, in percent of one core. */
const load = async (p) => {
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Performance.enable');
  const busy = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value;
  const a = await busy();
  await sleep(3000);
  return Math.round(((await busy()) - a) / 0.03);
};
try {
  const a = await person(browsers[0], 'asha', { realTabs: true });
  await a.goto(siteUrl);
  await waitFor(async () => (await frames(a)) > 5, 8000);
  await a.evaluate(() => localStorage.setItem('opi-theme', 'deep'));
  await a.reload();
  await waitFor(async () => (await frames(a)) > 5, 8000);
  const before = await load(a);

  // The start page
  await a.click('#lobby-plain-btn');
  check('the start page has a button for it', await isPlain(a));
  await sleep(300);
  const f0 = await frames(a);
  await sleep(1200);
  check('the moving picture behind the page is not drawn any more', (await frames(a)) === f0, `${f0} -> ${await frames(a)}`);
  const lobby = await leftovers(a);
  check('nothing on the start page moves or blurs', !lobby.moving.length && !lobby.blurs.length, JSON.stringify(lobby));
  check('the page is one flat colour', await a.evaluate(() => getComputedStyle(document.body).backgroundImage === 'none' && getComputedStyle(document.body).backgroundColor === 'rgb(18, 25, 39)' && !document.querySelector('.atmos').checkVisibility()));
  const after = await load(a);
  check('the computer does much less', after < before / 2 || after <= 2, `${before}% of a core -> ${after}%`);
  await a.screenshot({ path: `${shots}/plain-lobby.png` });

  // It stays, from the very first paint
  const early = await a.context().newPage();
  await early.goto(siteUrl, { waitUntil: 'commit' });
  await early.waitForSelector('body', { state: 'attached' });
  check('it is still on next time, before anything is drawn', await isPlain(early));
  await waitFor(() => early.evaluate(() => !!window.opiScenery), 8000);
  await sleep(500);
  check('and not one frame was drawn', (await frames(early)) === 0, String(await frames(early)));
  await early.close();

  // In a room, with someone who keeps their graphics
  await join(a, 'Asha', siteUrl, { cam: true, mic: false });
  await waitFor(() => a.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  const b = await person(browsers[1], 'bilal', { viewport: { width: 390, height: 844 } });
  await join(b, 'Bilal', a.url(), { cam: true, mic: false });
  await waitFor(() => a.$eval('#status', (e) => e.textContent.includes('2 aboard')), 30000);
  check('the call still shows the other person', !!(await waitFor(() => a.evaluate(() => (document.querySelector('.call-big video')?.videoWidth ?? 0) > 0), 15000)));
  check('it is only for this device', !(await isPlain(b)));
  await sleep(6500); // the joining notices leave
  const room = await leftovers(a);
  check('nothing in the room moves or blurs', !room.moving.length && !room.blurs.length, JSON.stringify(room));
  await a.screenshot({ path: `${shots}/plain-room.png` });

  await a.click('#more-menu > summary');
  check('Creatures and the visualizer are gone from More', await a.evaluate(() => !document.getElementById('creatures-btn').checkVisibility() && !document.getElementById('viz-btn').checkVisibility()));
  await a.screenshot({ path: `${shots}/plain-more.png` });
  await a.keyboard.press('Escape');
  await a.evaluate(() => (document.getElementById('more-menu').open = false));
  await b.evaluate(() => document.querySelector('.react-btn').click());
  check('a reaction still shows', !!(await waitFor(() => a.evaluate(() => { const e = document.querySelector('.float-emoji'); return !!e && getComputedStyle(e).opacity === '1'; }), 5000, 50)));
  await a.evaluate(() => document.getElementById('fx-trail-check').click());
  await sleep(300);
  check('camera effects say why they do not start', await a.evaluate(() => !document.getElementById('fx-trail-check').checked && [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('All graphics are off'))));

  // Panels are solid, so text never sits on see-through glass without its blur
  await openPeople(a);
  const seeThrough = await a.evaluate(() => {
    const alpha = (c) => +(/rgba\(.*,\s*([\d.]+)\)/.exec(c)?.[1] ?? 1);
    return ['.app .topbar', '.app .dock', '#people-panel', '#people-fab', '.toast', '.call-name'].filter((s) => { const e = document.querySelector(s); return e?.checkVisibility() && alpha(getComputedStyle(e).backgroundColor) < 1; });
  });
  check('panels are solid', !seeThrough.length, seeThrough.join(', '));
  const closed = await a.evaluate(() => ['.sheet', '.settings-menu', '.react-pop', '.fx-pop', '.notes-panel', '.chat-panel', '.knock-card', '.share-offer', '.tour-card', '.shield-card'].filter((s) => { const e = document.querySelector(s); return e && /rgba|transparent/.test(getComputedStyle(e).backgroundColor); }));
  check('so are the ones that open later', !closed.length, closed.join(', '));
  check('nothing glows', await a.evaluate(() => getComputedStyle(document.getElementById('pro-btn')).boxShadow === 'none'));
  await a.screenshot({ path: `${shots}/plain-people.png` });
  await a.click('#people-close');

  // Settings, Look: the switch, and everything back as it was
  await a.click('#settings > summary');
  await a.click('.settings-tab[data-sec="look"]');
  check('the switch in Settings, Look is on', await a.isChecked('#plain-check'));
  check('what it turned off is hidden there', await a.evaluate(() => !document.getElementById('theme-grid').checkVisibility() && !document.getElementById('calm-check').checkVisibility()));
  await a.screenshot({ path: `${shots}/plain-settings.png` });
  await a.uncheck('#plain-check');
  const f1 = await frames(a);
  check('switched off, the moving picture is back', !!(await waitFor(async () => (await frames(a)) > f1 + 3, 6000)));
  check('with the same theme and settings as before', await a.evaluate(() => document.body.dataset.theme === 'deep' && !document.body.classList.contains('calm') && !document.getElementById('calm-check').checked && document.getElementById('saver-check').checked));
  await a.screenshot({ path: `${shots}/plain-off-again.png` });

  // A phone
  await b.evaluate(() => document.getElementById('plain-check').click());
  await sleep(500);
  const phone = await leftovers(b);
  check('nothing on a phone moves or blurs', !phone.moving.length && !phone.blurs.length, JSON.stringify(phone));
  await b.screenshot({ path: `${shots}/plain-phone.png` });

  // A very weak computer starts with graphics off, says so once, and remembers what you choose
  const weakAs = (cores, ua) => `Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => ${cores} });${ua ? `Object.defineProperty(navigator, 'userAgent', { get: () => '${ua}' });` : ''}`;
  const w = await person(browsers[1], 'weak', { viewport: { width: 1018, height: 508 }, init: weakAs(2) });
  await w.goto(siteUrl);
  check('a very weak computer starts with graphics off', await isPlain(w));
  check('and is told how to turn them on', !!(await waitFor(() => w.$$eval('.toast', (t) => t.some((x) => x.textContent.includes('keep this computer fast'))), 5000)));
  await w.screenshot({ path: `${shots}/plain-weak.png` });
  // On the front page the notice must not sit on the headline or a button (seen on the netbook)
  for (const [width, height] of [[1018, 508], [1275, 636], [390, 844]]) {
    const f = await person(browsers[1], 'front', { viewport: { width, height }, landing: true, init: weakAs(2) });
    await f.goto(siteUrl);
    await waitFor(() => f.$$eval('.toast', (t) => t.length > 0), 6000, 50);
    const hits = await f.evaluate(() => {
      const n = [...document.querySelectorAll('.toast')].find((x) => x.textContent.includes('keep this computer fast'))?.getBoundingClientRect();
      if (!n) return ['no notice'];
      return [...document.querySelectorAll('.ld-hero h1, .ld-hero button, .ld-top .brand, .ld-top button')].filter((e) => { const words = document.createRange(); words.selectNodeContents(e); return e.checkVisibility() && [...(e.tagName === 'H1' ? words.getClientRects() : [e.getBoundingClientRect()])].some((r) => r.left < n.right && r.right > n.left && r.top < n.bottom && r.bottom > n.top); }).map((e) => e.textContent.trim().slice(0, 30));
    });
    check(`the notice covers nothing on the front page at ${width}x${height}`, !hits.length, hits.join(', '));
    await f.screenshot({ path: `${shots}/front-notice-${width}.png` });
    await f.context().close();
  }
  await w.click('#lobby-plain-btn');
  await w.reload();
  check('choosing graphics there is remembered', !(await isPlain(w)));
  const phone2 = await person(browsers[1], 'iphone', { init: weakAs(2, 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1') });
  await phone2.goto(siteUrl);
  check('an iPhone keeps its graphics', !(await isPlain(phone2)));

  // The front page, for someone new
  const n = await person(browsers[1], 'new', { landing: true, init: () => localStorage.setItem('opi-plain', 'on') });
  await n.goto(siteUrl);
  await waitFor(() => n.evaluate(() => !!window.opiScenery), 8000);
  const front = await leftovers(n);
  check('the front page is flat too', !front.moving.length && !front.blurs.length && (await n.evaluate(() => !document.querySelector('.ld-sky').checkVisibility())), JSON.stringify(front));
  await n.screenshot({ path: `${shots}/plain-front.png` });
} catch (e) {
  console.log('ERROR', e.message.slice(0, 400));
  state.failed++;
} finally {
  await Promise.all(browsers.map((x) => x.close()));
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
