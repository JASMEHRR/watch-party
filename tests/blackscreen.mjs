// Slow sender + movie whose index is at the end of the file.
// A friend joining mid-movie should see the right frame quickly, not a black screen.
// Usage: node tests/blackscreen.mjs <siteUrl> <videoPath> [delayMs]
import { chromium } from 'playwright-core';
import { steadyControls } from './helpers.mjs';

const [siteUrl, videoPath, delay = '600'] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
});
let failed = 0;
try {
  const mk = async (label) => {
    const ctx = await browser.newContext({ permissions: ['camera', 'microphone'] });
    await steadyControls(ctx);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log(`[${label} pageerror] ${e.message}`));
    p.on('console', (m) => {
      if (m.type() === 'error' && !/chaima|fundstr|WebSocket/.test(m.text())) console.log(`[${label}] ${m.text()}`);
    });
    return p;
  };
  const host = await mk('host');
  await host.goto(siteUrl);
  await host.evaluate((d) => localStorage.setItem('wp-debug-piece-delay', d), delay);
  await host.fill('#name-input', 'Host');
  await host.click('#lobby-btn');
  await host.waitForFunction(() => document.querySelector('#status').textContent.includes('you are the captain'));
  await host.setInputFiles('#file-input', videoPath);
  await host.waitForFunction(() => document.querySelector('#player').readyState >= 2);
  await host.$eval('#player', (v) => (v.currentTime = 180));
  await sleep(1500);

  const friend = await mk('friend');
  await friend.goto(host.url());
  await friend.fill('#name-input', 'Friend');
  const t0 = Date.now();
  await friend.click('#lobby-btn');
  let shown = null;
  for (let i = 0; i < 120 && !shown; i++) {
    await sleep(500);
    const s = await friend.evaluate(() => {
      const v = document.querySelector('#player');
      return { rs: v.readyState, t: v.currentTime, sub: document.querySelector('#movie-sub')?.textContent, err: v.error?.code ?? null };
    });
    if (i % 4 === 0) console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`, JSON.stringify(s));
    if (s.rs >= 2 && Math.abs(s.t - 180) < 1.5) shown = { secs: (Date.now() - t0) / 1000, ...s };
  }
  const ok = !!shown && shown.secs < 30;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  friend shows the paused frame at 3:00`, shown ? `after ${shown.secs.toFixed(1)} s (${shown.sub})` : 'never');
} catch (e) {
  console.error(e);
  failed++;
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
