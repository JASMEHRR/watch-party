// Joining the way people do: open the link, look at who is inside, take a moment to type a name, then join. Whatever
// the room already has going (a film, a raised hand, a name, the TV home, the visualizer) must be there at once.
//   node tests/look-in.mjs [siteUrl] [film.mp4]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/', film = 'E:/imp/scratch/watch-party/test.mp4'] = process.argv.slice(2);
const { check, state } = makeChecker();
const [b1, b2] = await Promise.all([launch(), launch()]);
const errors = [];
const press = (p, id) => p.evaluate((i) => document.getElementById(i).click(), id);
/** Opens the link, waits until the page says who is inside, and only then types a name and joins. */
async function slowly(name, url) {
  const p = await person(b2, name, { pro: false });
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await p.goto(url);
  const seen = await waitFor(() => p.$eval('#peek-line', (e) => /\d+ inside/.test(e.textContent) && e.textContent), 25000);
  await sleep(1500);
  await p.fill('#name-input', name);
  await p.click('#lobby-btn');
  return [p, seen];
}

try {
  const kai = await person(b1, 'Kai');
  kai.on('pageerror', (e) => errors.push(`Kai: ${e.message}`));
  await join(kai, 'Kai', siteUrl);
  await waitFor(() => kai.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  await kai.setInputFiles('#file-input', film);
  await waitFor(() => kai.$eval('#player', (v) => v.readyState >= 2), 20000);
  await kai.evaluate(() => document.getElementById('player').play());
  await press(kai, 'hand-btn');
  const url = kai.url();

  const [mei, seen] = await slowly('Mei', url);
  check('the invite page says what they are watching', !!seen && seen.includes('watching'), String(seen));
  check('the film arrives', !!(await waitFor(() => mei.$eval('#player', (v) => v.readyState >= 2), 15000)), await mei.$eval('#movie-sub', (e) => e.textContent));
  const close = async () => Math.abs((await mei.$eval('#player', (v) => v.currentTime)) - (await kai.$eval('#player', (v) => v.currentTime))) < 1.5;
  check('and plays along at the same moment', !!(await waitFor(async () => !(await mei.$eval('#player', (v) => v.paused)) && (await close()), 15000)));
  const said = await mei.$$eval('#messages .system', (m) => m.map((x) => x.textContent).join(' | '));
  check('they are told whose hand is up', said.includes('Kai raised their hand'), said);
  check('and who is here', said.includes('Kai joined'), said);
  await mei.context().close();
  await kai.evaluate(() => document.getElementById('player').pause());

  // The TV home on the big screen
  await press(kai, 'home-btn');
  await waitFor(() => kai.isVisible('#tv-home'), 8000);
  const [noor] = await slowly('Noor', url);
  check('someone who comes later sees the TV home too', !!(await waitFor(() => noor.isVisible('#tv-home'), 12000)));
  await noor.context().close();
  await press(kai, 'stage-game-close');
  await waitFor(async () => !(await kai.isVisible('#tv-home')), 5000);

  // The visualizer
  await press(kai, 'viz-btn');
  const [ravi] = await slowly('Ravi', url);
  check('and the visualizer', !!(await waitFor(() => ravi.$eval('#viz', (e) => !e.hidden), 12000)));
  check('no page errors', !errors.length, errors.join(' | '));
} catch (e) {
  check('no crash', false, e.message.slice(0, 400));
} finally {
  await Promise.all([b1.close(), b2.close()]);
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
