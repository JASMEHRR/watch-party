// A vote on what to watch, and how loud each person is for you.
//   node tests/vote-voice.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, sleep, openPeople } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const SHOTS = 'E:/imp/scratch/watch-party/shots/';
const { check, state } = makeChecker();
const [b1, b2] = await Promise.all([launch(), launch()]);
const errors = [];
const card = (p) =>
  p.evaluate(() => {
    if (document.getElementById('vote-card').hidden) return null;
    return {
      q: document.getElementById('vote-q').textContent,
      n: [...document.querySelectorAll('.vote-option b')].map((b) => Number(b.textContent)),
      who: [...document.querySelectorAll('.vote-option small')].map((b) => b.textContent),
      end: !document.getElementById('vote-end').hidden,
      left: document.getElementById('vote-left').textContent,
    };
  });
const pick = (p, i) => p.evaluate((n) => document.querySelector(`[data-pick="${n}"]`).click(), i);
const chat = (p) => p.$$eval('#messages .system', (m) => m.map((x) => x.textContent).join(' | '));
const FILM = 'One Piece Film Red <b>x</b>';

try {
  const kai = await person(b1, 'Kai');
  const mei = await person(b2, 'Mei', { pro: false, viewport: { width: 390, height: 780 } });
  for (const p of [kai, mei]) p.on('pageerror', (e) => errors.push(e.message));
  await join(kai, 'Kai', siteUrl);
  await waitFor(() => kai.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  await join(mei, 'Mei', kai.url());
  await waitFor(() => mei.$$eval('.tile', (t) => t.length === 2), 30000);

  // A guest can start one
  await mei.evaluate(() => document.getElementById('vote-btn').click());
  await mei.fill('#vote-form [name=option] >> nth=0', 'Spirited Away');
  await mei.click('#vote-form [type=submit]');
  check('one choice is not a vote', await mei.evaluate(() => document.getElementById('vote-sheet').open && !document.getElementById('vote-problem').hidden));
  await mei.screenshot({ path: `${SHOTS}vote-form.png` });
  await mei.fill('#vote-form [name=option] >> nth=1', FILM);
  await mei.click('#vote-form [type=submit]');
  check('the vote shows for everyone', !!(await waitFor(async () => (await card(kai))?.q === 'What shall we watch?' && (await card(mei)), 8000)));
  check('text from others stays text', await kai.evaluate((f) => document.querySelectorAll('.vote-option span')[1].textContent === f, FILM));
  await pick(kai, 1);
  await pick(mei, 0);
  const both = async () => {
    const c = await card(kai);
    return c?.n.join() === '1,1' && c.who[0] === 'Mei' && c.who[1] === 'You' && c.left === '2 of 2 voted';
  };
  check('both see who picked what', !!(await waitFor(both, 8000)), JSON.stringify(await card(kai)));
  await pick(mei, 1);
  check('a choice can be changed', !!(await waitFor(async () => (await card(kai))?.n.join() === '0,2', 8000)));
  await sleep(300);
  await Promise.all([kai.screenshot({ path: `${SHOTS}vote-desk.png` }), mei.screenshot({ path: `${SHOTS}vote-phone.png` })]);
  await kai.evaluate(() => document.getElementById('vote-hide').click());
  check('hiding it is only for you', !(await card(kai)) && !!(await card(mei)));
  await kai.evaluate(() => document.getElementById('vote-btn').click());
  check('More, Vote brings it back', !!(await card(kai)) && !(await kai.evaluate(() => document.getElementById('vote-sheet').open)));
  check('the captain may end it too', (await card(kai)).end);
  await kai.evaluate(() => document.getElementById('vote-end').click());
  check('ending it tells everyone what won', !!(await waitFor(async () => !(await card(mei)) && (await chat(mei)).includes(`${FILM} won with 2 of 2`), 8000)), await chat(mei));

  // How loud each person is
  await openPeople(kai);
  const range = '#people-list .voice-line input';
  check('a friend has a volume and you do not', (await kai.$$(range)).length === 1);
  await kai.$eval(range, (r) => {
    r.value = '30';
    r.dispatchEvent(new Event('input'));
    r.dispatchEvent(new Event('change'));
  });
  const level = (p, who) =>
    p.evaluate((n) => [...document.querySelectorAll('.tile')].find((t) => t.querySelector('.label')?.textContent.includes(n))?.querySelector('video').volume ?? -1, who);
  check('moving it changes only what you hear', Math.abs((await level(kai, 'Mei')) - 0.3) < 0.01 && (await level(mei, 'Kai')) === 1);
  await kai.screenshot({ path: `${SHOTS}voice.png` });
  // With the keyboard, while the list is drawn anew because the friend raises a hand
  await kai.focus(range);
  await kai.keyboard.press('ArrowRight');
  await mei.evaluate(() => document.getElementById('hand-btn').click());
  await waitFor(() => kai.$eval('#people-list', (l) => l.textContent.includes('Hand up')), 8000);
  await kai.keyboard.press('ArrowLeft');
  check('arrow keys keep working on it when the list changes', await kai.evaluate((s) => document.activeElement === document.querySelector(s) && document.querySelector(s).value === '30', range));
  await mei.reload();
  await waitFor(async () => (await level(kai, 'Mei')) === -1, 15000);
  if (await mei.isVisible('#name-input').catch(() => false)) {
    await mei.fill('#name-input', 'Mei');
    await mei.click('#lobby-btn');
  }
  check('it stays when they come back', !!(await waitFor(async () => Math.abs((await level(kai, 'Mei')) - 0.3) < 0.01, 25000)), String(await level(kai, 'Mei')));
  check('no page errors', !errors.length, errors.join(' | '));
} catch (e) {
  check('no crash', false, e.message.slice(0, 400));
} finally {
  await Promise.all([b1.close(), b2.close()]);
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
