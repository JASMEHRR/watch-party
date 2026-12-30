// Shared helpers for the OnePieceIt browser tests (Chrome through playwright-core).
import { existsSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

/** The code reserved for tests in private/pro-codes.csv (note "test"), or null when there is none. */
export function testProCode() {
  const file = new URL('../private/pro-codes.csv', import.meta.url);
  if (!existsSync(file)) return null;
  const row = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .find((l) => /,test,/.test(l) && /,active\s*$/.test(l));
  return row ? row.split(',')[0] : null;
}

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

/** Saves the test code in a browser profile before any page loads, as if it was typed in and claimed by a signed-in account. */
export async function givePro(ctx) {
  const code = testProCode();
  if (!code) throw new Error('No test Pro code. Make one: node tools/pro-codes.mjs new 1 --lifetime --note test');
  await ctx.addInitScript((body) => {
    // These also run in frames from other sites, some of which have no storage
    try { localStorage.length; } catch { return; }
    if (!localStorage.getItem('opi-pro')) localStorage.setItem('opi-pro', JSON.stringify({ code: body, since: Date.now(), terms: {} }));
    // With Google sign-in on, a code counts once an account claimed it; the site stores that here after sign-in.
    if (!localStorage.getItem('opi-pro-claimed')) localStorage.setItem('opi-pro-claimed', JSON.stringify(body));
  }, code.replace(/^OPI-/, '').replace(/-/g, ''));
  await noGoogleSignIn(ctx);
}

/** Someone who has been here before: no front page and no first-time walkthrough. */
export const knownVisitor = (ctx) =>
  ctx.addInitScript(() => { try { localStorage.setItem('opi-been', '1'); localStorage.setItem('opi-tour-seen', '1'); } catch {} });

/** A new person in their own browser profile. init runs before the page's own scripts. */
/**
 * Movie options sit in a panel that opens from the call bar. Like a person would, open it before
 * clicking, picking or ticking anything inside it.
 */
function openMovieMenuFirst(page) {
  if (page.__movieMenu) return;
  page.__movieMenu = true;
  for (const m of ['click', 'selectOption', 'check', 'uncheck', 'fill']) {
    const orig = page[m].bind(page);
    page[m] = async (sel, ...rest) => {
      if (typeof sel === 'string') {
        await page
          .evaluate((s) => {
            const el = document.querySelector(s);
            const panel = el?.closest('#moviebar');
            if (panel && !panel.classList.contains('open') && !el.closest('#movie-menu-btn')) document.getElementById('movie-menu-btn')?.click();
            // Layout sits in Settings and share, pop out, hand and record sit under More: open the menu first.
            const menu = el?.closest('#settings:not([open]), #more-menu:not([open])');
            if (menu && el !== menu.querySelector('summary')) menu.open = true;
          }, sel)
          .catch(() => {});
      }
      return orig(sel, ...rest);
    };
  }
}

/** Controls that slide away when idle would hide buttons from tests that click without moving first. */
export async function steadyControls(ctx) {
  ctx.on('page', openMovieMenuFirst);
  await ctx.addInitScript(() => { try { localStorage.getItem('opi-autohide') || localStorage.setItem('opi-autohide', 'off'); } catch {} });
  // Older tests measure sync on their own; pausing while someone loads is covered by tests/trouble.mjs.
  await ctx.addInitScript(() => { try { localStorage.getItem('opi-pause-trouble') || localStorage.setItem('opi-pause-trouble', 'off'); } catch {} });
}

/**
 * Test browsers cannot sign in to Google, so the sign-in code is kept from loading. The site then treats
 * Google as unreachable, and an already claimed code keeps working, exactly as it does offline.
 */
export async function noGoogleSignIn(ctx) {
  await ctx.route('**/assets/index.esm-*.js', async (route) => {
    try {
      const res = await route.fetch();
      const body = await res.text();
      if (/firebase/i.test(body)) return await route.abort();
      return await route.fulfill({ response: res, body });
    } catch {
      // The browser closed while this was loading; nothing to answer.
    }
  });
}

export async function person(browser, label, { viewport = { width: 1280, height: 800 }, init, pro = true, autohide = false, trial = false, realTabs = false, tour = false, landing = false } = {}) {
  const ctx = await browser.newContext({ viewport, permissions: ['camera', 'microphone'] });
  // Test people have used up their free trial unless a test says trial: true (tests/trial.mjs), so pro: false means no Pro.
  if (!trial) await ctx.addInitScript(() => { try { if (!localStorage.getItem('opi-trial')) localStorage.setItem('opi-trial', JSON.stringify({ start: 1 })); } catch {} });
  // The front page is for first visits; tests/landing.mjs covers it.
  if (!landing) await ctx.addInitScript(() => { try { localStorage.setItem('opi-been', '1'); } catch {} });
  // The walkthrough opens by itself in someone's first room; tests/tour.mjs covers it.
  if (!tour) await ctx.addInitScript(() => { try { localStorage.setItem('opi-tour-seen', '1'); } catch {} });
  // Most tests use Pro features, so people get the test code unless a test says pro: false.
  if (pro) await givePro(ctx);
  // Controls that slide away during play would hide buttons from older tests; tests/cinema.mjs turns it on.
  if (!autohide) await steadyControls(ctx);
  else ctx.on('page', openMovieMenuFirst);
  // Settings now show one section at a time; older tests reach controls in any section, so test browsers show them all.
  if (!realTabs) await ctx.addInitScript(() => {
    const add = () => {
      const st = document.createElement('style');
      st.textContent = '.settings-sec[hidden]{display:grid !important}';
      document.head.append(st);
    };
    if (document.head) add();
    else document.addEventListener('DOMContentLoaded', add);
  });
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

/** Opens the People panel (bottom corner) if it is closed, so its buttons can be clicked. */
export async function openPeople(page) {
  const open = await page.evaluate(() => document.getElementById('app').classList.contains('people-open'));
  if (!open) await page.click('#people-fab');
  await page.waitForFunction(() => getComputedStyle(document.getElementById('people-panel')).visibility === 'visible');
}

/** The cameras fill the main screen while nothing plays; this opens the card to add a movie over them. */
export async function openAdd(page) {
  await page.waitForFunction(() => !document.getElementById('empty').hidden || !document.getElementById('call-add').hidden, null, { timeout: 15000 });
  // On a phone the button sits under More; its own click works from there too
  if (!(await page.isVisible('#add-card'))) await page.$eval('#call-add', (b) => b.click());
}
