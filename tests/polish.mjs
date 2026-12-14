// Caption timing, ambient light and Up next.
// Usage: node tests/polish.mjs <siteUrl> <videoPath>
import fs from 'node:fs';
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/', videoPath] = process.argv.slice(2);
if (!videoPath) {
  console.log('Usage: node tests/polish.mjs <siteUrl> <videoPath>');
  process.exit(2);
}
const { check, state } = makeChecker();
const browser = await launch();
const video = fs.readFileSync(videoPath);
// Links on a made-up web address, answered with the test video, so Up next gets links "from the web".
const serveVideo = (p) =>
  p.route('https://videos.example.com/**', (r) =>
    r.fulfill({ status: 200, contentType: 'video/mp4', body: video, headers: { 'Access-Control-Allow-Origin': '*' } }),
  );
const shown = (p, id) => p.evaluate((i) => !document.getElementById(i).hidden, id);
const openSettings = (p) => p.evaluate(() => (document.getElementById('settings').open = true));
const sheetOpen = (p, id) => p.evaluate((i) => document.getElementById(i).open, id);
const movieName = (p) => p.$eval('#movie-name', (e) => e.textContent ?? '');
const firstCue = (p) => p.$eval('#player', (v) => v.textTracks[0]?.cues?.[0]?.startTime ?? null);
const upNextLabel = (p) => p.$eval('#upnext-btn', (b) => (b.hidden ? 'hidden' : b.textContent));
/** True when the glow canvas is up and holds a real frame (not all black). */
const glowing = (p) =>
  p.evaluate(() => {
    const c = document.getElementById('ambient');
    if (c.hidden || c.offsetWidth < 100) return false;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
    return sum > 0;
  });
const SRT = '1\r\n00:00:01,000 --> 00:00:40,000\r\nHello captions\r\n\r\n2\r\n00:00:41,000 --> 00:01:30,000\r\nSecond line\r\n';

try {
  // ----- Without Pro: ambient light and Up next are locked -----
  const free = await person(browser, 'free', { pro: false });
  await join(free, 'Free', siteUrl, { cam: false, mic: false });
  await waitFor(() => free.$eval('#status', (e) => e.textContent.includes('captain')));
  await openSettings(free);
  await free.click('#ambient-check');
  check('ambient light needs Pro', (await sheetOpen(free, 'pro-sheet')) && !(await free.isChecked('#ambient-check')));
  await free.keyboard.press('Escape');
  await free.evaluate(() => (document.getElementById('settings').open = false));
  await free.setInputFiles('#file-input', videoPath);
  await waitFor(() => free.$eval('#player', (v) => v.readyState >= 2), 30000);
  check('no glow without Pro', !(await glowing(free)));
  await waitFor(() => shown(free, 'upnext-btn'), 5000);
  await free.click('#upnext-btn');
  await free.fill('#upnext-input', 'https://videos.example.com/a.mp4');
  await free.click('#upnext-form button[type=submit]');
  check('Up next needs Pro', !!(await waitFor(() => sheetOpen(free, 'pro-sheet'), 5000)));
  await free.context().close();

  // ----- A Pro captain and a friend -----
  const cap = await person(browser, 'cap');
  await serveVideo(cap);
  await join(cap, 'Cap', siteUrl, { cam: false, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('captain')));
  const friend = await person(browser, 'friend', { pro: false });
  await serveVideo(friend);
  await join(friend, 'Friend', cap.url(), { cam: false, mic: false });
  await waitFor(async () => (await cap.$$('.tile')).length === 2 && (await friend.$$('.tile')).length === 2, 30000);
  await cap.setInputFiles('#file-input', videoPath);
  const has = await waitFor(() => friend.$eval('#movie-sub', (e) => e.textContent.includes('Saved on this device')), 60000);
  check('the friend has the movie', !!has);

  // Ambient light: on by default in a Pro room, can be turned off
  // On a wide Big screen the movie fills the window, so the glow shows in the other layouts.
  for (const p of [cap, friend]) await p.selectOption('#layout-select', 'classic');
  check('the movie glows around its edges', !!(await waitFor(() => glowing(cap), 8000)));
  check('for the friend too (the room has Pro)', !!(await waitFor(() => glowing(friend), 8000)));
  await openSettings(friend);
  await friend.click('#ambient-check');
  check('the glow can be turned off', !!(await waitFor(async () => !(await shown(friend, 'ambient')), 3000)));
  await friend.evaluate(() => (document.getElementById('settings').open = false));

  // Caption timing
  await cap.setInputFiles('#captions-input', { name: 'captions.srt', mimeType: 'application/x-subrip', buffer: Buffer.from(SRT) });
  const capsIn = await waitFor(async () => (await firstCue(friend)) === 1 && (await firstCue(cap)) === 1, 20000);
  check('captions reach the friend', !!capsIn);
  check('the timing menu shows', await shown(cap, 'cc-shift'));
  await cap.selectOption('#cc-shift', '2');
  const later = await waitFor(async () => (await firstCue(friend)) === 3 && (await firstCue(cap)) === 3, 15000);
  check('2 s later moves the captions for everyone', !!later, `${await firstCue(cap)} / ${await firstCue(friend)}`);
  await cap.selectOption('#cc-shift', '-0.5');
  check('0.5 s earlier works too', !!(await waitFor(async () => (await firstCue(friend)) === 0.5, 15000)));
  check('the friend sees the same choice', (await friend.$eval('#cc-shift', (s) => s.value)) === '-0.5');

  // Up next
  check('the captain sees Up next', await shown(cap, 'upnext-btn'));
  check('the friend does not while it is empty', (await upNextLabel(friend)) === 'hidden');
  await cap.click('#upnext-btn');
  await cap.fill('#upnext-input', 'http://localhost:8099/x.mp4');
  await cap.click('#upnext-form button[type=submit]');
  const refused = await waitFor(() => cap.$eval('#toasts', (t) => t.textContent.includes("can't wait in Up next")), 5000);
  check('links from this computer are refused', !!refused);
  for (const n of ['first', 'second']) {
    await cap.fill('#upnext-input', `https://videos.example.com/${n}.mp4`);
    await cap.click('#upnext-form button[type=submit]');
    await waitFor(async () => (await cap.$$('#upnext-list .upnext-name')).length === (n === 'first' ? 1 : 2), 5000);
  }
  await cap.keyboard.press('Escape');
  const listed = await waitFor(async () => (await upNextLabel(friend)) === 'Up next (2)', 10000);
  check('the friend sees two links waiting', !!listed, await upNextLabel(friend));
  await friend.click('#upnext-btn');
  const names = await friend.$$eval('#upnext-list .upnext-name', (n) => n.map((x) => x.textContent).join(','));
  const noTools = !(await friend.$('#upnext-list button')) && !(await shown(friend, 'upnext-form'));
  check('in order, without the captain buttons', names === 'first.mp4,second.mp4' && noTools, names);
  await friend.keyboard.press('Escape');

  // When the movie ends, the next link starts for everyone
  await cap.$eval('#player', (v) => {
    v.currentTime = Math.max(0, v.duration - 1.5);
    return v.play();
  });
  const next = await waitFor(async () => (await movieName(cap)).includes('first.mp4') && (await movieName(friend)).includes('first.mp4'), 40000);
  check('when the movie ends, the next link plays for everyone', !!next, `${await movieName(cap)} / ${await movieName(friend)}`);
  check('and leaves the list', !!(await waitFor(async () => (await upNextLabel(friend)) === 'Up next (1)', 8000)));
  await cap.click('#upnext-btn');
  await cap.click('#upnext-list [data-play]');
  check('Play now starts it for everyone', !!(await waitFor(async () => (await movieName(friend)).includes('second.mp4'), 40000)));
  check('the list is empty again', !!(await waitFor(async () => (await upNextLabel(friend)) === 'hidden', 8000)));
  check('the captain sees it empty', (await upNextLabel(cap)) === 'Up next');
  await sleep(500);
} catch (err) {
  console.log('test crashed:', err);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
