// Pop-out: the call pops out when no movie is on, and a playing YouTube video carries on in the
// pop-out window and back again without starting over.
// Chrome's own trigger (switching tabs) can't be automated: Playwright can't hide a tab.
// Usage: node tests/popout.mjs <siteUrl> [headed]
import { launch, person, join, waitFor, makeChecker, sleep, openAdd } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/', headed] = process.argv.slice(2);
const YT_LINK = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';
const { check, state } = makeChecker();
const [browser, browser2] = await Promise.all([1, 2].map(() => launch([], headed !== 'headed'))); // one each: sharing makes the film stand still
const toasts = (p) => p.$$eval('.toast', (t) => t.map((x) => x.textContent).join(' | '));
try {
  const host = await person(browser, 'host');
  const errors = [];
  host.on('pageerror', (e) => errors.push(e.message));
  await join(host, 'Host', siteUrl);
  await waitFor(() => host.$eval('#status', (e) => e.textContent.includes('captain')));
  const friend = await person(browser2, 'friend');
  await join(friend, 'Friend', host.url());
  await waitFor(() => host.$$eval('.tile', (t) => t.length === 2), 30000);

  // The call with no movie
  await host.click('#popout-btn');
  const callPip = await waitFor(
    () =>
      host.evaluate(() => {
        const w = window.documentPictureInPicture?.window;
        if (!w) return null;
        const people = [...w.document.querySelectorAll('.pip-person')];
        const live = people.filter((p) => {
          const v = p.querySelector('video');
          return v && !v.hidden && v.readyState >= 2;
        });
        return live.length === 2 ? live.length : null;
      }),
    15000,
  );
  check("call pops out with everyone's camera", !!callPip, callPip ? '' : await toasts(host));
  const fit = await host.evaluate(() => {
    const d = window.documentPictureInPicture.window.document;
    return { sh: d.documentElement.scrollHeight, h: d.documentElement.clientHeight, margin: getComputedStyle(d.body).margin };
  });
  check('the pop-out fits its window (no scrollbar, no margin)', fit.sh <= fit.h && fit.margin === '0px', JSON.stringify(fit));
  // Its buttons: mic, camera and back (no play button without a movie)
  const bar = await host.evaluate(() => [...(window.documentPictureInPicture?.window?.document.querySelectorAll('.pip-btn') ?? [])].filter((b) => !b.hidden).map((b) => b.dataset.act));
  check('the pop-out has mic, camera, back and leave buttons', JSON.stringify(bar) === '["mic","cam","back","leave"]', JSON.stringify(bar));
  const micBefore = await host.$eval('#mic-btn', (b) => b.getAttribute('aria-pressed') ?? b.className);
  await host.evaluate(() => window.documentPictureInPicture.window.document.querySelector('[data-act="mic"]').click());
  await sleep(500);
  check('the pop-out mic button works', (await host.$eval('#mic-btn', (b) => b.getAttribute('aria-pressed') ?? b.className)) !== micBefore);
  await host.evaluate(() => window.documentPictureInPicture.window.document.querySelector('[data-act="mic"]').click());
  await host.evaluate(() => window.documentPictureInPicture.window.document.querySelector('[data-act="back"]').click());
  check('Back closes the pop-out', !!(await waitFor(() => host.evaluate(() => !window.documentPictureInPicture?.window), 5000)));
  await host.click('#popout-btn');
  await waitFor(() => host.evaluate(() => !!window.documentPictureInPicture?.window), 5000);
  await host.click('#popout-btn');
  check('pop-out closes again', !!(await waitFor(() => host.evaluate(() => !window.documentPictureInPicture?.window), 5000)));

  // A call pop-out that is open when a movie starts turns into the movie
  await host.click('#popout-btn');
  await waitFor(() => host.evaluate(() => !!window.documentPictureInPicture?.window), 5000);
  await openAdd(host);
  await host.fill('#link-input', YT_LINK);
  await host.click('#link-form button[type=submit]');
  // The player may already have moved into the pop-out, so look in both windows.
  const loaded = await waitFor(() => host.evaluate(() => window.opiMedia().kind === 'youtube' && !!(document.querySelector('#yt-host iframe') || window.documentPictureInPicture?.window?.document.querySelector('#yt-host iframe'))), 30000);
  check('YouTube loads', !!loaded, loaded ? '' : await toasts(host));
  const turned = await waitFor(() => host.evaluate(() => {
    const d = window.documentPictureInPicture?.window?.document;
    return !!d && d.body.classList.contains('pip-mode-movie') && !!d.querySelector('#stage') && !d.querySelector('.pip-call');
  }), 8000);
  check('a call pop-out turns into the movie when one starts', !!turned);
  await host.click('#popout-btn');
  await waitFor(() => host.evaluate(() => !window.documentPictureInPicture?.window && !!document.querySelector('.stage-col #stage')), 5000);
  await sleep(2000);
  const box = await host.$eval('#yt-host iframe', (f) => {
    const r = f.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await host.mouse.click(box.x, box.y);
  const playing = await waitFor(async () => {
    const m = await host.evaluate(() => window.opiMedia());
    return !m.paused && m.t > 3 ? m : null;
  }, 30000);
  check('YouTube plays', !!playing, JSON.stringify(await host.evaluate(() => window.opiMedia())));
  if (playing) {
    const before = (await host.evaluate(() => window.opiMedia())).t;
    await host.click('#popout-btn');
    const inPip = await waitFor(async () => {
      const m = await host.evaluate(() => window.opiMedia());
      const where = await host.evaluate(() => !!window.documentPictureInPicture?.window?.document.querySelector('#yt-host iframe'));
      return where && m.inPip && !m.paused && m.t >= before - 1 ? m : null;
    }, 30000);
    check('YouTube keeps playing in the pop-out from the same spot', !!inPip, JSON.stringify(await host.evaluate(() => window.opiMedia())) + ` before ${before}`);
    const mid = (await host.evaluate(() => window.opiMedia())).t;
    await host.click('#popout-btn');
    const backHome = await waitFor(async () => {
      const m = await host.evaluate(() => window.opiMedia());
      const here = await host.evaluate(() => !!document.querySelector('#yt-host iframe'));
      return here && !m.inPip && !m.paused && m.t >= mid - 1 ? m : null;
    }, 30000);
    check('YouTube comes back to the page and keeps playing', !!backHome, JSON.stringify(await host.evaluate(() => window.opiMedia())) + ` mid ${mid}`);
    const friendSync = await waitFor(async () => {
      const [a, b] = await Promise.all([host.evaluate(() => window.opiMedia()), friend.evaluate(() => window.opiMedia())]);
      return !b.paused && Math.abs(a.t - b.t) < 3 ? b : null;
    }, 30000);
    check('friend stays in sync through it', !!friendSync, JSON.stringify(await friend.evaluate(() => window.opiMedia())));
  }

  check('no page errors', !errors.length, errors.join(' | '));
} catch (err) {
  console.log('crashed:', err);
  state.failed++;
} finally {
  await Promise.all([browser.close(), browser2.close()]);
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
