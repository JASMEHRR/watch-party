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
  for (const [i, f] of [0, 0.17, 0.36, 0.54, 0.74, 0.86, 1].entries()) {
    await to(p, f);
    await p.waitForTimeout(250);
    await p.screenshot({ path: `${shots}/landing-${i}.png` });
  }
  check('and ends at night', (await light(p))[1] === 1);
  check('every picture loads', await p.$$eval('#landing img', (all) => all.every((i) => i.complete && i.naturalWidth > 0)));
  check('the front page never asks for the camera', (await p.evaluate(() => window.camAsks)) === 0);
  await to(p, 0);
  await p.click('#ld-start');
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
  for (const [i, f] of [0, 0.14, 0.3, 0.45, 0.6, 0.76, 1].entries()) {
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
