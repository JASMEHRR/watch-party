// Camera off must really close the camera (so its light goes off), and on must bring it back for everyone.
// Usage: node tests/camera.mjs <siteUrl>
import { launch, person, join, waitFor, makeChecker, tileVideoState } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const { check, state } = makeChecker();
const browser = await launch();
try {
  const host = await person(browser, 'host');
  await join(host, 'Host', siteUrl);
  await waitFor(() => host.$eval('#status', (e) => e.textContent.includes('captain')));
  const friend = await person(browser, 'friend');
  await join(friend, 'Friend', host.url());
  await waitFor(() => host.$$eval('.tile', (t) => t.length === 2), 30000);

  const cam = () => host.evaluate(() => window.opiCamera());
  check('camera is open after joining', (await cam()).live);
  const seen = await waitFor(async () => {
    const s = await tileVideoState(friend, 'Host');
    return s?.shown && s.w === 640 ? s : null;
  }, 20000);
  check('friend sees the camera', !!seen, JSON.stringify(await tileVideoState(friend, 'Host')));

  await host.click('#cam-btn');
  const off = await waitFor(async () => {
    const c = await cam();
    return !c.live && c.video.every((v) => v.startsWith('live:blank')) ? c : null;
  }, 10000);
  check('camera off closes the camera (light goes off)', !!off, JSON.stringify(await cam()));
  check('the old camera track is stopped', (await host.evaluate(() => window.opiCamera().stopped)) >= 1);
  check('friend sees the avatar instead', !!(await waitFor(async () => (await tileVideoState(friend, 'Host'))?.shown === false, 10000)));

  await host.click('#cam-btn');
  check('camera on opens it again', !!(await waitFor(async () => (await cam()).live, 10000)));
  const back = await waitFor(async () => {
    const s = await tileVideoState(friend, 'Host');
    return s?.shown && s.w === 640 && s.ready >= 2 ? s : null;
  }, 20000);
  check('friend sees the camera again', !!back, JSON.stringify(await tileVideoState(friend, 'Host')));
  const selfBack = await waitFor(async () => {
    const s = await tileVideoState(host, 'Host');
    return s?.shown && s.w === 640 ? s : null;
  }, 10000);
  check('own preview shows the camera again', !!selfBack);

  // Joining with the camera off never opens it.
  const late = await person(browser, 'late');
  await join(late, 'Late', host.url(), { cam: false });
  await waitFor(() => late.$$eval('.tile', (t) => t.length === 3), 30000);
  const lateCam = await late.evaluate(() => window.opiCamera());
  check('joining with camera off never opens it', !lateCam.live && lateCam.opened === 0, JSON.stringify(lateCam));
} catch (err) {
  console.log('crashed:', err);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
