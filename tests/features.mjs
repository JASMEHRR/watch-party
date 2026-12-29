// Checks the OnePieceIt features: layouts, small chat, voice ducking, captain mute and remove,
// web and YouTube links, and deleting the movie when it ends.
// Usage: node tests/features.mjs <siteUrl> <videoPath>
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { givePro, steadyControls, openPeople, knownVisitor, openAdd } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/', videoPath] = process.argv.slice(2);
if (!videoPath) {
  console.error('Usage: node tests/features.mjs <siteUrl> <videoPath>');
  process.exit(2);
}
const WEB_VIDEO = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';
const YT_LINK = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 20000, every = 250) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // keep trying
    }
    await sleep(every);
  }
  return null;
}
let passed = 0;
let failed = 0;
function check(name, ok, note = '') {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
}

const SPEECH = process.env.OPI_SPEECH || 'E:/imp/scratch/watch-party/speech.wav';
// A browser each, as in real life: two people sharing one make the film stand still
const browsers = [];
const open = () => chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
    '--auto-select-desktop-capture-source=Entire screen',
    // Real speech for the fake mic (when the clip is there): Chrome's own noise suppression fades a steady
    // test beep over time, which made the ducking check miss now and then. Speech isn't faded.
    ...(fs.existsSync(SPEECH) ? [`--use-file-for-fake-audio-capture=${SPEECH}`] : []),
  ],
});
async function person(label) {
  const browser = await open();
  browsers.push(browser);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['camera', 'microphone'] });
  await knownVisitor(ctx);
  await steadyControls(ctx);
  await givePro(ctx);
  // The fake mic plays a beep, which AI noise removal takes out; ducking needs to hear it. tests/denoise.mjs covers the cleaner.
  await ctx.addInitScript(() => { try { localStorage.setItem('opi-denoise', 'off'); } catch {} });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[${label} pageerror] ${e.message}`));
  return page;
}
async function join(page, name, url) {
  await page.goto(url);
  await page.fill('#name-input', name);
  await page.click('#lobby-btn');
  await page.waitForSelector('#app:not([hidden])');
}

try {
  const host = await person('host');
  await join(host, 'Host', siteUrl);
  await waitFor(() => host.$eval('#status', (e) => e.textContent.includes('you are the captain')));
  const roomUrl = host.url();
  check('default layout is Big screen', (await host.$eval('#app', (a) => a.dataset.layout)) === 'big');
  check('brand is OnePieceIt', (await host.title()) === 'OnePieceIt');

  const friend = await person('friend');
  await join(friend, 'Friend', roomUrl);
  await waitFor(() => friend.$eval('#status', (e) => e.textContent.includes('captain: Host')), 25000);

  // Small chat on the movie: only new texts, fading away
  await friend.keyboard.press('Enter');
  check('Enter opens the chat', await friend.evaluate(() => document.activeElement?.id === 'chat-input'));
  await friend.keyboard.type('ahoy from friend');
  await friend.keyboard.press('Enter');
  const shown = await waitFor(() => host.$eval('#mini-msgs', (e) => e.textContent.includes('ahoy from friend')), 10000);
  check('small chat shows new messages on the movie', !!shown);
  const gone = await waitFor(() => host.$eval('#mini-msgs', (e) => !e.textContent.includes('ahoy from friend')), 15000);
  check('small chat messages fade away', !!gone);

  // Layouts
  for (const layout of ['classic', 'split', 'big']) {
    await host.selectOption('#layout-select', layout);
    await sleep(200);
    await host.screenshot({ path: `E:/imp/scratch/watch-party/layout-${layout}.png` });
  }
  check('layouts switch', (await host.$eval('#app', (a) => a.dataset.layout)) === 'big');
  await openPeople(host);
  await host.click('#crew-btn');
  check('Crew button opens the crew panel', await host.$eval('.side', (s) => getComputedStyle(s).display !== 'none'));
  await openPeople(host);
  await host.click('#crew-btn');

  // Hand raise: the captain sees it and can lower it
  await friend.click('#hand-btn');
  check('raised hand shows for the captain', !!(await waitFor(() => host.$$eval('.tile .pill.hand', (e) => e.length === 1), 15000)));
  check('crew button counts raised hands', (await host.$eval('#people-count', (e) => e.textContent)).includes('✋1'));
  await host.evaluate(() => [...document.querySelectorAll('#people-list button')].find((b) => b.textContent === 'Lower hand')?.click());
  check('captain can lower a hand', !!(await waitFor(() => friend.$eval('#hand-btn', (b) => !b.classList.contains('on')), 15000)));

  // Emoji reactions float up for everyone
  await friend.click('#react-menu summary');
  await friend.click('.react-btn >> nth=5');
  const reacted = await waitFor(() => host.$$eval('#stage-reactions .float-emoji', (e) => e.some((x) => x.textContent.includes('🔥') && x.textContent.includes('Friend'))), 10000);
  check('reaction shows for others with who sent it', !!reacted);

  // Your sites: save a video link as an app icon, then one click plays it
  check('YouTube and free movies icons are there', (await host.$$eval('.site-name', (e) => e.map((x) => x.textContent))).join(',').startsWith('YouTube,Free movies'));
  await openAdd(host);
  await host.click('.site-btn.add');
  await host.fill('#site-name', 'Flower');
  await host.fill('#site-url', WEB_VIDEO);
  await host.click('#site-form button[type=submit]');
  check('saved site shows as an icon', (await host.$$eval('.site-name', (e) => e.map((x) => x.textContent))).includes('Flower'));
  check('saved site is remembered', (await host.evaluate(() => localStorage.getItem('wp-sites'))).includes('Flower'));
  await host.screenshot({ path: 'E:/imp/scratch/watch-party/sites.png' });

  // Web link, started from the saved icon
  await host.evaluate(() => [...document.querySelectorAll('.site-btn')].find((b) => b.textContent.includes('Flower')).click());
  // This site lets the browser read the video in pieces, so it is sent ahead from the captain like a file
  const webOk = await waitFor(() => friend.evaluate(() => document.getElementById('player').readyState >= 2 && /Downloaded|Saved on this device/.test(document.getElementById('movie-sub').textContent)), 30000);
  check('a pasted web video is sent ahead to the friend', !!webOk, (await host.$$eval('.toast', (t) => t.map((x) => x.textContent).join(' | '))) + ' friend:' + JSON.stringify(await friend.evaluate(() => ({ src: document.getElementById('player').src, rs: document.getElementById('player').readyState, m: window.opiMedia() }))) + ' host:' + JSON.stringify(await host.evaluate(() => ({ src: document.getElementById('player').src, m: window.opiMedia() }))));
  if (webOk) {
    await host.$eval('#player', (v) => void v.play().catch(() => undefined));
    const synced = await waitFor(() => friend.$eval('#player', (v) => !v.paused), 10000);
    check('web link plays in sync', !!synced);
    await host.$eval('#player', (v) => v.pause());
  }

  // Voice ducking: the friend's fake mic beeps, so the host's movie volume should dip at times.
  // The host's mic goes off first: both fake mics play the same beep, and Chrome's echo cancellation
  // would treat one as an echo of the other and take it out.
  const hostMicOn = await host.$eval('#mic-btn', (b) => !b.classList.contains('off'));
  if (hostMicOn) await host.click('#mic-btn');
  const dipped = await waitFor(() => host.$eval('#player', (v) => v.volume < 0.8), 15000, 100);
  check('movie gets quieter when someone talks', !!dipped, dipped ? '' : await host.evaluate(() => [...document.querySelectorAll('.tile')].map((t) => t.className).join(',') + ' vol ' + document.getElementById('player').volume + ' duck ' + document.getElementById('duck-check').checked + ' ' + JSON.stringify(window.opiVoices?.())));
  if (hostMicOn) await host.click('#mic-btn');
  await host.evaluate(() => {
    const c = document.getElementById('duck-check');
    c.checked = false;
    c.dispatchEvent(new Event('change'));
  });
  await sleep(5000);
  let steady = true;
  for (let i = 0; i < 20; i++) {
    if ((await host.$eval('#player', (v) => v.volume)) < 0.99) steady = false;
    await sleep(100);
  }
  check('turning it off keeps the movie volume steady', steady);

  await openPeople(host);
  await host.click('#crew-btn');
  // Captain mutes the friend
  await openPeople(host);
  await host.waitForSelector('#people-list .person:not(.self) .make-host:text-is("Mute mic")', { timeout: 10000 });
  await host.click('#people-list .person:not(.self) .make-host:text-is("Mute mic")');
  const muted = await waitFor(() => friend.$eval('#mic-btn', (b) => b.classList.contains('off')), 10000);
  check('captain can mute someone', !!muted);
  await openPeople(host);
  await host.click('#crew-btn');

  // Screen share: with the movie paused it takes the middle for others, and stays big in Cameras only
  await host.click('#share-btn');
  const inBox = await waitFor(() => friend.$eval('.stage > .screens .screen-tile video', (v) => v.readyState >= 2), 20000);
  check('screen share takes the middle for others while the movie is paused', !!inBox, await host.$$eval('.toast', (t) => t.map((x) => x.textContent).join(' | ')));
  await friend.selectOption('#layout-select', 'meet');
  const meetOk = await friend.evaluate(() => getComputedStyle(document.querySelector('.stage-col')).display === 'none' && document.querySelectorAll('#tiles .tile').length === 2);
  check('Cameras only layout hides the movie and shows the crew', meetOk);
  const bigShare = await waitFor(() => friend.$eval('#screens .screen-tile video', (v) => v.readyState >= 2 && v.getBoundingClientRect().height > 300), 10000);
  check('shared screen is big in Cameras only', !!bigShare);
  await sleep(300);
  await friend.screenshot({ path: 'E:/imp/scratch/watch-party/layout-meet-share.png' });
  await host.click('#share-btn');
  check('stopping the share removes it for others', !!(await waitFor(() => friend.$$eval('#screens .screen-tile, #cam-float .mini.screen', (e) => e.length === 0), 15000)));
  await friend.selectOption('#layout-select', 'big');

  // YouTube link (needs YouTube to load in headless Chrome)
  host.once('dialog', (d) => d.accept());
  await host.evaluate(() => document.getElementById('change-movie-btn').click()).catch(() => undefined);
  await waitFor(() => host.$eval('#empty', (e) => !e.hidden), 10000);
  await openAdd(host);
  await host.fill('#link-input', YT_LINK);
  await host.click('#link-form button[type=submit]');
  const ytOk = await waitFor(() => friend.$eval('#yt-host', (e) => !e.hidden && !!e.querySelector('iframe')), 30000);
  check('YouTube link loads for the friend', !!ytOk, await friend.$eval('#movie-name', (e) => e.textContent));

  // Delete after the movie ends: back to a file, friend downloads it, play to the end
  host.once('dialog', (d) => d.accept());
  await host.evaluate(() => document.getElementById('change-movie-btn').click());
  await waitFor(() => host.$eval('#empty', (e) => !e.hidden), 10000);
  await host.setInputFiles('#file-input', videoPath);
  await waitFor(() => friend.$eval('#movie-sub', (e) => e.textContent.includes('Saved on this device')), 60000);
  await friend.evaluate(() => {
    const s = document.getElementById('autoleave-select');
    s.value = 'end';
    s.dispatchEvent(new Event('change'));
  });
  await host.$eval('#player', async (v) => {
    v.currentTime = v.duration - 2;
    v.play().catch(() => undefined);
  });
  const warned = await waitFor(() => friend.$eval('.leave-warning', (e) => e.textContent.includes('Leaving the room in')).catch(() => false), 20000);
  check('auto leave warns when the movie ends', !!warned);
  await friend.click('.leave-warning button');
  check('Stay cancels the auto leave', (await friend.$$('.leave-warning')).length === 0 && (await friend.$eval('#app', (a) => !a.hidden)));
  await friend.evaluate(() => {
    const s = document.getElementById('autoleave-select');
    s.value = 'off';
    s.dispatchEvent(new Event('change'));
  });
  const deleted = await waitFor(() => friend.$eval('#deleted-note', (e) => !e.hidden), 20000);
  const files = await friend.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('movies', { create: true });
    let n = 0;
    for await (const _ of dir.keys()) n++;
    return n;
  });
  check('movie is deleted from the device when it ends', !!deleted && files === 0, `${files} files left`);
  await friend.click('#watch-again-btn');
  check('Watch again brings it back', !!(await waitFor(() => friend.$eval('#deleted-note', (e) => e.hidden), 10000)));

  // Captain removes someone; they cannot rejoin with the link
  await openPeople(host);
  await host.click('#crew-btn');
  const third = await person('third');
  await join(third, 'Third', roomUrl);
  await waitFor(() => host.$$eval('.tile', (t) => t.length === 3), 25000);
  host.once('dialog', (d) => d.accept());
  const thirdTile = host.locator('.tile', { hasText: 'Third' });
  await thirdTile.hover();
  await thirdTile.locator('.tile-quick .quick-kick').click();
  const out = await waitFor(() => third.$eval('#lobby-title', (e) => e.textContent.includes('removed you')), 15000);
  check('captain can remove someone', !!out);
  await third.goto('about:blank');
  await third.goto(roomUrl);
  await third.fill('#name-input', 'Third again');
  await third.click('#lobby-btn');
  const stillOut = await waitFor(() => third.$eval('#lobby-title', (e) => e.textContent.includes('removed you')), 25000);
  check('removed person cannot rejoin with the link', !!stillOut);
  check('the rest of the crew no longer sees them', !!(await waitFor(() => host.$$eval('.tile', (t) => t.length === 2), 15000)));
} catch (err) {
  console.error('Test crashed:', err);
  failed++;
} finally {
  await Promise.all(browsers.map((b) => b.close()));
  console.log(`\n${passed}/${passed + failed} passed`);
  process.exit(failed ? 1 : 0);
}
