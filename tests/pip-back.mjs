// Pop-out: while the movie is in the floating window, the page shows one Bring back to screen button instead of
// the movie twice, and the button brings it back. Needs a browser with Document Picture-in-Picture (headed Chrome).
// node tests/pip-back.mjs [site] [video]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/', video = 'E:/imp/scratch/watch-party/test.mp4'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch([], false);
try {
  const a = await person(browser, 'A');
  await join(a, 'A', siteUrl, { cam: false, mic: false });
  await a.setInputFiles('#file-input', video);
  await waitFor(() => a.evaluate(() => !!document.getElementById('player').dataset.movie), 20000);
  const hasDocPip = await a.evaluate(() => 'documentPictureInPicture' in window);
  check('this browser has Document Picture-in-Picture', hasDocPip);
  await a.click('#popout-btn');
  const box = await waitFor(() => a.$('#pip-bring-back'), 8000);
  check('popped out, the page shows a Bring back to screen button', !!box);
  check('the movie is not left on the page as well', await a.evaluate(() => !document.querySelector('.app #stage')));
  await a.screenshot({ path: 'E:/imp/scratch/watch-party/shots/pip-back.png' });
  await a.click('#pip-bring-back');
  await sleep(800);
  check('Bring back puts the movie back on the page', await a.evaluate(() => !!document.querySelector('#stage') && !document.getElementById('pip-bring-back')));
} catch (err) {
  check('no crash', false, String(err?.message ?? err).slice(0, 300));
} finally {
  await browser.close();
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
