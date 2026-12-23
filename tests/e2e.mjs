// End-to-end check with real Chrome windows talking to each other.
// Usage: node tests/e2e.mjs <siteUrl> <videoPath> [file|link]
import { chromium } from 'playwright-core';
import { givePro, steadyControls, openPeople, knownVisitor, openAdd } from './helpers.mjs';
import http from 'node:http';
import fs from 'node:fs';
import { spawn } from 'node:child_process';

const [siteUrl = 'http://localhost:4173/', videoPath, mode = 'file'] = process.argv.slice(2);
if (!videoPath || !fs.existsSync(videoPath)) {
  console.error('Give a path to a test video');
  process.exit(2);
}
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 30000, every = 250) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // keep waiting
    }
    await sleep(every);
  }
  return null;
}

// A local link server with range + CORS, like a home media server that allows it.
let linkServer = null;
// nocors: the link's program blocks websites, so the site must use the link helper.
const usesLink = mode === 'link' || mode === 'nocors';
let helper = null;
if (mode === 'nocors') {
  helper = spawn(process.execPath, ['tools/link-helper.mjs'], { stdio: 'inherit' });
  await sleep(800);
}
if (usesLink) {
  const size = fs.statSync(videoPath).size;
  linkServer = http
    .createServer((req, res) => {
      const cors = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Range, Content-Length',
        'Access-Control-Allow-Headers': 'Range',
        'Access-Control-Allow-Private-Network': 'true',
      };
      const headers = {
        ...(mode === 'nocors' ? {} : cors),
        'Accept-Ranges': 'bytes',
        'Content-Type': 'video/mp4',
      };
      if (req.method === 'OPTIONS') return res.writeHead(204, headers).end();
      const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
      if (!m) {
        res.writeHead(200, { ...headers, 'Content-Length': size });
        return req.method === 'HEAD' ? res.end() : fs.createReadStream(videoPath).pipe(res);
      }
      const start = Number(m[1]);
      const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      res.writeHead(206, { ...headers, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${size}` });
      fs.createReadStream(videoPath, { start, end }).pipe(res);
    })
    .listen(8099);
}

// One browser each, like real people: sharing one, their videos starve each other and the film stops moving
const browsers = [];
async function ownBrowser() {
  const b = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  });
  browsers.push(b);
  return b;
}

async function newPerson(label) {
  const ctx = await (await ownBrowser()).newContext({ viewport: { width: 1280, height: 800 }, permissions: ['camera', 'microphone'] });
  await knownVisitor(ctx);
  await steadyControls(ctx);
  await givePro(ctx);
  // This test drives the side panel layouts, so people keep their layout when the movie starts.
  await ctx.addInitScript(() => localStorage.setItem('opi-onplay', 'off'));
  await ctx.addInitScript(() => { if (!localStorage.getItem('wp-layout')) localStorage.setItem('wp-layout', 'classic'); });
  const page = await ctx.newPage();
  // Note: on an https site, Chrome asks before it reads a localhost link.
  // Headless Chrome cannot click Allow, so run link mode against a localhost site.
  page.on('pageerror', (e) => console.log(`[${label} pageerror] ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(`[${label} console] ${m.text()}`);
  });
  return page;
}

const toasts = (page) => page.$$eval('.toast', (els) => els.map((e) => e.textContent));

try {
  // Host creates a room
  const host = await newPerson('host');
  await host.goto(siteUrl);
  await host.fill('#name-input', 'Host');
  await host.click('#lobby-btn');
  await host.waitForSelector('#app:not([hidden])');
  const roomUrl = host.url();
  check('room link created', /#room=[a-z0-9]{8,}/.test(roomUrl), roomUrl);
  check('creator becomes host', !!(await waitFor(() => host.$eval('#status', (e) => e.textContent.includes('you are the captain')))));

  // Friend joins
  const friend = await newPerson('friend');
  await friend.goto(roomUrl);
  await friend.fill('#name-input', 'Friend');
  await friend.click('#lobby-btn');
  const connected = await waitFor(() => host.$eval('#status', (e) => e.textContent.includes('2 aboard')), 45000);
  check('friend connects to host', !!connected);
  check('friend sees host', !!(await waitFor(() => friend.$eval('#status', (e) => e.textContent.includes('captain: Host')), 20000)));

  // Host adds the movie
  if (usesLink) {
    await openAdd(host);
    await host.fill('#link-input', 'http://localhost:8099/test.mp4');
    await host.click('#link-form button[type=submit]');
  } else {
    await host.setInputFiles('#file-input', videoPath);
  }
  const hostReady = await waitFor(() => host.$eval('#player', (v) => v.readyState >= 2), 20000);
  check(`host loads movie from ${mode}`, !!hostReady, (await toasts(host)).join(' | '));

  // Friend gets pieces and can play
  const friendReady = await waitFor(() => friend.$eval('#player', (v) => v.readyState >= 2), 45000);
  check('friend player streams the movie', !!friendReady, await friend.$eval('#movie-sub', (e) => e.textContent));

  // Host plays, friend follows
  await host.$eval('#player', (v) => void v.play().catch(() => undefined));
  await sleep(6000);
  const [ht, ft, fPaused] = await Promise.all([
    host.$eval('#player', (v) => v.currentTime),
    friend.$eval('#player', (v) => v.currentTime),
    friend.$eval('#player', (v) => v.paused),
  ]);
  check('friend plays when host plays', !fPaused);
  check('friend in sync (under 1.5 s)', Math.abs(ht - ft) < 1.5, `host ${ht.toFixed(2)} friend ${ft.toFixed(2)}`);

  // Host seeks
  await host.$eval('#player', (v) => (v.currentTime = 60));
  await sleep(4000);
  const [hs, fs2] = await Promise.all([host.$eval('#player', (v) => v.currentTime), friend.$eval('#player', (v) => v.currentTime)]);
  check('friend follows a seek', Math.abs(hs - fs2) < 1.5, `host ${hs.toFixed(2)} friend ${fs2.toFixed(2)}`);

  // Host pauses
  await host.$eval('#player', (v) => v.pause());
  const paused = await waitFor(() => friend.$eval('#player', (v) => v.paused), 5000);
  check('friend pauses when host pauses', !!paused);

  // Chat (the friend moved to Big screen when the movie started, where chat opens from its button)
  if (!(await friend.isVisible('#chat-input'))) await friend.click('#chat-fab');
  await friend.fill('#chat-input', 'hello from friend');
  await friend.click('#chat-form button');
  check('chat reaches host', !!(await waitFor(() => host.$eval('#messages', (e) => e.textContent.includes('hello from friend')), 8000)));

  // Cameras
  const camOk = await waitFor(
    () => host.$$eval('.tile video', (vs) => vs.filter((v) => !v.hidden && v.srcObject && v.videoWidth > 0).length >= 2),
    20000,
  );
  check('host sees both cameras', !!camOk);

  // Cameras floating on the video, visible while the movie runs
  const floatOk = await waitFor(
    () => friend.$$eval('#cam-float:not([hidden]) .mini video', (vs) => vs.filter((v) => !v.hidden && v.videoWidth > 0).length >= 2),
    15000,
  );
  check('cameras show on top of the movie', !!floatOk);
  const bar = await friend.$('#cam-float-bar');
  const bb = await bar.boundingBox();
  await friend.mouse.move(bb.x + 40, bb.y + bb.height / 2);
  await friend.mouse.down();
  await friend.mouse.move(bb.x - 200, bb.y + 120, { steps: 5 });
  await friend.mouse.up();
  const moved = await friend.$eval('#cam-float', (e) => e.style.left !== '' && e.style.right === 'auto');
  check('camera box can be dragged', moved);

  // Pop out: the video area moves to a small always-on-top window and comes back
  await friend.click('#pip-btn');
  const popped = await waitFor(() => friend.evaluate(() => !document.getElementById('stage') && !!document.querySelector('.pip-placeholder')), 5000);
  const pipNote = popped ? '' : (await toasts(friend)).join(' | ');
  check('pop-out window opens', !!popped, pipNote);
  if (popped) {
    await friend.click('#pip-btn');
    check('pop-out comes back', !!(await waitFor(() => friend.evaluate(() => !!document.getElementById('stage')), 5000)));
  }

  // Side panel resize
  const sideBefore = await friend.$eval('.side', (e) => e.getBoundingClientRect().width);
  const sp = await (await friend.$('#splitter')).boundingBox();
  await friend.mouse.move(sp.x + 3, sp.y + 200);
  await friend.mouse.down();
  await friend.mouse.move(sp.x - 120, sp.y + 200, { steps: 5 });
  await friend.mouse.up();
  const sideAfter = await friend.$eval('.side', (e) => e.getBoundingClientRect().width);
  check('side panel can be resized', sideAfter > sideBefore + 80, `${Math.round(sideBefore)} -> ${Math.round(sideAfter)} px`);

  // Captions from the host reach the friend
  const srtPath = 'E:/imp/scratch/watch-party/test.srt';
  fs.writeFileSync(srtPath, '1\r\n00:00:01,000 --> 00:00:40,000\r\nHello captions\r\n\r\n2\r\n00:00:41,000 --> 00:01:30,000\r\nSecond line\r\n');
  await host.setInputFiles('#captions-input', srtPath);
  const capsOk = await waitFor(
    () => friend.$eval('#player', (v) => v.textTracks.length > 0 && v.textTracks[0].mode === 'showing' && (v.textTracks[0].cues?.length ?? 0) === 2),
    15000,
  );
  check('captions reach the friend', !!capsOk);
  await friend.selectOption('#cc-size', 'xl');
  check('caption size can be changed', await friend.evaluate(() => document.getElementById('cue-size').textContent.includes('1.9em') && localStorage.getItem('wp-cue-size') === 'xl'));
  await friend.click('#cc-btn');
  check('friend can turn captions off', await friend.$eval('#player', (v) => v.textTracks[0].mode === 'hidden'));

  // Hide one person's camera on your own screen
  await openPeople(friend);
  await friend.click('#people-list .person:not(.self) .hide-cam');
  const hiddenOk = await waitFor(
    async () => (await friend.$$eval('#cam-float .mini', (els) => els.length === 1)) && (await friend.$eval('#tiles .tile:not(.self)', (t) => t.classList.contains('gone') && getComputedStyle(t).display === 'none')),
    5000,
  );
  check('friend can hide one person: gone from their screen, not a blank box', !!hiddenOk);
  await openPeople(friend);
  await friend.click('#people-list .person:not(.self) .hide-cam');
  // Hide from the floating box (works in full screen), including your own camera, then bring them back
  await friend.waitForFunction(() => document.querySelectorAll('#cam-float .mini').length === 2);
  await friend.click('#cam-float .mini.self .mini-hide', { force: true });
  await friend.click('#cam-float .mini:not(.self) .mini-hide', { force: true });
  const allHidden = await waitFor(() => friend.$eval('#cam-float', (f) => f.querySelectorAll('.mini').length === 0 && !f.querySelector('#show-hidden-btn').hidden), 5000);
  check('hide your own and others from the camera box', !!allHidden);
  check('People panel still shows the cameras taken out of the box', await friend.evaluate(() => [...document.querySelectorAll('#tiles .tile video')].filter((v) => !v.hidden).length === 2));
  await friend.click('#show-hidden-btn');
  check('show hidden brings them back', !!(await waitFor(() => friend.$$eval('#cam-float .mini', (els) => els.length === 2), 5000)));
  check('native full screen is off (site full screen keeps cameras)', await friend.$eval('#player', (v) => v.controlsList.contains('nofullscreen')));

  // Everyone can control by default; host can turn that off and give control to one person
  check('everyone can control by default', !!(await waitFor(() => friend.$eval('#status', (e) => e.textContent.includes('everyone can control')), 10000)));
  await openPeople(host);
  await host.uncheck('#everyone-check');
  check('host can limit control', !!(await waitFor(() => friend.$eval('#player', (v) => !v.controls), 10000)));
  await host.click('#people-list .person:not(.self) .make-host:text("Give control")');
  check('friend gets control', !!(await waitFor(() => friend.$eval('#status', (e) => e.textContent.includes('you can control')), 10000)));
  await friend.$eval('#player', (v) => void v.play().catch(() => undefined));
  const hostPlays = await waitFor(() => host.$eval('#player', (v) => !v.paused), 8000);
  check('friend presses play, host plays', !!hostPlays);
  await sleep(3000);
  await friend.$eval('#player', (v) => (v.currentTime = 20));
  await sleep(3000);
  const [fpos, hpos] = await Promise.all([friend.$eval('#player', (v) => v.currentTime), host.$eval('#player', (v) => v.currentTime)]);
  check('friend seeks, host follows', Math.abs(fpos - hpos) < 1.5 && fpos < 40, `friend ${fpos.toFixed(2)} host ${hpos.toFixed(2)}`);
  await friend.$eval('#player', (v) => v.pause());
  check('friend presses pause, host pauses', !!(await waitFor(() => host.$eval('#player', (v) => v.paused), 8000)));
  await openPeople(host);
  await host.check('#everyone-check');
  check('host can let everyone control', !!(await waitFor(() => friend.$eval('#status', (e) => e.textContent.includes('everyone can control')), 10000)));

  // Whole movie arrives
  const full = await waitFor(() => friend.$eval('#movie-sub', (e) => e.textContent.includes('Saved on this device')), 60000);
  check('friend finishes downloading', !!full, await friend.$eval('#movie-sub', (e) => e.textContent));

  // A third person gets pieces even though the host leaves (friend shares)
  const third = await newPerson('third');
  await third.goto(roomUrl);
  await third.fill('#name-input', 'Third');
  await third.click('#lobby-btn');
  await waitFor(() => third.$eval('#status', (e) => e.textContent.includes('3 aboard')), 45000);
  await host.close();
  const thirdReady = await waitFor(() => third.$eval('#movie-sub', (e) => e.textContent.includes('Saved on this device')), 60000);
  check('third gets the movie from the friend after host leaves', !!thirdReady, await third.$eval('#movie-sub', (e) => e.textContent));
  check('host-left banner shows', !!(await waitFor(() => third.$eval('#host-banner', (e) => !e.hidden), 15000)));
  await openPeople(third);
  await third.click('#claim-btn');
  check('someone else can become host', !!(await waitFor(() => third.$eval('#status', (e) => e.textContent.includes('you are the captain')), 10000)));

  // Switching devices: a new device adds the same file and starts sending it
  const laptop = await newPerson('laptop');
  await laptop.goto(roomUrl);
  await laptop.fill('#name-input', 'Laptop');
  await laptop.click('#lobby-btn');
  await waitFor(() => laptop.$eval('#moviebar', (e) => !e.hidden), 45000);
  await laptop.setInputFiles('#file-input-2', videoPath);
  const matched = await waitFor(() => laptop.$eval('#movie-sub', (e) => e.textContent.includes('Playing from this device')), 15000);
  check('second device with the same file becomes a sender', !!matched, (await toasts(laptop)).join(' | '));

  // Phone layout screenshot for a visual check
  const phone = await (await ownBrowser()).newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, permissions: ['camera', 'microphone'] });
  await knownVisitor(phone);
  await steadyControls(phone);
  await givePro(phone);
  const pp = await phone.newPage();
  await pp.goto(siteUrl);
  await pp.screenshot({ path: 'E:/imp/scratch/watch-party/phone-lobby.png' });
  await friend.screenshot({ path: 'E:/imp/scratch/watch-party/desktop-room.png' });
  await third.setViewportSize({ width: 390, height: 844 });
  await sleep(500);
  await third.screenshot({ path: 'E:/imp/scratch/watch-party/phone-room.png', fullPage: true });

  // Leaving deletes the saved movie from that device
  const savedBefore = await friend.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('movies', { create: true });
    let n = 0;
    for await (const _ of dir.keys()) n++;
    return n;
  });
  await friend.click('#leave-btn');
  await friend.waitForSelector('#lobby:not([hidden])');
  const savedAfter = await friend.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('movies', { create: true });
    let n = 0;
    for await (const _ of dir.keys()) n++;
    return n;
  });
  check('leaving deletes the saved movie', savedBefore === 1 && savedAfter === 0, `${savedBefore} -> ${savedAfter} files`);
} catch (err) {
  console.error('Test crashed:', err);
  results.push({ name: 'no crash', ok: false });
} finally {
  await Promise.all(browsers.map((b) => b.close()));
  linkServer?.close();
  helper?.kill();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
