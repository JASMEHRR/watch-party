// The OnePieceIt Camera FX browser extension, loaded into Chromium, on a page that locks scripts down the way Meet
// does. The camera the page gets must be the effect picture, effects and hand signs must load inside the extension,
// the shortcut message must vanish and bring back, the popup must save settings, and stopping must free the camera.
// Build first: node extension/build.mjs --test.  Usage: node tests/extension.mjs
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { makeChecker, waitFor, sleep } from './helpers.mjs';

const ext = resolve('extension/build');
if (!existsSync(join(ext, 'manifest.json'))) throw new Error('Build the extension first: node extension/build.mjs --test');
// Chrome loads the unpacked extension through its developer protocol (it no longer takes it on the command line).
const chrome = process.env.OPI_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const { check, state } = makeChecker();

// A call-like page with a strict content security policy: only its own scripts, no eval, no outside connections.
const CSP = "default-src 'self'; script-src 'self'; connect-src 'self'; worker-src 'self'; img-src 'self'; media-src 'self' blob: mediastream:";
const server = createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': CSP });
  res.end('<!doctype html><title>Call</title><video id="v" autoplay muted playsinline width="320"></video>');
}).listen(4321);

const profile = mkdtempSync('E:/imp/scratch/watch-party/ext-profile-');
const ctx = await chromium.launchPersistentContext(profile, {
  executablePath: chrome,
  headless: true,
  ignoreDefaultArgs: ['--disable-extensions'],
  args: ['--enable-unsafe-extension-debugging', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
{
  const cdp = await ctx.browser().newBrowserCDPSession();
  await cdp.send('Extensions.loadUnpacked', { path: ext });
}
const fxState = (p) => p.evaluate(() => ({ ...document.documentElement.dataset }));

try {
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker', { timeout: 15000 }));
  const extId = new URL(sw.url()).host;
  check('the extension loads', !!extId, extId);
  const send = (msg) =>
    sw.evaluate(async (m) => {
      // Without the tabs permission the extension cannot see addresses: try each tab, the call tab answers.
      for (const t of await chrome.tabs.query({})) {
        try {
          const r = await chrome.tabs.sendMessage(t.id, m);
          if (m.type !== 'state' || r) return r ?? true;
        } catch {
          // Not a page the extension runs on.
        }
      }
      return null;
    }, msg);

  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://localhost:4321/');
  check('the page is marked as running the effects', !!(await waitFor(() => fxState(page).then((d) => d.opiFx === 'on'), 10000)));

  const t0 = Date.now();
  const cam = await page.evaluate(async () => {
    const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    window.callStream = s;
    const t = s.getVideoTracks()[0];
    document.getElementById('v').srcObject = s;
    return { label: t.label, effect: !!t.canvas, audio: s.getAudioTracks().length, settings: t.getSettings() };
  });
  check('the call gets the effect picture as its camera', cam.effect, JSON.stringify(cam));
  check('it keeps the real camera name and details', cam.label.length > 0 && !!cam.settings.deviceId, cam.label);
  check('the microphone still comes through', cam.audio === 1);
  check('effects load inside the extension despite the page rules (camera ready in under 15 s)', Date.now() - t0 < 15000, `${Date.now() - t0} ms`);
  const frames = async () =>
    page.evaluate(() => {
      const v = document.getElementById('v');
      const c = document.createElement('canvas');
      c.width = 32;
      c.height = 18;
      c.getContext('2d').drawImage(v, 0, 0, 32, 18);
      return { w: v.videoWidth, sum: c.getContext('2d').getImageData(0, 0, 32, 18).data.reduce((a, b) => a + b, 0) };
    });
  await sleep(1500);
  const f1 = await frames();
  await sleep(1200);
  const f2 = await frames();
  check('the picture is moving (the camera passes through)', f1.w > 0 && f1.sum !== f2.sum, `${f1.w}px ${f1.sum} -> ${f2.sum}`);
  check('hand signs are watching (Three signs, three effects by default)', !!(await waitFor(() => fxState(page).then((d) => d.opiFxHands === 'on'), 20000)));

  await send({ type: 'toggle' });
  check('the shortcut message vanishes you', !!(await waitFor(() => fxState(page).then((d) => d.opiFxState === 'gone'), 10000)), JSON.stringify(await fxState(page)));
  const st = await send({ type: 'state' });
  check('the popup can read the state of the tab', st?.cameras === 1 && st.gone === true, JSON.stringify(st));
  await send({ type: 'toggle' });
  check('and brings you back', !!(await waitFor(() => fxState(page).then((d) => d.opiFxState === 'here'), 10000)));

  // Afterimage (Alt+Shift+2) needs Pro: refused without it, on with it. The stored Pro entry here is a test value.
  await send({ type: 'afterimage' });
  await sleep(800);
  check('Afterimage stays off without Pro', (await send({ type: 'state' }))?.trail === false);
  await sw.evaluate(async () => {
    const { opiFx } = await chrome.storage.local.get('opiFx');
    await chrome.storage.local.set({ opiFx: { ...(opiFx ?? {}), pro: { code: 'TESTTESTTEST', until: null } } });
  });
  await sleep(500);
  await send({ type: 'afterimage' });
  check('Alt+Shift+2 switches Afterimage on with Pro', !!(await waitFor(() => send({ type: 'state' }).then((x) => x?.trail === true), 8000)));
  await send({ type: 'afterimage' });
  check('and off again', !!(await waitFor(() => send({ type: 'state' }).then((x) => x?.trail === false), 8000)));
  await send({ type: 'figure' });
  check('Alt+Shift+3 switches the hand figure on with Pro', !!(await waitFor(() => send({ type: 'state' }).then((x) => x?.figure === true), 8000)));
  await send({ type: 'figure' });
  check('and off again', !!(await waitFor(() => send({ type: 'state' }).then((x) => x?.figure === false), 8000)));
  await sw.evaluate(async () => {
    const { opiFx } = await chrome.storage.local.get('opiFx');
    await chrome.storage.local.set({ opiFx: { ...opiFx, pro: null } });
  });

  // The popup.
  const pop = await ctx.newPage();
  await pop.setViewportSize({ width: 340, height: 1100 });
  await pop.goto(`chrome-extension://${extId}/popup.html`);
  await pop.waitForSelector('#grid button');
  check('the popup lists the 13 effects', (await pop.$$eval('#grid button', (b) => b.length)) === 13);
  check('7 of them show Pro without a code', (await pop.$$eval('#grid button.locked', (b) => b.length)) === 7);
  check('Three signs, three effects is the hand sign', (await pop.$eval('#hand', (e) => e.value)) === 'Combo');
  await pop.screenshot({ path: 'E:/imp/scratch/watch-party/ext-popup.png', fullPage: true });
  await pop.click('#grid button[data-fx="glitch"]');
  check('a Pro effect asks for a code', (await pop.$eval('#pro-note', (e) => e.textContent)).includes('part of Pro'));
  await pop.fill('#code', 'not a code');
  await pop.click('#unlock');
  check('a wrong code is turned down', (await pop.$eval('#pro-note', (e) => e.textContent)).includes('does not look like a code'));
  await pop.click('#grid button[data-fx="dust"]');
  await pop.click('#on');
  const saved = await sw.evaluate(() => chrome.storage.local.get('opiFx'));
  check('the popup saves the choices', saved.opiFx?.effect === 'dust' && saved.opiFx.on === false, JSON.stringify(saved.opiFx));
  await pop.close();

  // Off: a new camera start gets the plain camera.
  await waitFor(() => fxState(page).then((d) => d.opiFx === 'off'), 5000);
  const plain = await page.evaluate(async () => {
    const s = await navigator.mediaDevices.getUserMedia({ video: true });
    const t = s.getVideoTracks()[0];
    const r = !!t.canvas;
    t.stop();
    return r;
  });
  check('with effects off, a new camera start is the plain camera', plain === false);

  // Stopping the call's camera ends the effect and frees the camera.
  await page.evaluate(() => window.callStream.getTracks().forEach((t) => t.stop()));
  check('stopping the camera ends the effect', !!(await waitFor(() => fxState(page).then((d) => d.opiFxState === 'none'), 5000)));
  check('and removes the hidden videos', (await page.$$eval('video[id^="opi-fx-"]', (v) => v.length)) === 0);
  // The model runtime prints its own start-up notes as errors.
  const bad = errors.filter((e) => !/favicon|^INFO:|^W\d{4} /i.test(e));
  check('no errors on the page', bad.length === 0, bad.slice(0, 3).join(' | '));
} catch (e) {
  console.log('FAIL (error)', e.message);
  state.failed++;
} finally {
  console.log(`${state.passed}/${state.passed + state.failed} passed`);
  await ctx.close();
  server.close();
  rmSync(profile, { recursive: true, force: true });
  process.exit(state.failed ? 1 : 0);
}
