// Keyboard shortcuts, push to talk, the invite sheet with its QR code, and recent rooms.
// Usage: node tests/extras.mjs <siteUrl> <videoPath>
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/', videoPath] = process.argv.slice(2);
if (!videoPath) {
  console.log('Usage: node tests/extras.mjs <siteUrl> <videoPath>');
  process.exit(2);
}
const { check, state } = makeChecker();
const [browser, browser2] = await Promise.all([launch(), launch()]); // one each: sharing makes the film stand still
const has = (p, sel, cls) => p.$eval(sel, (e, c) => e.classList.contains(c), cls);
const isOpen = (p, id) => p.evaluate((i) => document.getElementById(i).open, id);
const blur = (p) => p.evaluate(() => document.activeElement?.blur());

try {
  const cap = await person(browser, 'cap');
  await cap.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(siteUrl).origin });
  await join(cap, 'Cap', siteUrl, { cam: true, mic: true });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('captain')));
  const roomUrl = cap.url();
  const friend = await person(browser2, 'friend', { pro: false });
  await join(friend, 'Friend', roomUrl, { cam: false, mic: true });
  check('two people in the room', !!(await waitFor(async () => (await cap.$$('.tile')).length === 2 && (await friend.$$('.tile')).length === 2, 30000)));

  // ----- Invite sheet -----
  await cap.click('#invite-btn');
  check('Invite opens a sheet', await isOpen(cap, 'invite-sheet'));
  check('it shows the room link', (await cap.$eval('#invite-link', (i) => i.value)) === roomUrl);
  const qr = await cap.$eval('#invite-qr svg', (s) => ({ size: s.viewBox.baseVal.width, path: s.querySelector('path')?.getAttribute('d')?.length ?? 0 }));
  check('and a QR code of it', qr.size >= 25 && qr.size <= 70 && qr.path > 1000, JSON.stringify(qr));
  const copied = await waitFor(async () => (await cap.$eval('#invite-status', (e) => e.textContent)).startsWith('Copied'), 5000);
  check('the link is copied', !!copied && (await cap.evaluate(() => navigator.clipboard.readText())) === roomUrl);
  await cap.keyboard.press('Escape');
  check('Escape closes it', !(await isOpen(cap, 'invite-sheet')));

  // ----- Keyboard shortcuts -----
  await cap.setInputFiles('#file-input', videoPath);
  await waitFor(() => cap.$eval('#player', (v) => v.readyState >= 2), 30000);
  await blur(cap);
  await cap.keyboard.press('k');
  check('K plays', !!(await waitFor(() => cap.$eval('#player', (v) => !v.paused), 5000)));
  await blur(cap);
  await cap.keyboard.press(' ');
  check('Space pauses', !!(await waitFor(() => cap.$eval('#player', (v) => v.paused), 5000)));
  const duration = await cap.$eval('#player', (v) => v.duration);
  if (duration > 15) {
    await cap.$eval('#player', (v) => (v.currentTime = 1));
    await sleep(300);
    await cap.keyboard.press('ArrowRight');
    const t = await cap.$eval('#player', (v) => v.currentTime);
    check('→ goes 10 seconds ahead', Math.abs(t - 11) < 0.6, `${t}`);
    await cap.keyboard.press('ArrowLeft');
    const back = await cap.$eval('#player', (v) => v.currentTime);
    check('← goes 10 seconds back', Math.abs(back - 1) < 0.6, `${back}`);
  } else console.log(`(skipped seeking: the test video is ${duration} s long)`);

  await cap.keyboard.press('m');
  check('M turns the mic off', await has(cap, '#mic-btn', 'off'));
  await cap.keyboard.press('m');
  check('M again turns it on', !(await has(cap, '#mic-btn', 'off')));
  await cap.keyboard.press('v');
  check('V turns the camera off', !!(await waitFor(() => has(cap, '#cam-btn', 'off'), 5000)));
  await sleep(500);
  await cap.keyboard.press('v');
  check('V again turns it on', !!(await waitFor(async () => !(await has(cap, '#cam-btn', 'off')), 8000)));
  await cap.keyboard.press('h');
  check('H raises your hand', await has(cap, '#hand-btn', 'on'));
  await cap.keyboard.press('h');
  await cap.keyboard.press('1');
  const reacted = await waitFor(
    () => friend.$$eval('#stage-reactions .float-emoji', (e) => e.some((x) => x.textContent.includes('👍') && x.textContent.includes('Cap'))),
    8000,
  );
  check('1 sends a 👍 reaction', !!reacted);
  const before = await cap.evaluate(() => document.getElementById('app').dataset.layout);
  await cap.keyboard.press('l');
  const after = await cap.evaluate(() => document.getElementById('app').dataset.layout);
  check('L moves to the next layout', before !== after, `${before} to ${after}`);
  await cap.keyboard.press('?');
  check('? opens the shortcuts', await isOpen(cap, 'keys-sheet'));
  check('the list has every shortcut', (await cap.$$('#keys-list dt')).length === 13);
  await cap.keyboard.press('Escape');
  await cap.focus('#chat-input');
  await cap.keyboard.type('m');
  check('typing in the chat does not trigger shortcuts', !(await has(cap, '#mic-btn', 'off')));
  await cap.fill('#chat-input', '');
  await blur(cap);

  // ----- Push to talk -----
  await blur(friend);
  await friend.keyboard.press('m');
  check('friend mutes', await has(friend, '#mic-btn', 'off'));
  await friend.keyboard.down('t');
  check('holding T turns the mic on', !(await has(friend, '#mic-btn', 'off')) && (await has(friend, '#mic-btn', 'ptt')));
  const heard = await waitFor(
    () => cap.$$eval('.tile', (tiles) => !tiles.find((t) => t.textContent.includes('Friend'))?.querySelector('.muted-mic')),
    5000,
  );
  check('others see the mic on while T is held', !!heard);
  await friend.keyboard.up('t');
  check('letting go turns it off again', (await has(friend, '#mic-btn', 'off')) && !(await has(friend, '#mic-btn', 'ptt')));

  // ----- Recent rooms -----
  const roomId = new URLSearchParams(new URL(roomUrl).hash.slice(1)).get('room');
  await friend.click('#leave-btn');
  await friend.waitForSelector('#lobby:not([hidden])');
  const recent = await waitFor(() => friend.$eval('#recent', (e) => !e.hidden), 5000);
  check('after leaving, the start page shows the room', !!recent);
  const entry = await friend.$eval('.recent-room', (a) => ({ href: a.getAttribute('href'), title: a.textContent }));
  check('with who was there and the movie', entry.title.includes('last with Cap') && entry.title.includes('test.mp4') && entry.href === `#room=${roomId}`, JSON.stringify(entry));
  await friend.click('.recent-room');
  const opened = await waitFor(() => friend.$eval('#lobby-title', (e) => e.textContent.includes('invited')), 10000);
  check('clicking it opens that room', !!opened && friend.url().includes(`room=${roomId}`));
  await friend.goto(siteUrl);
  await friend.waitForSelector('#lobby:not([hidden])');
  await friend.click('.recent-forget');
  check('Forget removes it', await friend.$eval('#recent', (e) => e.hidden));
} catch (err) {
  console.log('test crashed:', err);
  state.failed++;
} finally {
  await Promise.all([browser.close(), browser2.close()]);
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
