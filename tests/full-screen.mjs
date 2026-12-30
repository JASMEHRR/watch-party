// Full screen: every button that shows can be pressed, with a movie, a shared screen, games and on a phone, and your
// layout is back afterwards.
// Usage: node tests/full-screen.mjs [siteUrl] [videoPath]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const videoPath = process.argv[3] || 'E:/imp/scratch/watch-party/test.mp4';
const { check, state } = makeChecker();
const shots = 'E:/imp/scratch/watch-party/shots';
const status = (p) => p.$eval('#status', (e) => e.textContent).catch(() => '');
/** Buttons that show but have something else on top of them. */
const covered = (p) =>
  p.evaluate(() => {
    const out = [];
    let seen = 0;
    for (const e of document.querySelectorAll('button, summary, input, select')) {
      const r = e.getBoundingClientRect();
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      if (e.closest('#empty') && document.querySelector('.stage.share-on-stage')) continue; // fully behind the shared screen
      if (r.width < 4 || r.height < 4 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || getComputedStyle(e).pointerEvents === 'none') continue;
      const h = document.elementFromPoint(x, y);
      seen++;
      if (!h || !(e.contains(h) || h.contains(e))) out.push(`${e.id || e.getAttribute('aria-label') || e.textContent.trim().slice(0, 24)} under ${h?.id || h?.className || h?.tagName}`);
      else if (document.fullscreenElement && !document.fullscreenElement.contains(e)) out.push(`${e.id} left outside`);
    }
    return { seen, out };
  });
const wake = async (p) => {
  await p.mouse.move(500, 300);
  // The bars slide in when the mouse comes near the edge they are on
  const { width, height } = p.viewportSize();
  // Over a game it is the small handle at the bottom
  await p.mouse.move(width * 0.5, height - (await p.evaluate(() => document.body.matches('.room-full:has(.gaming)')) ? 12 : 40), { steps: 5 });
  await sleep(700);
};
const isFull = (p) => p.evaluate(() => !!document.fullscreenElement);
const layout = (p) => p.getAttribute('#app', 'data-layout');
async function room(opts, name) {
  const [b1, b2] = await Promise.all([launch(), launch()]);
  const a = await person(b1, name, { autohide: true, ...opts });
  await join(a, 'Ann', siteUrl);
  await waitFor(() => status(a).then((s) => s.includes('captain')), 30000);
  const f = await person(b2, `${name}-friend`, { viewport: { width: 1000, height: 700 } });
  await join(f, 'Ben', a.url());
  await waitFor(() => status(a).then((s) => s.includes('2 aboard')), 40000);
  return { a, f, close: () => Promise.all([b1.close(), b2.close()]) };
}
async function press(p, what, sel, done) {
  await wake(p);
  const err = await p.click(sel, { timeout: 4000 }).then(() => '', (e) => e.message.split('\n').find((l) => /intercepts|not visible/.test(l)) ?? e.message.slice(0, 100));
  check(what, !err && (!done || !!(await waitFor(done, 4000, 100))), err);
}

async function movie() {
  const { a, close } = await room({ viewport: { width: 1366, height: 768 } }, 'movie');
  await a.selectOption('#layout-select', 'split').catch(() => undefined);
  await a.evaluate(() => { const s = document.getElementById('layout-select'); if (s && s.value !== 'split') { s.value = 'split'; s.dispatchEvent(new Event('change')); } });
  await a.setInputFiles('#file-input', videoPath);
  await waitFor(() => a.evaluate(() => document.getElementById('player').videoWidth > 0), 20000);
  await sleep(800);
  const before = await layout(a);
  await a.keyboard.press('Escape');
  await a.evaluate(() => document.getElementById('mc-full').click());
  await waitFor(() => isFull(a));
  await sleep(700);
  await wake(a);
  const s = await a.evaluate(() => { const r = document.getElementById('stage').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), innerWidth, innerHeight]; });
  check('Movie: it fills the screen', s[0] >= s[2] - 2 && s[1] >= s[3] - 2, s.join());
  const c = await covered(a);
  check('Movie: nothing covers a button', c.seen > 12 && !c.out.length, `${c.seen} buttons ${c.out.join(' | ')}`);
  await a.screenshot({ path: `${shots}/fs-movie.png` });
  const mic = await a.getAttribute('#mic-btn', 'class');
  await press(a, 'Movie: the mic button works', '#mic-btn', async () => (await a.getAttribute('#mic-btn', 'class')) !== mic);
  await press(a, 'Movie: play works', '#mc-play');
  await press(a, 'Movie: chat opens', '#chat-fab', () => a.isVisible('#chat-input'));
  await a.click('#chat-fab').catch(() => undefined);
  await press(a, 'Movie: the button leaves full screen', '#mc-full', async () => !(await isFull(a)));
  await sleep(500);
  check('Movie: your own layout is back', (await layout(a)) === before && (await a.evaluate(() => document.getElementById('layout-select').value)) === before, `${before} then ${await layout(a)}`);
  await close();
}
async function games() {
  const { a, close } = await room({ viewport: { width: 1366, height: 768 } }, 'games');
  for (const g of ['four.html', 'pool.html', 'play.html']) {
    await a.evaluate(() => document.getElementById('games-btn').click());
    await a.click(`.game-card[data-game="${g}"]`);
    await waitFor(() => a.isVisible('#stage-game'));
    await sleep(1500);
    await press(a, `${g}: full screen opens`, '#stage-game-full', () => isFull(a));
    await sleep(600);
    await wake(a);
    const c = await covered(a);
    check(`${g}: nothing covers a button`, c.seen > 4 && !c.out.length, `${c.seen} buttons ${c.out.join(' | ')}`);
    const inside = a.frameLocator('#stage-game-frame');
    for (const s of g === 'play.html' ? ['#card-mouse', '#restart'] : ['#vs-computer', '#restart'])
      check(`${g}: ${s} inside the game works`, await inside.locator(s).click({ timeout: 4000 }).then(() => true, () => false));
    await a.screenshot({ path: `${shots}/fs-${g}.png` });
    const cams = () => a.isVisible('#cam-float');
    check(`${g}: the game fills the whole screen`, await a.evaluate(() => { const r = document.getElementById('stage-game-frame').getBoundingClientRect(); return r.width >= innerWidth - 1 && r.height >= innerHeight - 1; }));
    check(`${g}: the cameras are small and on top`, await a.evaluate(() => { const r = document.getElementById('cam-float').getBoundingClientRect(); return r.width > 150 && r.width < 260 && r.height < 70 && !!document.elementFromPoint(r.x + r.width / 4, r.y + 20)?.closest('#cam-float'); }));
    if (g === 'pool.html') {
      const tile = () => a.evaluate(() => document.querySelector('#cam-float .mini').getBoundingClientRect().width);
      const w0 = await tile();
      await a.hover('#cam-float');
      const g0 = await a.locator('#cam-size').boundingBox();
      await a.mouse.move(g0.x + 13, g0.y + 13);
      await a.mouse.down();
      await a.mouse.move(g0.x + 73, g0.y + 53, { steps: 6 });
      await a.mouse.up();
      const w1 = await tile();
      check(`${g}: dragging the grip makes the cameras bigger, and it is kept`, w1 > w0 + 30 && Number(await a.evaluate(() => localStorage.getItem('opi-game-cams-size'))) > 96, `${w0} to ${w1}`);
      await a.screenshot({ path: `${shots}/fs-big-cams.png` });
      await a.focus('#cam-size');
      for (let k = 0; k < 8; k++) await a.keyboard.press('ArrowDown');
      check(`${g}: and the arrow keys make them smaller`, (await tile()) < w1, String(await tile()));
      const kept = await tile();
      await inside.locator('body').press('f');
      await waitFor(async () => !(await isFull(a)), 3000);
      await inside.locator('body').press('f');
      await waitFor(() => isFull(a), 3000);
      await a.waitForTimeout(500);
      check(`${g}: the size holds after leaving full screen and coming back`, Math.abs((await tile()) - kept) < 3, `${kept} then ${await tile()}`);
      await a.evaluate(() => localStorage.removeItem('opi-game-cams-size'));
      await a.evaluate(() => document.getElementById('cam-float').style.removeProperty('--gcam'));
    }
    check(`${g}: the bars slide away`, !!(await waitFor(() => a.evaluate(() => document.body.classList.contains('dock-rest') && getComputedStyle(document.querySelector('.stage-game-bar')).opacity === '0'), 7000)));
    await a.screenshot({ path: `${shots}/fs-rest-${g}.png` });
    const was = await a.getAttribute('#mic-btn', 'aria-label');
    await press(a, `${g}: the mic is on the bar`, '#stage-game-mic', async () => (await a.getAttribute('#mic-btn', 'aria-label')) !== was && (await a.getAttribute('#stage-game-mic', 'aria-label')) === (await a.getAttribute('#mic-btn', 'aria-label')));
    await press(a, `${g}: the cameras hide`, '#stage-game-cams', async () => !(await cams()));
    await press(a, `${g}: and they come back`, '#stage-game-cams', cams);
    await inside.locator('body').press('f');
    check(`${g}: F leaves full screen from inside the game`, !!(await waitFor(async () => !(await isFull(a)), 3000)));
    await inside.locator('body').press('f');
    check(`${g}: and F opens it`, !!(await waitFor(() => isFull(a), 3000)));
    await press(a, `${g}: the button leaves full screen`, '#stage-game-full', async () => !(await isFull(a)));
  }
  await close();
}
async function phone() {
  const { a, close } = await room({ viewport: { width: 390, height: 844 } }, 'phone');
  await a.setInputFiles('#file-input', videoPath);
  await waitFor(() => a.evaluate(() => document.getElementById('player').videoWidth > 0), 20000);
  await sleep(600);
  await a.evaluate(() => document.getElementById('mc-full').click());
  await waitFor(() => isFull(a));
  await sleep(600);
  await wake(a);
  let c = await covered(a);
  check('Phone: nothing covers a button over the movie', c.seen > 6 && !c.out.length, `${c.seen} buttons ${c.out.join(' | ')}`);
  await a.screenshot({ path: `${shots}/fs-phone-movie.png` });
  const fills = () => a.evaluate(() => { const r = document.getElementById('stage').getBoundingClientRect(); return r.width >= innerWidth - 2 && r.height >= innerHeight - 2; });
  check('Phone: the movie takes the whole screen', await fills());
  await a.setViewportSize({ width: 844, height: 390 });
  await wake(a);
  c = await covered(a);
  check('Phone on its side: the same, and nothing covers a button', (await fills()) && c.seen > 6 && !c.out.length, `${c.seen} buttons ${c.out.join(' | ')}`);
  await a.screenshot({ path: `${shots}/fs-phone-side.png` });
  await a.setViewportSize({ width: 390, height: 844 });
  await a.evaluate(() => document.getElementById('mc-full').click());
  await waitFor(async () => !(await isFull(a)));
  await a.evaluate(() => document.getElementById('games-btn').click());
  await a.click('.game-card[data-game="four.html"]');
  await sleep(1500);
  await press(a, 'Phone: a game goes full screen', '#stage-game-full', () => isFull(a));
  await sleep(600);
  c = await covered(a);
  check('Phone: nothing covers a button over a game', c.seen > 4 && !c.out.length, `${c.seen} buttons ${c.out.join(' | ')}`);
  await a.screenshot({ path: `${shots}/fs-phone-game.png` });
  check('Phone: the close button is all there', await a.evaluate(() => document.getElementById('stage-game-close').getBoundingClientRect().right <= innerWidth - 4));
  await press(a, 'Phone: and it leaves', '#stage-game-full', async () => !(await isFull(a)));
  await close();
}
async function share() {
  const { a, f, close } = await room({ viewport: { width: 1366, height: 768 } }, 'share');
  // A drawn picture stands in for a real screen
  await f.evaluate(() => {
    navigator.mediaDevices.getDisplayMedia = async () => {
      const c = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 });
      const x = c.getContext('2d');
      setInterval(() => { x.fillStyle = '#246'; x.fillRect(0, 0, 1280, 720); x.fillStyle = '#fff'; x.fillText(String(Date.now()), 100, 100); }, 100);
      return c.captureStream(10);
    };
    document.getElementById('share-btn').click();
  });
  check('Share: it arrives', !!(await waitFor(() => a.evaluate(() => !!document.querySelector('.screen-tile video')?.videoWidth), 20000)));
  await wake(a);
  await a.evaluate(() => [...document.querySelectorAll('.screen-tile button')].find((b) => b.textContent === 'Full screen').click());
  await waitFor(() => isFull(a));
  await sleep(700);
  await wake(a);
  const c = await covered(a);
  check('Share: nothing covers a button', c.seen > 8 && !c.out.length, `${c.seen} buttons ${c.out.join(' | ')}`);
  await a.screenshot({ path: `${shots}/fs-share.png` });
  await press(a, 'Share: the camera button works', '#cam-btn');
  await close();
}
const jobs = [movie, games, phone, share];
const next = async () => {
  for (let j = jobs.shift(); j; j = jobs.shift()) await j().catch((e) => check('no crash', false, e.message.slice(0, 300)));
};
await Promise.all([next(), next()]);
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
