// An old netbook: 1024x600 (the page gets about 1018x508), and the same one zoomed to 125%. Every choice in every
// panel has to be reachable: scrolled into view, it is on screen and nothing else sits on top of it.
// Usage: node tests/small-screen.mjs [siteUrl]
import { launch, person, waitFor, makeChecker, sleep, openAdd } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const shots = 'E:/imp/scratch/watch-party/shots';
const { check, state } = makeChecker();
const SIZES = [[1018, 508], [819, 406]];
/** Controls inside `sel` that someone could not click, with why. */
const outOfReach = (p, sel) =>
  p.evaluate(async (s) => {
    const box = document.querySelector(s);
    if (!box?.checkVisibility()) return ['(panel is not open)'];
    const bad = [];
    for (const e of box.querySelectorAll('button, input, select, textarea, a[href], summary')) {
      if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || e.disabled) continue;
      const hit = e.closest('label') ?? e;
      hit.scrollIntoView({ block: 'center', behavior: 'instant' });
      await new Promise((r) => requestAnimationFrame(r));
      const r = (e.type === 'checkbox' || e.type === 'range' ? hit : e).getBoundingClientRect();
      if (!r.width) continue;
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const top = document.elementFromPoint(x, y);
      const name = e.id || e.dataset.sec || e.getAttribute('aria-label') || e.textContent.trim().slice(0, 24);
      if (!top) bad.push(`${name}: off screen at ${Math.round(x)},${Math.round(y)}`);
      else if (!(hit.contains(top) || top.contains(hit) && top.closest(s) || top.closest('label') === hit)) bad.push(`${name}: under ${top.id || top.className || top.tagName}`);
    }
    return bad;
  }, sel);
const browser = await launch();
const run = async ([width, height]) => {
  const at = `${width}x${height}`;
  const p = await person(browser, at, { viewport: { width, height }, realTabs: true });
  const reach = async (what, sel) => {
    const bad = await outOfReach(p, sel);
    check(`${at}: everything in ${what} can be clicked`, !bad.length, bad.slice(0, 8).join(' | '));
    await p.screenshot({ path: `${shots}/small-${width}-${what.replace(/\W+/g, '-')}.png` });
  };
  await p.goto(siteUrl);
  await sleep(800);
  await p.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
  await reach('the start page', '#lobby');
  await p.fill('#name-input', 'Asha');
  await p.uncheck('#mic-check');
  await p.click('#lobby-btn');
  await p.waitForSelector('#app:not([hidden])');
  await waitFor(() => p.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  await p.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
  await openAdd(p);
  await reach('the Add a movie card', '#empty');
  await p.click('#add-close');
  await reach('the call bar', '#dock');
  await p.evaluate(() => (document.getElementById('settings').open = true));
  for (const sec of ['layout', 'movie', 'room', 'camera', 'ai', 'look']) {
    await p.evaluate((s) => document.querySelector(`.settings-tab[data-sec="${s}"]`).click(), sec);
    await reach(`Settings, ${sec}`, '.settings-menu');
  }
  await p.evaluate(() => (document.getElementById('settings').open = false));
  for (const [what, menu, pop] of [['More', '#more-menu', '#more-pop'], ['Effects', '#fx-menu', '#fx-pop'], ['Reactions', '#react-menu', '#react-pop']]) {
    await p.evaluate((m) => (document.querySelector(m).open = true), menu);
    await sleep(350);
    await reach(what, pop);
    await p.evaluate((m) => (document.querySelector(m).open = false), menu);
  }
  await p.evaluate(() => document.getElementById('people-fab').click());
  await sleep(700);
  await reach('People', '#people-panel');
  await p.evaluate(() => document.getElementById('people-fab').click());
  await p.evaluate(() => document.getElementById('chat-fab').click());
  await sleep(700);
  await reach('Chat', '.chat-panel');
  await p.evaluate(() => document.getElementById('chat-fab').click());
  await p.keyboard.press('Escape');
  await p.evaluate(() => { document.activeElement?.blur(); document.getElementById('notes-btn').click(); });
  await sleep(400);
  await reach('Notes', '#notes-panel');
  await p.context().close();
};
try {
  for (const s of SIZES) await run(s);
} catch (e) {
  console.log('ERROR', e.message.slice(0, 400));
  state.failed++;
} finally {
  await browser.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
