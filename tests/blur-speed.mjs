// How long are you blurred along with your room? The real cut-out model, on a drawn person (tools/promo footage).
// It was 9 s while only the graphics chip did the work; the processor now does the first pictures. Run it on its own.
//   node tests/blur-speed.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browser = await launch(['--mute-audio', '--use-file-for-fake-video-capture=E:/imp/scratch/watch-party/promo/cam0.mjpeg']);
try {
  const kai = await person(browser, 'kai', { viewport: { width: 1280, height: 720 } });
  await join(kai, 'Kai', siteUrl, { mic: false });
  await waitFor(() => kai.$eval('#tiles .tile video', (v) => v.videoWidth > 0).catch(() => false), 25000);
  await sleep(1500);
  /** How much detail there is where the face is: about 11 when sharp, about 5 when blurred. */
  const detail = () =>
    kai.evaluate(() => {
      const v = document.querySelector('#tiles .tile video');
      if (!v?.videoWidth) return 0;
      const g = new OffscreenCanvas(160, 90).getContext('2d');
      g.drawImage(v, 0, 0, 160, 90);
      const d = g.getImageData(55, 15, 50, 60).data;
      let sum = 0;
      for (let y = 0; y < 60; y++) for (let x = 0; x < 49; x++) sum += Math.abs(d[(y * 50 + x) * 4] - d[(y * 50 + x + 1) * 4]);
      return sum / 2940;
    });
  const plain = await detail();
  let label = false;
  const pick = async (id, most) => {
    const from = Date.now();
    await kai.evaluate((i) => document.querySelector(`.bd-btn[data-id="${i}"]`).click(), id);
    for (let good = 0; Date.now() - from < most; await sleep(100)) {
      label ||= await kai.$eval('#tiles', (e) => e.textContent.includes('Finding you'));
      good = (await detail()) > plain * 0.6 ? good + 1 : 0;
      if (good === 6) return Date.now() - from;
    }
    return Infinity;
  };
  const first = await pick('blur', 15000);
  check('the first blur shows your face within 6 s', first < 6000, `${first} ms`);
  check('it said it was finding you until then', label);
  check('and stops saying so', !(await kai.$eval('#tiles', (e) => e.textContent.includes('Finding you'))));
  await sleep(7000); // the graphics chip takes over about now
  check('your face is still sharp after the graphics chip takes over', (await detail()) > plain * 0.6);
  await pick('none', 1500);
  const again = await pick('blur', 8000);
  check('blurring again is quick', again < 3000, `${again} ms`);
  const picture = await pick('golden', 8000);
  check('so is a picture behind you', picture < 3000, `${picture} ms`);
} catch (err) {
  check('the test ran to the end', false, err.message);
}
await browser.close();
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
