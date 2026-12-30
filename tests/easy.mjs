// The logo goes home, bars hide by themselves, crisp voice, free notes, the games filter and How to play.
//   node tests/easy.mjs [siteUrl]
import { launch, person, join, waitFor, sleep, makeChecker } from './helpers.mjs';
import { fakeAis, asked, list, until } from './ai-stand-ins.mjs';
const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const b = await launch();
const op = (p, s) => p.$eval(s, (e) => { const c = getComputedStyle(e); return c.visibility === 'hidden' ? 0 : +c.opacity; });
try {
  const a = await person(b, 'ann', { viewport: { width: 1366, height: 768 }, autohide: true });
  const errors = [];
  a.on('pageerror', (e) => errors.push(e.message));
  await fakeAis(a);
  await a.goto(siteUrl);
  await a.waitForSelector('#lobby:not([hidden])');
  await a.click('#lobby .brand');
  check('the logo on the start page opens the front page', !!(await waitFor(() => a.evaluate(() => document.documentElement.classList.contains('landing-on')), 3000)));
  await join(a, 'Ann', siteUrl, { cam: true, mic: true });
  await a.click('.topbar .brand');
  check('in a room it asks first', !!(await waitFor(() => a.$('#home-sheet[open]'), 3000)));
  await a.click('#home-stay');
  check('Stay here keeps the room', !(await a.$('#home-sheet[open]')) && (await a.isVisible('#dock')));

  // Alone, you fill the screen and nothing asks for a movie
  const big = await waitFor(() => a.$eval('.call-big .call-face.self', (e) => { const r = e.getBoundingClientRect(); return r.width === innerWidth && r.height === innerHeight; }), 8000);
  check('alone, your camera fills the whole screen', !!big && !(await a.isVisible('#add-card')), await a.evaluate(() => { const f = document.querySelector('.call-face'); const v = f?.querySelector('video'); const r = f?.getBoundingClientRect(); return JSON.stringify([f?.className, r?.width, r?.height, innerWidth, innerHeight, v?.videoWidth, v?.hidden, v?.paused, visualViewport.scale]); }));
  await a.screenshot({ path: 'E:/imp/scratch/watch-party/shots/alone.png' });
  await a.mouse.move(683, 740);
  await a.click('#call-add');
  check('the film button opens Add a movie', await a.isVisible('#add-card'));
  await a.keyboard.press('Escape');
  check('Escape goes back to your camera', !(await a.isVisible('#add-card')));

  // Games and Share in the bar
  check('Games and Share screen stand in the bar', (await a.isVisible('#games-btn')) && (await a.isVisible('#share-btn')));
  const words = await a.$$eval('#dock .dock-group > .btn.icon, #dock .dock-group > details > summary', (e) => e.filter((x) => x.offsetWidth).map((x) => x.dataset.word || `none:${x.id}`));
  check('every button in the bar has a name', words.length > 5 && !words.some((w) => w.startsWith('none')), words.join(', '));
  const slim = await a.$eval('#mic-btn', (e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; });
  check('and the bar is slim, round icons', slim === '46x46', slim);
  await a.click('#games-btn');
  await a.click('#games-kinds [data-kind="learn"]');
  const learn = await a.$$eval('.game-card', (e) => e.filter((x) => x.offsetWidth).map((x) => x.dataset.game));
  check('Learn shows chess and stocks', learn.join() === 'chess.html,stocks.html', learn.join());
  await a.keyboard.press('Escape');

  // Free notes: nothing leaves the page
  await a.click('#more-menu > summary');
  await a.click('#notes-btn');
  for (const t of ['We decided to watch the pirate movie on Friday', 'Kai will bring popcorn and juice']) { await a.fill('#notes-input', t); await a.press('#notes-input', 'Enter'); }
  await a.click('#notes-write');
  check('free notes are written with Decided and To do', await until(async () => (await list(a)).some((t) => /Decided:[\s\S]*Friday/.test(t) && /To do:[\s\S]*popcorn/.test(t))));
  check('and no AI company was asked', asked.length === 0);
  await a.keyboard.press('Escape');

  // Crisp voice with a friend
  const f = await person(b, 'ben', { viewport: { width: 1366, height: 768 } });
  await join(f, 'Ben', a.url(), { cam: true, mic: true });
  await waitFor(() => a.$$eval('.tile', (t) => t.length === 2), 30000);
  const mic = () => a.evaluate(() => window.opiMic());
  await a.$eval('#crisp-check', (e) => e.click());
  check('crisp voice treats the mic', !!(await waitFor(async () => /crisp/.test((await mic()).kind), 15000)), JSON.stringify((await mic()).kind));
  const rate = () => a.evaluate(() => window.opiVoices());
  check('and it goes out in better quality', !!(await waitFor(async () => (await rate()).some((v) => v.max === 96000), 8000)), JSON.stringify(await rate()));
  const kbps = async () => { const x = (await rate())[0]?.bytes ?? 0; await sleep(4000); return Math.round((((await rate())[0]?.bytes ?? 0) - x) * 8 / 4000); };
  const high = await kbps();
  await a.$eval('#crisp-check', (e) => e.click());
  check('off puts it back', !!(await waitFor(async () => !/crisp/.test((await mic()).kind) && (await rate()).every((v) => !v.max), 8000)));
  await sleep(1500);
  const low = await kbps();
  check('measured: crisp really sends more', high > low * 1.3, `${low} to ${high} kbit/s`);

  // Bars go by themselves in a call, and come back
  await a.mouse.move(600, 400);
  await a.evaluate(() => document.activeElement?.blur());
  check('in a call the top bar hides by itself', !!(await waitFor(async () => (await op(a, '.topbar')) === 0, 9000)));
  check('so does the bottom bar', !!(await waitFor(async () => (await op(a, '#dock')) === 0, 4000)));
  await a.mouse.move(600, 5);
  await a.mouse.move(610, 3);
  check('the top edge brings it back', !!(await waitFor(async () => (await op(a, '.topbar')) > 0.9, 4000)));
  check('no errors on the page', errors.length === 0, errors.join(' | '));

  // Every game explains itself
  const g = await (await b.newContext({ viewport: { width: 1100, height: 620 } })).newPage();
  const bad = [];
  for (const n of ['play', 'pool', 'sketch', 'land', 'worms', 'snakes', 'four', 'memory', 'flip', 'boxes', 'race', 'chess', 'stocks']) {
    await g.goto(`${siteUrl}${n}.html`);
    await g.click('#how', { timeout: 5000 }).catch(() => undefined);
    const ok = await waitFor(() => g.evaluate(() => { const d = document.querySelector('.how[open]'); return !!d && d.querySelectorAll('li').length > 1 && d.scrollWidth <= d.clientWidth + 1; }), 4000);
    if (!ok) bad.push(n);
  }
  check('all 12 games have How to play', !bad.length, bad.join());
} catch (e) {
  check('the test ran to the end', false, e.message.split('\n')[0]);
} finally {
  await b.close();
  console.log(`\n${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
