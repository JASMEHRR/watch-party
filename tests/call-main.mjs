// Camera on camera: with nothing playing and someone here, the main screen is the call. The other person is big, you
// are small on top; tap swaps, drag moves it to a corner. A film takes the screen and gives it back.
//   node tests/call-main.mjs [siteUrl] [videoPath]
import { launch, person, join, sleep, waitFor, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const videoPath = process.argv[3] || 'E:/imp/scratch/watch-party/test.mp4';
const { check, state } = makeChecker();
const browsers = await Promise.all([launch(), launch(), launch()]);
const names = (p) =>
  p.evaluate(() => {
    const of = (s) => [...document.querySelectorAll(`${s} .call-face`)].map((f) => f.querySelector('.call-name').textContent);
    return document.getElementById('call-stage').hidden ? 'off' : `${of('.call-big').join('+')} | ${of('.call-small').join('+')}`;
  });
const becomes = async (p, want, ms = 12000) => {
  const ok = await waitFor(async () => (await names(p)) === want, ms, 100).catch(() => false);
  return [!!ok, await names(p)];
};
const layout = (p) => p.$eval('#app', (a) => a.dataset.layout);

try {
  const [mei, kai] = await Promise.all([person(browsers[0], 'mei', { viewport: { width: 1366, height: 700 } }), person(browsers[1], 'kai', { viewport: { width: 390, height: 844 }, pro: false })]);
  await join(mei, 'Mei', siteUrl);
  check('alone, the card to add a movie is there', !!(await waitFor(() => mei.isVisible('#add-card'), 8000, 100).catch(() => false)) && (await names(mei)) === 'off');

  await join(kai, 'Kai', mei.url());
  check('Kai comes in: big on the main screen, and you small on top', ...(await becomes(mei, 'Kai | You')));
  check('the same on a phone', ...(await becomes(kai, 'Mei | You')));
  const moving = (p) => waitFor(() => p.$$eval('.call-face video', (v) => v.length === 2 && v.every((x) => x.videoWidth > 0 && !x.paused)), 15000).catch(() => false);
  check('both pictures move', !!(await moving(mei)) && !!(await moving(kai)));
  const fills = (p) => p.$eval('.call-big', (e) => { const r = e.getBoundingClientRect(); return r.left === 0 && r.top === 0 && r.width === innerWidth && r.height === innerHeight; });
  check('it fills the whole screen, laptop and phone', (await fills(mei)) && (await fills(kai)));
  check('the pictures are silent (the voices come from the tiles)', await mei.$$eval('.call-face video', (v) => v.every((x) => x.muted)));
  check('the movie card is out of the way', !(await mei.isVisible('#add-card')));

  // Swap and move
  await mei.click('.call-small .call-face');
  check('a tap on the small picture swaps', ...(await becomes(mei, 'You | Kai', 3000)));
  await mei.click('.call-small .call-face');
  check('and another swaps back', ...(await becomes(mei, 'Kai | You', 3000)));
  const at = () => mei.$eval('.call-small', (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, c: e.dataset.corner }; });
  const from = await at();
  await mei.mouse.move(from.x, from.y);
  await mei.mouse.down();
  await mei.mouse.move(700, 400, { steps: 5 });
  await mei.mouse.move(260, 520, { steps: 5 });
  await mei.mouse.up();
  await sleep(500);
  const to = await at();
  check('dragged, it settles in the nearest corner', to.c === 'bl' && to.x < 300 && to.y > 400, JSON.stringify(to));
  check('dragging does not swap', (await names(mei)) === 'Kai | You');
  await mei.screenshot({ path: 'E:/imp/scratch/watch-party/shots/call-corner.png' });

  // The card, over the cameras
  await mei.click('#call-add');
  const onTop = (p) => p.$eval('#add-close', (b) => { const r = b.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('#add-close') === b; });
  check('Add a movie opens the card over the cameras', (await mei.isVisible('#add-card')) && (await onTop(mei)));
  await mei.keyboard.press('Escape');
  check('Escape goes back to the cameras', !(await mei.isVisible('#add-card')));

  // Side by side has nothing to put beside the cameras yet
  await mei.selectOption('#layout-select', 'split');
  await sleep(300);
  check('Side by side waits for something to play', (await layout(mei)) === 'big' && (await mei.$eval('#layout-select', (s) => s.value)) === 'split' && (await names(mei)) === 'Kai | You');

  // Camera off
  await kai.click('#cam-btn');
  check('a camera that is off shows the first letter', !!(await waitFor(() => mei.$eval('.call-big .call-initial', (e) => !e.hidden && e.textContent === 'K'), 8000).catch(() => false)));
  await kai.click('#cam-btn');

  // A film
  await mei.setInputFiles('#file-input', videoPath);
  await waitFor(() => mei.evaluate(() => window.opiMedia().ready >= 2), 30000);
  check('a film takes the main screen', ...(await becomes(mei, 'off')));
  check('and the layout you picked is there', (await layout(mei)) === 'split', await layout(mei));
  check('for the phone too', ...(await becomes(kai, 'off')));
  check('nothing is left drawing behind the film', (await mei.$$('.call-face')).length === 0);
  await mei.selectOption('#layout-select', 'big');

  // Three people, once the film is taken off
  const ana = await person(browsers[2], 'ana', { pro: false });
  mei.once('dialog', (d) => d.accept());
  await mei.evaluate(() => document.getElementById('change-movie-btn').click());
  check('Change movie opens the card for whoever pressed it', !!(await waitFor(() => mei.isVisible('#add-card'), 8000, 100).catch(() => false)));
  check('the others are back on the cameras', ...(await becomes(kai, 'Mei | You')));
  await mei.click('#add-close');
  check('and so are you when you close it', ...(await becomes(mei, 'Kai | You')));
  await join(ana, 'Ana', mei.url());
  check('three people: the others side by side, you on top', !!(await waitFor(async () => /^(Kai\+Ana|Ana\+Kai) \| You$/.test(await names(mei)), 20000).catch(() => false)), await names(mei));
  await waitFor(() => mei.$$eval('.call-big video', (v) => v.every((x) => x.videoWidth > 0)), 10000).catch(() => undefined);
  await sleep(600);
  await mei.screenshot({ path: 'E:/imp/scratch/watch-party/shots/call-three.png' });
  await kai.screenshot({ path: 'E:/imp/scratch/watch-party/shots/call-three-phone.png' });
} catch (e) {
  check('no crash', false, e.message.split('\n').slice(0, 3).join(' '));
} finally {
  await Promise.all(browsers.map((b) => b.close()));
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
