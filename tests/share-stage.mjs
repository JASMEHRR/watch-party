// A shared screen takes the middle: everyone moves to Big screen with the screen on the stage,
// and goes back to their own layout when sharing stops. A playing movie keeps the middle.
//   node tests/share-stage.mjs [siteUrl] [videoPath]
import { launch, person, join, sleep, waitFor, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const videoPath = process.argv[3] || 'E:/imp/scratch/watch-party/test.mp4';
const { check, state } = makeChecker();
const browser = await launch();
const onStage = (page) => page.evaluate(() => {
  const v = document.querySelector('.stage > .screens .screen-tile video');
  return !!v && v.readyState >= 2 && v.getBoundingClientRect().width > 500;
});
try {
  const host = await person(browser, 'host');
  await join(host, 'Cap', siteUrl, { cam: false, mic: false });
  await waitFor(() => host.$eval('#status', (e) => e.textContent.includes('captain')));
  const friend = await person(browser, 'friend', { pro: false });
  await join(friend, 'Sam', host.url(), { cam: true, mic: false });
  await waitFor(() => host.$$eval('.tile', (t) => t.length === 2), 30000);
  await friend.selectOption('#layout-select', 'meet');
  check('the friend starts on Cameras only', (await friend.$eval('#app', (a) => a.dataset.layout)) === 'meet');

  // Share: the friend moves to Big screen and sees the screen in the middle
  await host.click('#share-btn');
  check('the sharer sees their screen in the middle', !!(await waitFor(() => onStage(host), 15000)));
  const moved = await waitFor(() => friend.evaluate(() => document.getElementById('app').dataset.layout === 'big'), 15000);
  check('the friend moves to Big screen', !!moved);
  check('the friend sees the screen in the middle', !!(await waitFor(() => onStage(friend), 15000)));
  const told = await friend.$$eval('.toast', (t) => t.some((x) => x.textContent.includes('sharing their screen')));
  check('the friend is told why', told);
  const cams = await waitFor(() => friend.evaluate(() => {
    const box = document.getElementById('cam-float');
    const minis = [...box.querySelectorAll('.mini')].filter((m) => !m.classList.contains('screen') && m.getBoundingClientRect().width > 0);
    return !box.hidden && minis.length === 2 && !box.querySelector('.mini.screen');
  }), 8000);
  check('cameras sit beside it in the camera box (no second copy of the screen)', !!cams);
  await sleep(1200);
  console.log('BOX', JSON.stringify(await friend.evaluate(() => { const b = document.getElementById('cam-float'); const r = b.getBoundingClientRect(); const cs = getComputedStyle(b); return { hidden: b.hidden, r: [r.x, r.y, r.width, r.height].map(Math.round), op: cs.opacity, vis: cs.visibility, disp: cs.display, z: cs.zIndex, cls: b.className }; })));
  await friend.screenshot({ path: 'E:/imp/scratch/watch-party/share-stage-friend.png' });

  // Stop: the friend goes back to Cameras only
  await host.click('#share-btn');
  const back = await waitFor(() => friend.evaluate(() => document.getElementById('app').dataset.layout === 'meet'), 15000);
  check('when sharing stops the friend is back on Cameras only', !!back);

  // Picking a layout during a share keeps it
  await host.click('#share-btn');
  await waitFor(() => friend.evaluate(() => document.getElementById('app').dataset.layout === 'big'), 15000);
  await friend.selectOption('#layout-select', 'meet');
  await sleep(1500);
  check('a layout picked during the share stays', (await friend.$eval('#app', (a) => a.dataset.layout)) === 'meet');
  await host.click('#share-btn');
  await sleep(1000);

  // A playing movie keeps the middle; the share comes back when it pauses
  await friend.selectOption('#layout-select', 'big');
  await host.setInputFiles('#file-input', videoPath);
  await waitFor(() => host.evaluate(() => window.opiMedia().ready >= 2), 30000);
  await host.click('#share-btn');
  await waitFor(() => onStage(friend), 15000);
  await host.evaluate(() => document.getElementById('mc-play').click());
  const yielded = await waitFor(() => friend.evaluate(() => !document.querySelector('.stage > .screens') && !!window.opiMedia().room?.playing), 20000);
  check('a playing movie keeps the middle', !!yielded);
  await host.evaluate(() => document.getElementById('mc-play').click());
  check('pausing gives the middle back to the share', !!(await waitFor(() => onStage(friend), 15000)));
  check('the movie bar steps aside while the share is in the middle', await friend.$eval('#movie-controls', (e) => getComputedStyle(e).display === 'none'));
  await host.click('#share-btn');
} catch (e) {
  console.log('test crashed:', e.message.split('\n')[0]);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
