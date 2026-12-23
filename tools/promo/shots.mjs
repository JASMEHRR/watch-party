// Pictures of the real site for the landing page, with the drawn cast on the cameras.
// node tools/promo/shots.mjs <footageDir> <outDir> [siteUrl]
import { launch, person, waitFor } from '../../tests/helpers.mjs';
import { mkdirSync } from 'fs';
import { ourWords } from './words.mjs';
const [dir, out, site = 'http://localhost:4173/'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const names = ['Kai', 'Noor', 'Mei', 'Ravi'];
const browsers = await Promise.all(names.map((_, i) => launch([`--use-file-for-fake-video-capture=${dir}/cam${i}.mjpeg`, '--mute-audio'])));
const size = [{ width: 1440, height: 860 }, { width: 1000, height: 640 }, { width: 1000, height: 640 }, { width: 390, height: 800 }];
const init = () => { localStorage.setItem('wp-theme', 'voyage'); };
const people = await Promise.all(names.map((n, i) => person(browsers[i], n, { viewport: size[i], init })));
const [kai, ...rest] = people;
const enter = async (p, name, url) => {
  await p.goto(url);
  await p.fill('#name-input', name);
  if (p === kai) await p.fill('#room-name-input', 'Friday film night');
  await p.uncheck('#mic-check');
  await p.click('#lobby-btn');
  await p.waitForSelector('#app:not([hidden])');
};
const shot = (p, name) => p.screenshot({ path: `${out}/${name}.png` });
const quiet = (p) => p.evaluate(() => document.getElementById('toasts')?.replaceChildren());
try {
  await enter(kai, 'Kai', site);
  await waitFor(() => kai.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  await Promise.all(rest.map((p, i) => enter(p, names[i + 1], kai.url())));
  await waitFor(() => kai.$$eval('#tiles .tile video', (v) => v.length === 4 && v.every((x) => x.videoWidth > 0)), 45000);
  await kai.waitForTimeout(1500);

  // Cameras only, with a hand up
  await kai.selectOption('#layout-select', 'meet');
  await rest[1].evaluate(() => document.getElementById('hand-btn')?.click());
  await kai.waitForTimeout(1800);
  await quiet(kai);
  await shot(kai, 'cameras');
  await rest[1].evaluate(() => document.getElementById('hand-btn')?.click());

  // Film night
  await kai.selectOption('#layout-select', 'big');
  await kai.setInputFiles('#file-input', `${dir}/The Night Crossing.mp4`);
  await waitFor(() => kai.$eval('#player', (v) => v.readyState > 2), 25000);
  await kai.evaluate(() => document.getElementById('mc-play').click());
  await waitFor(() => rest[2].$eval('#player', (v) => v.currentTime > 9), 40000);
  for (const [p, t] of [[rest[0], 'look at that moon'], [rest[1], 'wait, who is steering?'], [rest[2], 'captain Kai obviously']]) {
    await p.evaluate((text) => {
      const box = document.getElementById('mini-chat-input');
      box.value = text;
      document.getElementById('mini-chat-form').requestSubmit();
    }, t);
    await kai.waitForTimeout(250);
  }
  await kai.waitForTimeout(900);
  await quiet(kai);
  await shot(kai, 'film');
  await rest[2].waitForTimeout(1500);
  await quiet(rest[2]);
  await shot(rest[2], 'phone');
  await kai.evaluate(() => document.getElementById('mc-play').click());

  // The TV home
  await kai.waitForTimeout(500);
  await kai.evaluate(() => document.getElementById('home-btn').click());
  await waitFor(() => kai.isVisible('#tv-home'), 8000);
  await waitFor(() => kai.frames().find((f) => f.url().includes('/glass/'))?.evaluate(() => !!window.GHR).catch(() => false), 15000);
  await kai.waitForTimeout(1500);
  await quiet(kai);
  await shot(kai, 'tvhome');
  await kai.click('#stage-game-close');

  // Pool on the big screen
  await kai.waitForTimeout(600);
  await kai.evaluate(() => document.getElementById('games-btn').click());
  await kai.click('.game-card[data-game="pool.html"]');
  const pool = (p) => p.frames().find((f) => f.url().includes('pool.html'));
  await waitFor(() => pool(kai)?.locator('#vs-room').isVisible(), 15000);
  await pool(kai).locator('#vs-room').click();
  await waitFor(() => pool(rest[0])?.locator('#join-room').isVisible(), 15000);
  await pool(rest[0]).locator('#join-room').click();
  await waitFor(() => pool(kai).evaluate(() => window.opiPool.state()?.mode === 'room'), 15000);
  await pool(kai).evaluate(() => window.opiPool.shoot(0.004, 1));
  await waitFor(() => pool(kai).evaluate(() => window.opiPool.state().phase === 'aim'), 20000, 200);
  await kai.waitForTimeout(700);
  await quiet(kai);
  await shot(kai, 'pool');
  await kai.click('#stage-game-close');

  // Visualizer with a song
  await ourWords(kai);
  await kai.setInputFiles('#file-input', `${dir}/Night Crossing - Harbour Lights.mp3`);
  await kai.waitForTimeout(2500);
  await kai.evaluate(() => { const v = document.getElementById('player'); if (v.paused) document.getElementById('mc-play').click(); });
  await kai.evaluate(() => document.getElementById('viz-btn').click());
  await waitFor(() => kai.evaluate(() => window.opiViz().from === 'music'), 20000);
  await kai.waitForTimeout(6000);
  await quiet(kai);
  await shot(kai, 'visualizer');
  console.log('done');
} catch (e) {
  console.log('stopped:', e.message);
  await shot(kai, 'error').catch(() => {});
} finally {
  await Promise.all(browsers.map((b) => b.close()));
}
