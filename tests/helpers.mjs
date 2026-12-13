// Shared helpers for the OnePieceIt browser tests (Chrome through playwright-core).
import { chromium } from 'playwright-core';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Polls fn until it returns something truthy, or gives null after ms. */
export async function waitFor(fn, ms = 20000, every = 250) {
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

export function makeChecker() {
  const state = { passed: 0, failed: 0 };
  const check = (name, ok, note = '') => {
    if (ok) state.passed++;
    else state.failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
  };
  return { check, state };
}

export async function launch(extraArgs = [], headless = true) {
  return chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless,
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
      '--auto-select-desktop-capture-source=Entire screen',
      ...extraArgs,
    ],
  });
}

/** A new person in their own browser profile. init runs before the page's own scripts. */
export async function person(browser, label, { viewport = { width: 1280, height: 800 }, init } = {}) {
  const ctx = await browser.newContext({ viewport, permissions: ['camera', 'microphone'] });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[${label} pageerror] ${e.message}`));
  return page;
}

export async function join(page, name, url, { cam = true, mic = true } = {}) {
  await page.goto(url);
  await page.fill('#name-input', name);
  if (!cam) await page.uncheck('#cam-check');
  if (!mic) await page.uncheck('#mic-check');
  await page.click('#lobby-btn');
  await page.waitForSelector('#app:not([hidden])');
}

/** The video element of someone's tile in the crew panel, found by the name on it. */
export function tileVideoState(page, name) {
  return page.$$eval(
    '.tile',
    (tiles, who) => {
      const t = tiles.find((x) => x.querySelector('.label')?.textContent.includes(who));
      const v = t?.querySelector('video');
      return v ? { shown: !v.hidden, w: v.videoWidth, h: v.videoHeight, ready: v.readyState } : null;
    },
    name,
  );
}
