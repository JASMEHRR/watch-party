// Scroll a shared tab from inside the meeting (Chrome Captured Surface Control): the person sharing a tab
// turns on "Scroll it from here", scrolls on the picture, and the real tab scrolls. Viewers are told only
// the sharer can do it.
//   node tests/tab-scroll.mjs [siteUrl]
import { chromium } from 'playwright-core';
import { person, join, sleep, waitFor, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const TALL = `<!doctype html><title>Tall page</title><body style="margin:0">${Array.from({ length: 80 }, (_, i) => `<p style="height:120px;margin:0;font:40px sans-serif;background:hsl(${i * 9} 70% 60%)">Row ${i}</p>`).join('')}</body>`;
// No camera here, so no fake media prompt switch: with it, Chrome shares the current tab instead of the one picked by title.
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--auto-select-tab-capture-source-by-title=Tall page'],
});
try {
  const host = await person(browser, 'host');
  await host.context().route('https://tall.test/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: TALL }));
  await join(host, 'Cap', siteUrl, { cam: false, mic: false });
  await waitFor(() => host.$eval('#status', (e) => e.textContent.includes('captain')));
  const friend = await person(browser, 'friend', { pro: false });
  await join(friend, 'Sam', host.url(), { cam: false, mic: false });
  await waitFor(() => host.$$eval('.tile', (t) => t.length === 2), 30000);

  // Open the page as a site, then share that tab
  await host.evaluate(() => {
    const s = document.getElementById('browse-sheet');
    if (!s.open) s.showModal();
  });
  await host.click('#browse-sheet [data-src="site"]');
  const popup = host.context().waitForEvent('page', { timeout: 10000 });
  await host.fill('#site-show-input', 'tall.test');
  await host.click('#site-show-form button[type=submit]');
  const tab = await popup;
  await tab.waitForLoadState();
  await host.bringToFront();
  // A person clicks Allow on Chrome's one-time prompt; the test grants the same permission directly.
  try {
    const pageCdp = await host.context().newCDPSession(host);
    const { targetInfo } = await pageCdp.send('Target.getTargetInfo');
    const cdp = await browser.newBrowserCDPSession();
    await cdp.send('Browser.grantPermissions', { origin: new URL(siteUrl).origin, permissions: ['capturedSurfaceControl'], browserContextId: targetInfo.browserContextId });
  } catch (e) {
    console.log('could not grant the permission:', e.message.split('\n')[0]);
  }
  await host.click('#share-offer-btn');
  const shared = await waitFor(() => host.evaluate(() => !!document.querySelector('.stage > .screens .screen-tile video')?.videoWidth), 15000);
  check('the tab is shared in the middle', !!shared);
  const hasButtons = await host.evaluate(() => ['scroll', 'zoom-in', 'zoom-out'].every((k) => !!document.querySelector(`.screen-label [data-steer="${k}"]`)));
  check('the sharer gets Scroll it from here and zoom buttons', hasButtons);

  // Turn it on and scroll on the picture
  await host.click('.screen-label [data-steer="scroll"]');
  const on = await waitFor(() => host.evaluate(() => document.querySelector('.screen-label [data-steer="scroll"]').classList.contains('on')), 8000);
  check('scrolling from here turns on', !!on, on ? '' : await host.$$eval('.toast', (t) => t.map((x) => x.textContent).join(' | ')));
  const box = await host.$eval('.stage > .screens .screen-tile video', (v) => {
    const r = v.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await host.mouse.move(box.x, box.y);
  for (let i = 0; i < 6; i++) {
    await host.mouse.wheel(0, 400);
    await sleep(150);
  }
  const scrolled = await waitFor(() => tab.evaluate(() => window.scrollY > 200), 8000);
  check('the real tab scrolls', !!scrolled, `scrollY ${await tab.evaluate(() => window.scrollY)}`);

  // Viewers are told only the sharer can steer it
  const note = await waitFor(() => friend.evaluate(() => document.querySelector('.screen-label .screen-note')?.textContent ?? ''), 15000);
  check('viewers are told only the sharer can scroll it', /Only Cap can scroll/.test(note || ''), note || '');
  check('viewers get no scroll buttons', await friend.evaluate(() => !document.querySelector('.screen-label [data-steer]')));
  await host.screenshot({ path: 'E:/imp/scratch/watch-party/tab-scroll-host.png' });
  await friend.screenshot({ path: 'E:/imp/scratch/watch-party/tab-scroll-friend.png' });
} catch (e) {
  console.log('test crashed:', e.message.split('\n')[0]);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
