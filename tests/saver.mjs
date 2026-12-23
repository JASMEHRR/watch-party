// Screensaver: after the page sits untouched, ASCII creatures cross it (see-through, clicks pass through); a
// mouse move sends them away; the switch turns it off; an open dialog keeps them away.
import { launch, waitFor, makeChecker, person, join } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const shots = 'E:/imp/scratch/watch-party/shots';
const { check, state } = makeChecker();
const browser = await launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  // Been here before, so the start page opens and not the front page
  await ctx.addInitScript(() => {
    localStorage.setItem('opi-test-saver-ms', '1500');
    localStorage.setItem('opi-been', '1');
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(siteUrl);
  await p.mouse.move(400, 300);
  await waitFor(() => p.evaluate(() => window.opiSaver.count > 0), 8000).catch(() => undefined);
  check('the creatures come out after the page sits idle', await p.evaluate(() => window.opiSaver.count > 0));
  await p.waitForTimeout(2500);
  check('they cross the page in groups', await p.evaluate(() => window.opiSaver.count >= 3), String(await p.evaluate(() => window.opiSaver.count)));
  const look = await p.$eval('canvas.creatures', (c) => ({ pe: getComputedStyle(c).pointerEvents, bg: getComputedStyle(c).backgroundColor, on: c.classList.contains('on') }));
  check('see-through and clicks pass through', look.pe === 'none' && look.bg === 'rgba(0, 0, 0, 0)' && look.on, JSON.stringify(look));
  const below = await p.evaluate(() => document.elementFromPoint(640, 400)?.tagName);
  check('the page under them is still what you click', below !== 'CANVAS', below);
  await p.screenshot({ path: `${shots}/saver-lobby.png` });
  await p.mouse.move(600, 420);
  await p.waitForTimeout(700);
  check('a mouse move sends them away', await p.evaluate(() => !window.opiSaver.showing));
  await p.keyboard.press('Shift');
  await waitFor(() => p.evaluate(() => window.opiSaver.showing), 6000).catch(() => undefined);
  await p.waitForTimeout(900); // the first moment after they appear is ignored on purpose
  await p.keyboard.press('Shift');
  await p.waitForTimeout(700);
  check('a key press sends them away', await p.evaluate(() => !window.opiSaver.showing));

  // An open dialog keeps them away.
  await p.evaluate(() => {
    const d = document.createElement('dialog');
    d.id = 'test-dialog';
    document.body.append(d);
    d.showModal();
  });
  await p.mouse.move(610, 430);
  await p.waitForTimeout(3000);
  check('they stay away while a dialog is open', await p.evaluate(() => !window.opiSaver.showing));
  await p.evaluate(() => document.getElementById('test-dialog').close());

  // The switch turns them off, and the choice is kept.
  await p.$eval('#saver-check', (e) => {
    e.checked = false;
    e.dispatchEvent(new Event('change'));
  });
  await p.mouse.move(620, 440);
  await p.waitForTimeout(3000);
  check('turned off, they do not come', await p.evaluate(() => !window.opiSaver.showing && localStorage.getItem('opi-saver') === 'off'));

  // Play mode from the lobby: full screen with a bar of choices.
  await p.click('#lobby-creatures-btn');
  await waitFor(() => p.evaluate(() => window.opiSaver.playing && window.opiSaver.count > 0), 8000).catch(() => undefined);
  check('Creatures opens play mode with creatures', await p.evaluate(() => window.opiSaver.playing && window.opiSaver.count > 0));
  check('the bar of choices shows', await p.$eval('.creatures-bar', (b) => !b.hidden && b.getBoundingClientRect().width > 200));
  await p.waitForTimeout(1500);
  check('fine characters, each creature its own colour', await p.evaluate(() => window.opiSaver.world.grid.cellW < 3 && window.opiSaver.world.opts.tints === true && window.opiSaver.world.opts.mono === null && new Set(window.opiSaver.world.list.map((c) => c.tint)).size > 1));
  await p.screenshot({ path: `${shots}/creatures-play-clear.png` });
  const sels = await p.$$('.creatures-bar select');
  // A school of koi: they cross on a diagonal, upwards, together.
  await sels[1].selectOption('school');
  await p.waitForTimeout(400);
  const s0 = await p.evaluate(() => window.opiSaver.world.list.map((c) => [c.x, c.y]));
  await p.waitForTimeout(3500);
  await p.screenshot({ path: `${shots}/creatures-school.png` });
  const s1 = await p.evaluate(() => ({ k: window.opiSaver.world.list.map((c) => c.kind), xy: window.opiSaver.world.list.map((c) => [c.x, c.y]), sel: document.querySelectorAll('.creatures-bar select')[0].disabled }));
  const n = Math.min(s0.length, s1.xy.length);
  const avg = (a, i) => a.slice(0, n).reduce((t, v) => t + v[i], 0) / n;
  const dx = Math.abs(avg(s1.xy, 0) - avg(s0, 0));
  const dy = avg(s1.xy, 1) - avg(s0, 1);
  const spread = Math.max(...s1.xy.slice(0, n).map((v) => Math.hypot(v[0] - avg(s1.xy, 0), v[1] - avg(s1.xy, 1))));
  check('a koi school crosses diagonally upwards, together', n >= 10 && s1.k.every((k) => k === 'koi') && dy < -60 && dx > 60 && spread < 260 && s1.sel, JSON.stringify({ n, dx: Math.round(dx), dy: Math.round(dy), spread: Math.round(spread) }));
  // The pointer makes the nearest dart aside.
  // The pointer is food: the nearest ones come to it.
  const lure = await p.evaluate(() => { const w = window.opiSaver.world; const c = w.list.find((k) => k.x > 60 && k.x < w.w - 60 && k.y > 60 && k.y < w.h - 60) || w.list[0]; return [Math.min(1200, Math.max(80, c.x * 1.6 + 120)), Math.min(760, Math.max(120, c.y * 1.6 - 90))]; });
  const gap = () => p.evaluate(([x, y]) => Math.min(...window.opiSaver.world.list.map((c) => Math.hypot(c.x * 1.6 - x, c.y * 1.6 - y))), lure);
  await p.mouse.move(lure[0], lure[1], { steps: 4 });
  const g0 = await gap();
  for (let i = 0; i < 8; i++) { await p.mouse.move(lure[0] + (i % 2), lure[1]); await p.waitForTimeout(200); }
  const g1 = await gap();
  check('the pointer is food: they swim to it', g1 < 40 || g1 < g0 * 0.6, Math.round(g0) + ' -> ' + Math.round(g1));
  check('they do not dart away from it', await p.evaluate(() => window.opiSaver.world.list.every((c) => c.boost < 30)));
  await p.click('.creatures-follow');
  const far = [lure[0] > 640 ? 120 : 1160, lure[1] > 400 ? 150 : 720];
  await p.mouse.move(far[0], far[1], { steps: 4 });
  await p.waitForTimeout(1500);
  const offGap = await p.evaluate(([x, y]) => Math.min(...window.opiSaver.world.list.map((c) => Math.hypot(c.x * 1.6 - x, c.y * 1.6 - y))), far);
  check('Follow cursor can be ticked off', offGap > 60 && (await p.evaluate(() => JSON.parse(localStorage.getItem('opi-creatures')).follow === false)) && (await p.$eval('.creatures-follow', (b) => b.getAttribute('aria-pressed') === 'false')), String(Math.round(offGap)));
  await p.click('.creatures-follow');
  await sels[2].selectOption('natural');
  await p.waitForTimeout(200);
  check('the colour can go back to natural', await p.evaluate(() => window.opiSaver.world.opts.mono === null));
  await sels[2].selectOption('white');
  await sels[1].selectOption('swim');
  await sels[0].selectOption('koi');
  await sels[1].selectOption('swim');
  await p.$eval('.creatures-count input', (e) => {
    e.value = '12';
    e.dispatchEvent(new Event('change'));
  });
  await p.waitForTimeout(400);
  const kinds = await p.evaluate(() => window.opiSaver.world.list.map((c) => c.kind));
  check('picking koi, swim around, 12 gives 12 koi', kinds.length === 12 && kinds.every((k) => k === 'koi'), kinds.join(','));
  check('while playing, clicks reach the page under them', await p.evaluate(() => { const c = document.querySelector('canvas.creatures'); return getComputedStyle(c).pointerEvents === 'none' && document.elementFromPoint(640, 500) !== c; }));
  await p.click('.creatures-bar button:nth-of-type(2)');
  await p.waitForTimeout(500);
  check('the backdrop switches to dark water', await p.evaluate(() => window.opiSaver.world.opts.transparent === false));
  await p.screenshot({ path: `${shots}/creatures-play-dark.png` });
  check('choices are kept', await p.evaluate(() => JSON.parse(localStorage.getItem('opi-creatures')).kind === 'koi'));
  await p.keyboard.press('Escape');
  await p.waitForTimeout(800);
  check('Esc closes play mode', await p.evaluate(() => !window.opiSaver.playing && document.querySelector('.creatures-bar').hidden && !document.body.classList.contains('creatures-play')));
  check('the page is clickable again', await p.evaluate(() => document.elementFromPoint(640, 400)?.tagName !== 'CANVAS'));

  // A phone: the bar fits.
  const small = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await small.addInitScript(() => localStorage.setItem('opi-been', '1'));
  const q = await small.newPage();
  await q.goto(siteUrl);
  await q.click('#lobby-creatures-btn');
  await q.waitForTimeout(1500);
  const fits = await q.$eval('.creatures-bar', (b) => {
    const r = b.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth;
  });
  check('the bar fits a phone', fits);
  check('on a fresh page, Creatures shows creatures', await q.evaluate(() => window.opiSaver.count > 0), String(await q.evaluate(() => window.opiSaver.count)));
  await q.screenshot({ path: `${shots}/creatures-phone.png` });

  // In a room, from More: koi only, running across, as many as allowed.
  const r = await person(browser, 'R', { pro: false });
  await join(r, 'Bday', siteUrl, { cam: false, mic: false });
  await r.evaluate(() => localStorage.setItem('opi-creatures', JSON.stringify({ kind: 'koi', move: 'run', count: 40, clear: true })));
  await r.evaluate(() => document.querySelector('#more-pop')?.closest('details')?.setAttribute('open', ''));
  await r.click('#creatures-btn');
  await waitFor(() => r.evaluate(() => window.opiSaver.count > 0), 8000).catch(() => undefined);
  await r.waitForTimeout(3000);
  const inRoom = await r.evaluate(() => ({ n: window.opiSaver.count, onScreen: window.opiSaver.world.list.filter((c) => c.x > 0 && c.x < window.opiSaver.world.w).length }));
  check('in a room, koi run across', inRoom.n > 0 && inRoom.onScreen > 0 && (await r.evaluate(() => window.opiSaver.world.list.every((c) => c.kind === 'koi'))), JSON.stringify(inRoom));
  await r.screenshot({ path: `${shots}/creatures-room.png` });
  check('no page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('no crash', false, e.message);
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
