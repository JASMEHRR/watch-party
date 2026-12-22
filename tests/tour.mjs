// The walkthrough inside a room: it opens by itself for someone's first room, lights up real buttons, stays on screen on a
// computer and a phone, can be skipped, and is there again under More.
//   node tests/tour.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const SHOTS = 'E:/imp/scratch/watch-party/shots/';
const { check, state } = makeChecker();
const [b1, b2] = await Promise.all([launch(), launch()]);
const errors = [];
const open = (p) => p.evaluate(() => !!document.getElementById('tour'));
/** Walks through every stop; each must have its card whole on screen and its light on something real. */
const walk = async (p, tag) => {
  const seen = [];
  for (let i = 0; i < 12; i++) {
    await sleep(560);
    const s = await p.evaluate(() => {
      const c = document.querySelector('.tour-card').getBoundingClientRect();
      const l = document.querySelector('.tour-light').getBoundingClientRect();
      const under = document.elementsFromPoint(l.left + l.width / 2, l.top + l.height / 2).find((e) => !e.closest('.tour'));
      return {
        title: document.getElementById('tour-title').textContent,
        card: c.left >= 0 && c.top >= 0 && c.right <= innerWidth && c.bottom <= innerHeight,
        lit: l.width > 20 && l.height > 20 && !!under,
        over: !(c.right < l.left || c.left > l.right || c.bottom < l.top || c.top > l.bottom),
        last: document.getElementById('tour-next').textContent === 'Done',
      };
    });
    seen.push(s);
    if (i === 0 || i === 3 || s.last) await p.screenshot({ path: `${SHOTS}tour-${tag}-${i}.png` });
    await p.evaluate(() => document.getElementById('tour-next').click());
    if (s.last) break;
  }
  return seen;
};
const fine = (seen) => seen.length >= 6 && seen.every((s) => s.card && s.lit) && seen.filter((s) => s.over).length <= 1;
const bad = (seen) => seen.map((s) => `${s.title}${s.card ? '' : ' CARD'}${s.lit ? '' : ' DARK'}${s.over ? ' OVER' : ''}`).join(', ');

try {
  const [kai, phone] = await Promise.all([person(b1, 'Kai', { tour: true }), person(b2, 'Pho', { tour: true, viewport: { width: 390, height: 780 } })]);
  for (const p of [kai, phone]) p.on('pageerror', (e) => errors.push(e.message));
  await Promise.all([join(kai, 'Kai', siteUrl), join(phone, 'Pho', siteUrl)]);
  check('it opens by itself in a first room', !!(await waitFor(() => open(kai), 25000)));
  check('on a phone too', !!(await waitFor(() => open(phone), 25000)));
  const [a, b] = await Promise.all([walk(kai, 'desk'), walk(phone, 'phone')]);
  check('every stop lights a real thing and its card fits', fine(a), bad(a));
  check('and on a phone', fine(b), bad(b));
  check('Done closes it', !(await open(kai)) && !(await open(phone)));

  await kai.reload();
  await kai.fill('#name-input', 'Kai').catch(() => undefined);
  await kai.evaluate(() => document.getElementById('lobby-btn').click());
  await waitFor(() => kai.$eval('#status', (e) => e.textContent.includes('aboard')), 30000);
  await sleep(3500);
  check('it does not open again next time', !(await open(kai)));
  await kai.evaluate(() => {
    document.getElementById('more-menu').open = true;
    document.getElementById('tour-room-btn').click();
  });
  check('More opens it again', await open(kai));
  await kai.keyboard.press('ArrowRight');
  check('arrow keys move it', (await kai.textContent('.tour-count')).startsWith('2 of'));
  await kai.keyboard.press('Escape');
  check('Escape closes it', !(await open(kai)));

  // A guest is not stopped at the door: they get an offer they can ignore
  const mei = await person(b2, 'Mei', { tour: true });
  mei.on('pageerror', (e) => errors.push(e.message));
  await join(mei, 'Mei', kai.url());
  check('a guest is only offered it', !!(await waitFor(() => mei.evaluate(() => [...document.querySelectorAll('.toast button')].some((x) => x.textContent === 'Show me around')), 25000)) && !(await open(mei)));
  check('no page errors', !errors.length, errors.join(' | '));
} catch (e) {
  check('no crash', false, e.message.slice(0, 400));
} finally {
  await Promise.all([b1.close(), b2.close()]);
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
