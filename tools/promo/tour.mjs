// Films the walkthrough on the real site with the drawn cast: node tools/promo/tour.mjs <footageDir> <workDir> [siteUrl] [pool]
// With "pool" or "blur" it films only that scene again and swaps it into the last take.
// Leaves numbered frames and scenes.json for tools/promo/cut.mjs to put together.
import { launch, person, waitFor } from '../../tests/helpers.mjs';
import { ourWords } from './words.mjs';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';

const [dir, out, site = 'http://localhost:4173/', only] = process.argv.slice(2);
for (const d of only ? ['retake'] : ['main', 'phone']) {
  rmSync(`${out}/${d}`, { recursive: true, force: true });
  mkdirSync(`${out}/${d}`, { recursive: true });
}
const names = ['Kai', 'Noor', 'Mei', 'Ravi'];
const W = 1280;
const H = 720;
const browsers = await Promise.all(names.map((_, i) => launch([`--use-file-for-fake-video-capture=${dir}/cam${i}.mjpeg`, '--mute-audio', '--force_high_performance_gpu'])));
const sizes = [{ width: W, height: H }, { width: 480, height: 320 }, { width: 480, height: 320 }, { width: 390, height: 800 }];
const people = await Promise.all(names.map((n, i) => person(browsers[i], n, { viewport: sizes[i], init: i ? () => (localStorage.setItem('opi-theme', 'voyage'), localStorage.setItem('opi-calm', 'on')) : () => localStorage.setItem('opi-theme', 'voyage') })));
const [kai, noor, mei, ravi] = people;
await ourWords(kai);

// Four browsers share one computer. Only the filmed one draws, and the cameras go small once they are small on
// screen: that takes the recording from 10 frames a second to over 30.
for (const p of people)
  await p.addInitScript(() => {
    window.tourCams = [];
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const s = await get(c);
      window.tourCams.push(...s.getVideoTracks());
      return s;
    };
    addEventListener('DOMContentLoaded', () => {
      const s = document.createElement('style');
      s.textContent = '#toasts{display:none!important} html.tour-off body>*{display:none!important}';
      document.head.append(s);
    });
  });
const draws = (p, on) => p.evaluate((o) => document.documentElement.classList.toggle('tour-off', !o), on);
const smallCams = () => Promise.all(people.map((p) => p.evaluate(() => Promise.all(window.tourCams.map((c) => c.applyConstraints({ width: 320, height: 180, frameRate: 15 }).catch(() => undefined))))));

// A pointer the camera can see. It is a popover, so it stays above open panels.
await kai.addInitScript(() => {
  addEventListener('DOMContentLoaded', () => {
    const c = document.createElement('div');
    c.id = 'tour-cursor';
    c.popover = 'manual';
    c.innerHTML = '<svg width="30" height="36" viewBox="0 0 30 36"><path d="M3 2v27l7-6 5 11 5-2-5-11h9z" fill="#fff" stroke="#10182c" stroke-width="2.2" stroke-linejoin="round"/></svg><i></i>';
    c.style.cssText = 'position:fixed;inset:auto;left:0;top:0;margin:0;padding:0;border:0;background:none;overflow:visible;pointer-events:none;translate:640px 500px;transition:translate .7s cubic-bezier(.3,.7,.2,1);z-index:2147483647';
    c.querySelector('i').style.cssText = 'position:absolute;left:-18px;top:-18px;width:42px;height:42px;border-radius:50%;border:3px solid #ffd66b;opacity:0';
    document.body.append(c);
    c.showPopover();
    window.tourMove = (x, y) => {
      c.hidePopover();
      c.showPopover();
      void c.offsetWidth;
      c.style.translate = `${x}px ${y}px`;
    };
    window.tourTap = () => c.querySelector('i').animate([{ opacity: 1, scale: 0.3 }, { opacity: 0, scale: 1.4 }], { duration: 480, easing: 'ease-out' });
  });
});

const frames = { main: [], phone: [], retake: [] };
async function film(page, tag, width, height, dpr, every = 1) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: false });
  cdp.on('Page.screencastFrame', (f) => {
    const n = frames[tag].length;
    frames[tag].push(f.metadata.timestamp);
    writeFileSync(`${out}/${tag}/${String(n).padStart(5, '0')}.jpg`, Buffer.from(f.data, 'base64'));
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => undefined);
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: Math.round(width * dpr), maxHeight: Math.round(height * dpr), everyNthFrame: every });
  return () => cdp.send('Page.stopScreencast');
}
const scenes = [];
let phoneFrom = 0;
const now = () => Date.now() / 1000;
async function scene(name, secs, act) {
  const from = now();
  await act();
  const left = secs * 1000 - (now() - from) * 1000;
  if (left > 0) await kai.waitForTimeout(left);
  scenes.push({ name, from, to: now() });
  console.log(name, (now() - from).toFixed(1));
}
const point = async (sel, frame = kai) => {
  const b = await frame.locator(sel).first().boundingBox();
  await kai.evaluate(([x, y]) => window.tourMove(x, y), [b.x + b.width / 2, b.y + b.height / 2]);
  await kai.waitForTimeout(760);
};
const click = async (sel, frame = kai) => {
  await point(sel, frame);
  await kai.evaluate(() => window.tourTap());
  await frame.locator(sel).first().click();
};
const quiet = (...all) => Promise.all(all.map((p) => p.evaluate(() => document.getElementById('toasts')?.replaceChildren())));
const chat = (p, text) =>
  p.evaluate((t) => {
    document.getElementById('mini-chat-input').value = t;
    document.getElementById('mini-chat-form').requestSubmit();
  }, text);
const tap = (p, id) => p.evaluate((i) => document.getElementById(i).click(), id);
const enter = async (p, name, url) => {
  await p.goto(url);
  await p.fill('#name-input', name);
  if (p === kai) await p.fill('#room-name-input', 'Friday film night');
  await p.uncheck('#mic-check');
  await p.click('#lobby-btn');
};
const theme = (id) => kai.evaluate((t) => document.querySelector(`.theme-grid [data-theme-pick="${t}"]`).click(), id);

const pool = (p) => p.frames().find((f) => f.url().includes('pool.html'));
/** The TV home is Glass Home in a frame of its own. */
const glass = (p) => p.frames().find((f) => f.url().includes('/glass/'));
const homeUp = async () => {
  await kai.evaluate(() => document.getElementById('home-btn').click());
  await waitFor(() => kai.isVisible('#tv-home'), 8000);
  await waitFor(() => glass(kai)?.evaluate(() => !!window.GHR).catch(() => false), 15000);
};
/** Opens an app from the dock with the arrow keys and Enter, like a remote. */
const app = async (name) => {
  const chosen = () => glass(kai).evaluate(() => GHR.chosen());
  for (let i = 0; i < 14 && (await chosen()) !== name; i++) await kai.keyboard.press('ArrowRight');
  if ((await chosen()) !== name) throw new Error(`No ${name} in the dock`);
  await kai.keyboard.press('Enter');
};
async function playPool() {
  await draws(noor, true);
  await app('Eight Ball');
  await waitFor(() => pool(kai)?.locator('#vs-room').isVisible(), 15000);
  await pool(kai).evaluate(() => document.getElementById('vs-room').click());
  await waitFor(() => pool(noor)?.locator('#join-room').isVisible(), 15000);
  await pool(noor).evaluate(() => document.getElementById('join-room').click());
  await waitFor(() => pool(kai).evaluate(() => window.opiPool.state()?.mode === 'room'), 15000);
  await draws(noor, false);
  await quiet(kai);
  await kai.waitForTimeout(500);
  await scene('pool', 8, async () => {
    await kai.waitForTimeout(900);
    await pool(kai).evaluate(() => window.opiPool.shoot(0.004, 1));
  });
}
async function sitElsewhere() {
  const behind = (id) => kai.evaluate((i) => document.querySelector(`.bd-btn[data-id="${i}"]`).click(), id);
  // Once beforehand, so the model is loaded and warm: four people on one laptop take their time
  const found = () => waitFor(() => kai.$eval('#tiles', (e) => !e.textContent.includes('Finding you')), 90000);
  await behind('blur');
  await kai.waitForTimeout(500);
  await found();
  await kai.waitForTimeout(9000);
  await behind('none');
  await kai.waitForTimeout(900);
  await quiet(kai);
  await scene('blur', 8, async () => {
    await kai.waitForTimeout(500);
    await click('#fx-menu summary');
    await kai.waitForTimeout(400);
    await click('.bd-btn[data-id="blur"]');
    await found();
    await kai.waitForTimeout(1500);
    await click('.bd-btn[data-id="golden"]');
    await found();
    await kai.waitForTimeout(700);
    await kai.evaluate(() => (document.getElementById('fx-menu').open = false));
    await kai.evaluate(() => window.tourMove(1180, 660));
  });
  await behind('none');
}
async function onlyOne() {
  await kai.goto(site);
  await enter(kai, 'Kai', site);
  await waitFor(() => kai.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  for (const [i, p] of [noor, mei, ravi].entries()) await enter(p, names[i + 1], kai.url());
  await waitFor(() => kai.$$eval('#tiles .tile video', (v) => v.length === 4 && v.every((x) => x.videoWidth > 0)), 40000);
  if (only === 'blur') {
    await kai.selectOption('#layout-select', 'meet');
    await Promise.all([noor, mei, ravi].map((p) => draws(p, false)));
    await quiet(kai);
    await film(kai, 'retake', W, H, 1.5);
    return sitElsewhere();
  }
  await smallCams();
  await Promise.all([noor, mei, ravi].map((p) => draws(p, false)));
  await homeUp();
  await film(kai, 'retake', W, H, 1.5);
  await playPool();
}

async function everything() {
  await kai.goto(site);
  await kai.waitForTimeout(900);
  await kai.uncheck('#mic-check');
  await film(kai, 'main', W, H, 1.5);
  await quiet(kai);

  await scene('start', 7, async () => {
    await kai.waitForTimeout(500);
    await click('#name-input');
    await kai.keyboard.type('Kai', { delay: 110 });
    await click('#room-name-input');
    await kai.keyboard.type('Friday film night', { delay: 60 });
    await point('#lobby-btn');
  });
  await kai.click('#lobby-btn');
  await kai.waitForSelector('#app:not([hidden])');
  await waitFor(() => kai.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  await kai.selectOption('#layout-select', 'meet');
  await quiet(kai);

  await scene('friends', 9, async () => {
    await Promise.all([enter(noor, 'Noor', kai.url()), kai.waitForTimeout(900).then(() => enter(mei, 'Mei', kai.url())), point('#invite-btn').catch(() => undefined)]);
    await waitFor(() => kai.$$eval('#tiles .tile video', (v) => v.length === 3 && v.every((x) => x.videoWidth > 0)), 30000);
    await kai.waitForTimeout(2200);
  });

  await kai.evaluate(() => document.getElementById('waiting-check').click());
  await kai.waitForTimeout(900);
  await enter(ravi, 'Ravi', kai.url());
  await waitFor(() => kai.isVisible('#knock-card'), 30000);
  await quiet(kai);
  await Promise.all([draws(noor, false), draws(mei, false)]);
  await scene('knock', 7, async () => {
    await kai.waitForTimeout(1300);
    await click('#knock-in');
    await waitFor(() => kai.$$eval('#tiles .tile video', (v) => v.length === 4 && v.every((x) => x.videoWidth > 0)), 30000);
  });

  await sitElsewhere();
  await kai.waitForTimeout(600);

  await smallCams();
  await kai.selectOption('#layout-select', 'big');
  await kai.setInputFiles('#file-input', `${dir}/The Night Crossing.mp4`);
  await waitFor(() => kai.$eval('#player', (v) => v.readyState > 2), 25000);
  await waitFor(() => ravi.$eval('#player', (v) => v.readyState > 2), 40000);
  await kai.waitForTimeout(1500);
  await kai.evaluate(() => document.getElementById('player').paused && document.getElementById('mc-play').click());
  await waitFor(() => ravi.$eval('#player', (v) => v.currentTime > 1), 40000);
  await quiet(...people);
  await draws(ravi, false);
  await kai.waitForTimeout(1200);
  const filmAt = (p) => p.evaluate(() => ({ film: document.getElementById('player').currentTime, wall: Date.now() / 1000 }));
  const laptop = await filmAt(kai);
  await scene('film', 8, async () => undefined);
  await scene('react', 8, async () => {
    await chat(noor, 'look at that moon');
    await kai.waitForTimeout(1100);
    await chat(mei, 'wait, who is steering?');
    await kai.waitForTimeout(700);
    for (const p of [noor, mei, ravi]) {
      await p.evaluate(() => [...document.querySelectorAll('.react-btn')].slice(0, 3).forEach((b, i) => setTimeout(() => b.click(), i * 260)));
      await kai.waitForTimeout(350);
    }
    await chat(ravi, 'captain Kai obviously');
    await kai.waitForTimeout(900);
    await tap(noor, 'hand-btn');
  });
  await tap(noor, 'hand-btn');
  // The phone, in the same room at the same moment of the film. Filming both at once is too much for one computer, so
  // it is a second take, lined up by the film's own clock.
  await kai.evaluate((s) => (document.getElementById('player').currentTime = s), Math.max(0, laptop.film - 3));
  await draws(ravi, true);
  await draws(kai, false);
  await waitFor(() => ravi.$eval('#player', (v, s) => !v.paused && v.readyState > 2 && v.currentTime < s, laptop.film - 0.3), 15000, 50);
  const cutPhone = await film(ravi, 'phone', 390, 800, 1.5);
  await waitFor(() => ravi.$eval('#player', (v, s) => v.currentTime > s, laptop.film + 2), 20000);
  const mobile = await filmAt(ravi);
  await ravi.waitForTimeout(7500);
  await cutPhone();
  phoneFrom = mobile.wall - (mobile.film - laptop.film) + (scenes.find((s) => s.name === 'film').from - laptop.wall);
  await draws(ravi, false);
  await draws(kai, true);
  await kai.evaluate(() => document.getElementById('player').pause());
  await kai.waitForTimeout(1200);
  await homeUp();
  await kai.waitForTimeout(900);
  await quiet(kai);
  await kai.evaluate(() => window.tourMove(1180, 660));

  await scene('home', 9, async () => {
    await kai.waitForTimeout(900);
    for (let i = 0; i < 5; i++) {
      await kai.keyboard.press('ArrowRight');
      await kai.waitForTimeout(520);
    }
    for (const scene of ['dawn', 'night']) {
      await glass(kai).evaluate((s) => (GHS.setPref('scene', s), GHS.applyScene()), scene);
      await kai.waitForTimeout(1900);
    }
  });
  await playPool();
  await tap(kai, 'stage-game-close');
  await kai.waitForTimeout(900);
  await tap(kai, 'stage-game-close');
  await kai.waitForTimeout(600);

  await kai.setInputFiles('#file-input', `${dir}/Night Crossing - Harbour Lights.mp3`);
  await kai.waitForTimeout(2600);
  await kai.evaluate(() => document.getElementById('player').paused && document.getElementById('mc-play').click());
  await waitFor(() => kai.evaluate(() => window.opiViz().from === 'music').catch(() => false), 20000);
  await kai.waitForTimeout(3500);
  await quiet(kai);
  await scene('music', 7, async () => undefined);
  await kai.evaluate(() => document.getElementById('player').pause());

  await tap(kai, 'leave-btn');
  await kai.waitForTimeout(700);
  await kai.goto(site);
  await kai.waitForTimeout(800);
  await quiet(kai);
  await scene('views', 10, async () => {
    for (const id of ['isles', 'deep', 'night', 'storm', 'straw', 'map']) {
      await theme(id);
      await kai.waitForTimeout(1600);
    }
  });
  await kai.evaluate(() => localStorage.setItem('opi-theme', 'night'));
}

try {
  if (only) await onlyOne();
  else await everything();
} catch (e) {
  console.log('stopped:', e.message);
  await kai.screenshot({ path: `${out}/error.png` }).catch(() => undefined);
  process.exitCode = 1;
} finally {
  if (!only) writeFileSync(`${out}/scenes.json`, JSON.stringify({ scenes, frames, phoneFrom }));
  else if (scenes.length) {
    const last = JSON.parse(readFileSync(`${out}/scenes.json`, 'utf8'));
    last.frames.retake = frames.retake;
    last.scenes = last.scenes.map((s) => (s.name === only ? { ...scenes[0], tag: 'retake' } : s));
    writeFileSync(`${out}/scenes.json`, JSON.stringify(last));
  }
  await Promise.all(browsers.map((b) => b.close().catch(() => undefined)));
}
for (const s of scenes) console.log(s.name, 'frames a second:', (frames[only ? 'retake' : 'main'].filter((f) => f >= s.from && f <= s.to).length / (s.to - s.from)).toFixed(0));
if (!only) console.log('phone', (frames.phone.filter((f) => f >= phoneFrom && f <= phoneFrom + 8).length / 8).toFixed(0), 'starts', (phoneFrom - frames.phone[0]).toFixed(2), 'after its first frame');
