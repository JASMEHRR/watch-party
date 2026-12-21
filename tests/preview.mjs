// Camera and mic check before joining: the preview shows the camera and a moving mic level, the switches above
// change it at once, and joining afterwards still gets the camera.
// node tests/preview.mjs [site]
import { launch, person, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch();
try {
  const a = await person(browser, 'A');
  await a.goto(siteUrl);
  check('the start page does not ask for the camera by itself', await a.$eval('#preview', (e) => e.hidden));
  await a.click('#preview-btn');
  const playing = await waitFor(() => a.$eval('#preview-video', (v) => v.videoWidth > 0 && v.videoWidth), 15000);
  check('pressing Check camera and mic shows the camera', !!playing, String(playing));
  let moved = 0;
  for (let i = 0; i < 20 && !moved; i++) {
    await sleep(150);
    moved = await a.$eval('#preview-level', (e) => Number(/scaleX\(([\d.]+)\)/.exec(e.style.transform)?.[1] ?? 0));
  }
  check('the mic level moves', moved > 0, String(moved));
  await a.fill('#name-input', 'A');
  await a.screenshot({ path: 'E:/imp/scratch/watch-party/shots/preview.png' });
  await a.uncheck('#cam-check');
  check('turning the camera switch off shows Camera off', await a.$eval('#preview', (e) => e.classList.contains('cam-off')));
  await a.check('#cam-check');
  await a.click('#lobby-btn');
  await a.waitForSelector('#app:not([hidden])');
  const camInCall = await waitFor(() => a.evaluate(() => [...document.querySelectorAll('#tiles video, .tile video')].some((v) => v.videoWidth > 0)), 15000);
  check('after the check, the call still gets the camera', !!camInCall);
  check('the preview let go of its camera', await a.$eval('#preview-video', (v) => v.srcObject === null));
} catch (err) {
  check('no crash', false, String(err?.message ?? err).slice(0, 300));
} finally {
  await browser.close();
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
