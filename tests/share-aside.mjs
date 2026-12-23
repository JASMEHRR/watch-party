// A shared screen is yours to place: out of the middle and back, muted only for you, out of the pop-out, and beside a
// column of cameras stacked one on top of the other in Side by side.
//   node tests/share-aside.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const [b1, b2] = await Promise.all([launch(), launch()]);
const errors = [];
const middle = (p) => p.evaluate(() => !!document.querySelector('.stage.share-on-stage > .screens .screen-tile'));
const layout = (p, x) => p.evaluate((v) => {
  const s = document.getElementById('layout-select');
  s.value = v;
  s.dispatchEvent(new Event('change'));
}, x);
const press = (p, sel) => p.evaluate((s) => document.querySelector(s).click(), sel);
const boxes = (p) => p.evaluate(() => {
  const r = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  return { stage: r(document.querySelector('.stage')), cams: [...document.querySelectorAll('.tiles .tile')].map(r), screen: [...document.querySelectorAll('.side .screen-tile')].map(r), h: innerHeight };
});
const stacked = (c) => c.length > 1 && c.every((x, i) => !i || (Math.abs(x.l - c[i - 1].l) < 2 && x.t >= c[i - 1].b - 1));

try {
  const kai = await person(b1, 'Kai');
  const mei = await person(b2, 'Mei', { viewport: { width: 1366, height: 700 } });
  for (const p of [kai, mei]) p.on('pageerror', (e) => errors.push(e.message));
  await join(kai, 'Kai', siteUrl);
  await waitFor(() => kai.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  await join(mei, 'Mei', kai.url());
  await waitFor(() => mei.$$eval('.tile', (t) => t.length === 2), 30000);
  await layout(mei, 'split');
  await press(kai, '#share-btn');
  check('a share goes in the middle and Side by side stays', !!(await waitFor(() => middle(mei), 15000)) && (await mei.$eval('#app', (a) => a.dataset.layout)) === 'split');
  await sleep(600);
  let b = await boxes(mei);
  check('the cameras stand beside it, one on top of the other', stacked(b.cams) && b.cams[0].l >= b.stage.r - 1 && b.cams.at(-1).b <= b.h, JSON.stringify(b.cams.map((c) => [c.l, c.t, c.w, c.h].map(Math.round))));

  await press(mei, '.share-move');
  check('Move aside takes it out of the middle', !(await middle(mei)));
  await sleep(500);
  b = await boxes(mei);
  check('it joins the column above the cameras', b.screen.length === 1 && b.screen[0].b <= b.cams[0].t + 1 && stacked(b.cams) && b.cams.at(-1).b <= b.h);
  check('only on your own screen', await middle(kai));
  await layout(mei, 'big');
  check('on the Big screen a small bar stands in for it', await mei.evaluate(() => !document.getElementById('share-aside').hidden && document.getElementById('share-aside-name').textContent === "Kai's screen"));
  await press(mei, '#share-aside-show');
  check('and puts it back in the middle', await middle(mei));

  // Hide: gone from your screen in every layout, still there for everyone else, and one press brings it back
  const gone = (p) => p.evaluate(() => {
    const on = (e) => !!e && e.getClientRects().length > 0;
    return ![...document.querySelectorAll('.screen-tile, .mini.screen')].some(on) && on(document.getElementById('share-aside')) && document.getElementById('share-aside-name').textContent;
  });
  for (const l of ['big', 'split', 'meet', 'classic']) {
    await layout(mei, l);
    await sleep(250);
    await mei.locator('.screen-tile .share-hide').hover();
    await mei.locator('.screen-tile .share-hide').click({ timeout: 4000 });
    await sleep(250);
    const said = await gone(mei);
    await mei.screenshot({ path: `E:/imp/scratch/watch-party/shots/share-hidden-${l}.png` });
    check(`Hide takes it off the screen (${l})`, said === "Kai's screen is hidden", String(said));
    const playing = await mei.evaluate(() => { const v = document.querySelector('.screen-tile video'); return !!v && !v.paused && !v.muted; });
    check('its sound goes on, with a Mute beside it', playing && (await mei.isVisible('#share-aside-mute')));
    await mei.hover('#share-aside-show');
    await mei.click('#share-aside-show', { timeout: 4000 });
    await sleep(250);
    check('Show brings it back', (await gone(mei)) === false && (await mei.isVisible('.screen-tile')));
  }
  check('the one who shares still sees it', await middle(kai));
  await layout(mei, 'big');
  if (!(await middle(mei))) await press(mei, '#share-aside-show');
  await press(kai, '.screen-tile .share-hide');
  await sleep(300);
  check('you can hide your own copy while you share', (await gone(kai)) === 'Your shared screen is hidden' && (await middle(mei)));
  await press(kai, '#share-aside-show');

  const quiet = (p) => p.evaluate(() => document.querySelector('.screen-tile video').muted);
  const hasSound = await mei.evaluate(() => document.querySelector('.screen-tile video').srcObject.getAudioTracks().length > 0);
  if (hasSound) {
    check('its sound is on at first', !(await quiet(mei)));
    await press(mei, '.share-mute');
    check('Mute turns its sound off for you', (await quiet(mei)) && (await mei.textContent('.share-mute')) === 'Unmute');
    await mei.evaluate(() => document.querySelector('.hush').click());
    await sleep(200);
    await mei.evaluate(() => document.querySelector('.hush').click());
    await sleep(200);
    check('muting and unmuting the person does not bring the share back on', await quiet(mei));
    await press(mei, '.share-move');
    await sleep(300);
    check('and it stays off when moved aside', await quiet(mei));
    await press(mei, '#share-aside-mute');
    check('the small bar turns it on again', !(await quiet(mei)));
    await press(mei, '#share-aside-show');
  } else check('the shared screen has sound to mute', false, 'no audio track in this browser');

  // The pop-out: the call with the shared screen, then without it
  await layout(mei, 'meet');
  check('Cameras only moves the share aside', !(await middle(mei)));
  await mei.click('#popout-btn');
  const inPip = () => mei.evaluate(() => {
    const d = window.documentPictureInPicture?.window?.document;
    return d ? { screen: !!d.querySelector('.pip-person.screen'), people: d.querySelectorAll('.pip-person:not(.screen)').length, btn: !d.querySelector('[data-act="share"]')?.hidden } : null;
  });
  check('the pop-out shows the shared screen', !!(await waitFor(async () => (await inPip())?.screen, 10000)), JSON.stringify(await inPip()));
  await mei.evaluate(() => window.documentPictureInPicture.window.document.querySelector('[data-act="share"]').click());
  await sleep(300);
  let p = await inPip();
  check('its button takes the screen out and keeps the people', !p.screen && p.people === 2 && p.btn, JSON.stringify(p));
  await mei.evaluate(() => window.documentPictureInPicture.window.document.querySelector('[data-act="share"]').click());
  await sleep(300);
  p = await inPip();
  check('and brings it back', p.screen, JSON.stringify(p));
  await press(mei, '.screen-tile .share-hide');
  await sleep(300);
  check('hidden on the page is hidden in the pop-out too', !(await inPip()).screen);
  await mei.evaluate(() => window.documentPictureInPicture.window.document.querySelector('[data-act="share"]').click());
  await sleep(300);
  check('and the pop-out button brings it back', (await inPip()).screen);
  await mei.evaluate(() => window.documentPictureInPicture.window.close());
  await press(kai, '#share-btn');
  check('when sharing stops nothing is left behind', !!(await waitFor(() => mei.evaluate(() => !document.querySelector('.screen-tile') && document.getElementById('share-aside').hidden), 10000)));
  check('no page errors', !errors.length, errors.join(' | '));
} catch (e) {
  check('no crash', false, e.message.slice(0, 400));
} finally {
  await Promise.all([b1.close(), b2.close()]);
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
