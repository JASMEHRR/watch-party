// Show any site on the screen: the captain opens a site, shares that tab, and everyone sees it
// filling the big screen. Pro is room-wide, so a friend without a code can do it too.
//   node tests/site-screen.mjs [siteUrl]
import { launch, person, join, sleep, waitFor, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browser = await launch();
try {
  const host = await person(browser, 'host');
  await join(host, 'Cap', siteUrl, { cam: false, mic: false });
  await waitFor(() => host.$eval('#status', (e) => e.textContent.includes('captain')));
  const friend = await person(browser, 'friend', { pro: false });
  await join(friend, 'Friend', host.url(), { cam: false, mic: false });
  await waitFor(() => host.$$eval('.tile', (t) => t.length === 2), 30000);

  // The Any site tab opens the site in a new tab and offers to show it
  await host.evaluate(() => document.getElementById('browse-btn')?.click() ?? document.querySelector('.site-btn')?.click());
  await host.evaluate(() => {
    const s = document.getElementById('browse-sheet');
    if (!s.open) s.showModal();
  });
  await host.click('#browse-sheet [data-src="site"]');
  check('Any site tab shows an address box', await host.$eval('#site-show-form', (f) => !f.hidden));
  const popup = host.context().waitForEvent('page', { timeout: 10000 }).catch(() => null);
  await host.fill('#site-show-input', 'example.com');
  await host.click('#site-show-form button[type=submit]');
  const tab = await popup;
  check('the site opens in a new tab', !!tab && /example\.com/.test(tab.url()), tab?.url() ?? 'no tab');
  if (tab) await tab.close();
  check('the room offers to show it to everyone', await host.$eval('#share-offer', (e) => !e.hidden));

  // Sharing puts it on the big screen for the host and the friend
  await host.click('#share-offer-btn');
  const onHost = await waitFor(() => host.evaluate(() => !!document.querySelector('.stage > .screens .screen-tile video')), 15000);
  check('the shared tab fills the big screen', !!onHost);
  const onFriend = await waitFor(
    () => friend.evaluate(() => {
      const v = document.querySelector('.stage > .screens .screen-tile video');
      return v && v.readyState >= 2 && v.videoWidth > 0;
    }),
    20000,
  );
  check("the friend sees it on their big screen", !!onFriend);

  // Cameras only puts it back with the crew
  await friend.evaluate(() => document.querySelector('[data-layout-pick="meet"], [data-layout="meet"]')?.click());
  await host.click('.screen-label .danger');
  const gone = await waitFor(() => friend.evaluate(() => !document.querySelector('.screen-tile')), 15000);
  check('stopping the share clears it for everyone', !!gone);

  // Pro is room-wide: a friend without a code can show a site too
  await friend.evaluate(() => {
    const s = document.getElementById('browse-sheet');
    if (!s.open) s.showModal();
  });
  await friend.click('#browse-sheet [data-src="site"]');
  await friend.fill('#site-show-input', 'example.com');
  const ftab = friend.context().waitForEvent('page', { timeout: 10000 }).catch(() => null);
  await friend.click('#site-show-form button[type=submit]');
  await (await ftab)?.close();
  check('a friend in a Pro room can show a site too', await friend.$eval('#share-offer', (e) => !e.hidden));

  // Present an app: a clear choice under Any site that shares a window from this PC
  await host.evaluate(() => {
    const s = document.getElementById('browse-sheet');
    if (!s.open) s.showModal();
  });
  await host.click('#browse-sheet [data-src="site"]');
  const appBtn = await host.$('#browse-note button:text-is("Present an app on this PC")');
  check('Any site offers Present an app on this PC', !!appBtn);
  await appBtn?.click();
  const presented = await waitFor(() => friend.evaluate(() => {
    const v = document.querySelector('.stage > .screens .screen-tile video');
    return !!v && v.readyState >= 2 && v.videoWidth > 0;
  }), 15000);
  check('presenting shows it in the middle for the friend', !!presented);
  check('the sheet closes', await host.$eval('#browse-sheet', (s) => !s.open));
} catch (err) {
  console.error('test crashed:', err);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
