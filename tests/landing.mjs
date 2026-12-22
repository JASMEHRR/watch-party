// The front page: first visits get it, room links and returning people do not, its buttons lead into the start page,
// the evening follows the scroll, and it fits a phone.
// Usage: node tests/landing.mjs [siteUrl]
import { launch, person, waitFor, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browser = await launch();
const shots = 'E:/imp/scratch/watch-party/shots';
const on = (p) => p.isVisible('#landing');
const light = (p) => p.$eval('#landing', (e) => ['--dusk', '--night'].map((k) => Number(e.style.getPropertyValue(k))));
const to = async (p, f) => {
  await p.$eval('#landing', (e, k) => (e.scrollTop = (e.scrollHeight - e.clientHeight) * k), f);
  await p.waitForTimeout(350);
};
const errors = [];

async function desk() {
  const p = await person(browser, 'new', { viewport: { width: 1440, height: 900 }, pro: false, landing: true });
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(() => {
    window.camAsks = 0;
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (c) => (window.camAsks++, real(c));
  });
  await p.goto(siteUrl);
  check('a first visit gets the front page', (await on(p)) && !(await p.isVisible('#lobby')));
  await p.waitForTimeout(500);
  check('it opens in daylight', (await light(p)).every((v) => v === 0));
  for (const [i, f] of [0, 0.12, 0.24, 0.36, 0.48, 0.6, 0.72, 0.84, 1].entries()) {
    await to(p, f);
    await p.waitForTimeout(250);
    await p.screenshot({ path: `${shots}/landing-${i}.png` });
  }
  check('and ends at night', (await light(p))[1] === 1);
  check('every picture loads', await p.$$eval('#landing img', (all) => all.every((i) => i.complete && i.naturalWidth > 0)));
  check('the front page never asks for the camera', (await p.evaluate(() => window.camAsks)) === 0);
  // The walkthrough
  await to(p, 0);
  await p.click('[data-to="ld-tour"]');
  const film = await waitFor(() => p.$eval('#ld-video', (v) => (v.currentTime > 0.5 ? { secs: v.duration, w: v.videoWidth } : null)), 15000);
  check('Watch the tour plays the walkthrough', !!film);
  check('it runs 60 to 90 seconds in full HD', film?.secs >= 60 && film?.secs <= 90 && film?.w === 1920, JSON.stringify(film));
  // The views
  await p.locator('#ld-window').scrollIntoViewIfNeeded();
  const look = () => p.$eval('#ld-window canvas', (c) => c.toDataURL('image/jpeg', 0.3));
  await p.locator('#ld-view-names button', { hasText: 'Treasure map' }).click();
  await p.waitForTimeout(900);
  const map = await look();
  check('a view can be tried', (await p.getAttribute('#ld-view-names button:nth-child(6)', 'aria-pressed')) === 'true');
  await p.waitForTimeout(700);
  check('and it moves', (await look()) !== map);
  await to(p, 0);
  await p.click('#ld-start');
  check('leaving stops the walkthrough', await p.$eval('#ld-video', (v) => v.paused));
  check('Start a room is one click to the start page', !(await on(p)) && (await p.isVisible('#name-input')) && (await p.evaluate(() => document.activeElement?.id)) === 'name-input');
  await p.reload();
  await p.waitForTimeout(400);
  check('coming back skips it', !(await on(p)) && (await p.isVisible('#lobby')));
  await p.click('#tour-btn');
  check('the start page can bring it back', await on(p));
  await p.locator('[data-go="pro"]').click();
  check('See Pro opens the Pro page', !(await on(p)) && !!(await waitFor(() => p.isVisible('#pro-sheet'), 5000)));
  const q = await person(browser, 'invited', { pro: false, landing: true });
  await q.goto(`${siteUrl}#room=movie-night-abc`);
  await q.waitForTimeout(500);
  check('an invite link goes straight to the room', !(await on(q)) && (await q.isVisible('#lobby')));
}
async function phone() {
  const p = await person(browser, 'phone', { viewport: { width: 390, height: 844 }, pro: false, landing: true });
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(siteUrl);
  await p.waitForTimeout(400);
  check('on a phone nothing slides sideways', await p.$eval('#landing', (e) => e.scrollWidth <= e.clientWidth));
  const b = await p.locator('#ld-start').boundingBox();
  check('and the start button is on the first screen', b.y + b.height < 844, JSON.stringify(b));
  for (const [i, f] of [0, 0.1, 0.2, 0.32, 0.44, 0.56, 0.68, 0.82, 1].entries()) {
    await to(p, f);
    await p.waitForTimeout(250);
    await p.screenshot({ path: `${shots}/landing-m${i}.png` });
  }
}
try {
  await Promise.all([desk(), phone()]);
  check('no page errors', !errors.length, errors.join(' | '));
} catch (e) {
  check('no crash', false, e.message);
} finally {
  await browser.close();
}
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
