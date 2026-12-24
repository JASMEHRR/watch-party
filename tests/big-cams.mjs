// On Big screen the cameras are always there (nothing on, the visualizer, a song), closing them only lasts until something
// else comes on, and Pop out works with no movie: alone, with the visualizer, and on a browser that can only float one video.
// Usage: node tests/big-cams.mjs <siteUrl>
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browsers = await Promise.all([launch(), launch()]);
const box = (p) => p.$eval('#cam-float', (e) => e.checkVisibility() && [...e.querySelectorAll('.mini')].some((m) => m.checkVisibility()));
const pop = (p) => p.evaluate(() => {
  const w = window.documentPictureInPicture?.window;
  if (!w) return null;
  const live = (v) => v.readyState >= 2 && v.checkVisibility();
  return { people: [...w.document.querySelectorAll('.pip-person video')].filter(live).length, viz: !!w.document.querySelector('#viz:not([hidden]) iframe'), cams: [...w.document.querySelectorAll('#cam-float .mini video')].filter(live).length };
});
const run1 = async () => {
  const p = await person(browsers[0], 'solo', { viewport: { width: 1280, height: 760 } });
  p.on('pageerror', (e) => check('no page error', false, e.message));
  await p.route('https://api.audius.co/**', (r) => r.fulfill({ json: { data: [] }, headers: { 'access-control-allow-origin': '*' } }));
  await join(p, 'Solo', siteUrl, { cam: true, mic: false });
  await waitFor(() => p.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  check('alone with nothing on, your camera is on the big screen', !!(await waitFor(() => box(p), 8000)));

  // Pop out alone, then with the visualizer coming on and going off while it is out
  await p.click('#popout-btn');
  check('pop out works alone with no movie, with your camera', !!(await waitFor(async () => (await pop(p))?.people === 1, 12000)), JSON.stringify(await pop(p)));
  await p.evaluate(() => document.getElementById('viz-btn').click());
  check('it turns into the visualizer when that comes on, camera included', !!(await waitFor(async () => { const s = await pop(p); return s?.viz && s.cams === 1; }, 12000)), JSON.stringify(await pop(p)));
  check('Earthrise runs in there', !!(await waitFor(() => p.evaluate(() => { const f = window.documentPictureInPicture.window.document.getElementById('viz-frame'); return !!f?.contentWindow?.EarthriseRoom && f.contentDocument.getElementById('lyrics').textContent.length > 3; }), 15000)));
  await p.evaluate(() => window.documentPictureInPicture.window.document.getElementById('viz-close').click());
  check('and back into the cameras when it goes off', !!(await waitFor(async () => { const s = await pop(p); return s?.people === 1 && !s.viz; }, 12000)), JSON.stringify(await pop(p)));
  check('the big screen is back on the page', await p.evaluate(() => !!document.querySelector('#app #stage, #app .stage')));
  await p.click('#popout-btn');
  check('pop out closes', !!(await waitFor(async () => !(await pop(p)), 5000)));
  await p.evaluate(() => document.getElementById('viz-btn').click());
  await sleep(1200);
  check('the camera is on the big screen with the visualizer', await box(p));
  await p.click('#popout-btn');
  check('pop out with the visualizer already on', !!(await waitFor(async () => { const s = await pop(p); return s?.viz && s.cams === 1; }, 12000)), JSON.stringify(await pop(p)));
  await p.click('#popout-btn');
  await waitFor(async () => !(await pop(p)), 5000);
  check('and it comes back to the page', !!(await waitFor(async () => (await p.$eval('#viz', (e) => !e.hidden && !!e.closest('#app'))) && (await box(p)), 5000)));

  // Closing the box
  await p.evaluate(() => document.getElementById('cam-float-close').click());
  check('the cameras can be closed', !(await box(p)));
  await sleep(1500);
  check('and stay closed while the same thing is on', !(await box(p)));
  await p.evaluate(() => document.getElementById('viz-btn').click());
  check('they are back when something else comes on', !!(await waitFor(() => box(p), 5000)));
  await p.evaluate(() => { document.getElementById('cam-float-close').click(); localStorage.setItem('wp-cams-float', 'off'); });
  await p.reload();
  await join(p, 'Solo', p.url(), { cam: true, mic: false }).catch(() => undefined);
  check('and back on the next visit', !!(await waitFor(() => box(p), 20000)));
};
const run2 = async () => {
  // Firefox, Safari and phones have no small windows of their own, only a floating video
  const p = await person(browsers[1], 'one', { viewport: { width: 1280, height: 760 }, init: 'delete window.documentPictureInPicture; Object.defineProperty(window, "documentPictureInPicture", { value: undefined });' });
  p.on('pageerror', (e) => check('no page error', false, e.message));
  await join(p, 'One', siteUrl, { cam: true, mic: false });
  await waitFor(() => p.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  await waitFor(() => box(p), 8000);
  await sleep(1500);
  await p.click('#popout-btn');
  const out = await waitFor(() => p.evaluate(() => !!document.pictureInPictureElement?.srcObject), 6000);
  check('a browser with only floating video pops out the camera', !!out, await p.$$eval('.toast', (t) => t.map((x) => x.textContent).join(' | ')));
  await p.click('#popout-btn');
  check('and closes it again', !!(await waitFor(() => p.evaluate(() => !document.pictureInPictureElement), 5000)));
};
await Promise.all([run1, run2].map((f) => f().catch((e) => check('no crash', false, String(e?.message ?? e).slice(0, 300)))));
await Promise.all(browsers.map((b) => b.close()));
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
