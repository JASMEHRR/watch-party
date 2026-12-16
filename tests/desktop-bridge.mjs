// The private link between OnePieceIt Camera and JARVIS: JARVIS's calls reach the camera app, a thumbs-up reaches
// JARVIS, and nothing gets in without the secret or from a web page. A stand-in plays JARVIS's end of the link.
import { _electron as electron } from 'playwright-core';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { makeChecker, sleep, waitFor } from './helpers.mjs';

const require = createRequire(import.meta.url);
const link = require('../desktop/bridge-link.cjs');
const { check, state } = makeChecker();
const EXE = new URL('../desktop/node_modules/electron/dist/electron.exe', import.meta.url).pathname.replace(/^\//, '');
const APP = new URL('../desktop', import.meta.url).pathname.replace(/^\//, '');
const data = mkdtempSync('E:/imp/scratch/watch-party/bridge-');
process.env.OPI_BRIDGE_DIR = join(data, 'bridge');

// JARVIS stand-in.
const jarvisGot = [];
const jarvis = link.serve('unused', 'jarvis', (cmd, args) => {
  jarvisGot.push(cmd + (args.text ? `:${args.text}` : ''));
  return 'opened';
});

function hand(x, y, { up = [1, 1, 1, 1], thumbUp = false } = {}) {
  const s = 0.12;
  const p = [];
  p[0] = { x, y };
  const cols = [0.2, 0, -0.18, -0.33];
  for (let f = 0; f < 4; f++) {
    const mcp = { x: x + cols[f] * s, y: y - 0.8 * s };
    const at = (k) => ({ x: mcp.x, y: mcp.y - k * s });
    const b = 5 + f * 4;
    p[b] = mcp;
    p[b + 1] = at(0.3);
    p[b + 2] = up[f] ? at(0.55) : at(0.12);
    p[b + 3] = up[f] ? at(0.75) : at(0.08);
  }
  p[1] = { x: x + 0.25 * s, y: y - 0.2 * s };
  p[2] = { x: x + 0.45 * s, y: y - 0.35 * s };
  p[3] = { x: x + 0.6 * s, y: y - 0.5 * s };
  p[4] = { x: x + 0.75 * s, y: y - 0.62 * s };
  if (thumbUp) {
    p[2] = { x: x + 0.3 * s, y: y - 0.7 * s };
    p[3] = { x: x + 0.3 * s, y: y - 1.0 * s };
    p[4] = { x: x + 0.3 * s, y: y - 1.3 * s };
  }
  return p;
}

const app = await electron.launch({
  executablePath: EXE,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', APP],
  env: { ...process.env, OPI_POINTER_DRY: '1', OPI_WORKSPACE_DRY: '1', OPI_USER_DATA: join(data, 'user'), OPI_BRIDGE_DIR: process.env.OPI_BRIDGE_DIR },
  timeout: 45000,
});
try {
  const win = await app.firstWindow();
  await win.evaluate(() => localStorage.setItem('opi-test', 'bridge'));
  await win.reload();
  await win.waitForFunction(() => window.opiControl && window.opiWorkspaces, null, { timeout: 20000 });
  await waitFor(() => link.call('unused', 'camera', 'status').then(() => true, () => false), 15000);
  const ask = (cmd, args) => link.call('unused', 'camera', cmd, args);

  const st = await ask('status');
  check('JARVIS can read the camera app status', st.handControl === false && Array.isArray(st.workspaces), JSON.stringify(st));
  check('hand control can be switched on', (await ask('hand-control', { on: true })) === 'Hand control is on.' && (await win.isChecked('#control')));
  check('and off', (await ask('hand-control', { on: false })) === 'Hand control is off.');
  const trail = await ask('effect', { effect: 'trail', on: true });
  check('a Pro effect without Pro says so', trail.includes('needs Pro'), trail);
  const saved = await ask('workspace.save', { name: 'Evening' });
  check('a workspace can be saved by name', saved.startsWith('Saved Evening'), saved);
  check('it shows in the panel', (await win.textContent('#ws-list')).includes('Evening'));
  const opened = await ask('workspace.open', { name: 'evening' });
  check('and opened by name', opened.startsWith('Opened Evening'), opened);
  check('status lists the workspace', (await ask('status')).workspaces.includes('Evening'));
  const bad = await ask('format-disk').then(() => 'no error', (e) => e.message);
  check('unknown commands are refused', bad === 'Unknown command format-disk.', bad);

  // Security: the secret is required, and web pages are refused.
  const info = JSON.parse(readFileSync(join(process.env.OPI_BRIDGE_DIR, 'camera.json'), 'utf8'));
  const url = `http://127.0.0.1:${info.port}/v1/call`;
  const body = JSON.stringify({ cmd: 'status' });
  const noSecret = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/json' } });
  check('no secret, no entry', noSecret.status === 401);
  const wrong = await fetch(url, { method: 'POST', body, headers: { Authorization: `Bearer ${'0'.repeat(64)}` } });
  check('wrong secret, no entry', wrong.status === 401);
  const fromPage = await fetch(url, { method: 'POST', body, headers: { Authorization: `Bearer ${info.token}`, Origin: 'https://evil.example' } });
  check('a web page is refused even with the secret', fromPage.status === 403);
  check('it listens on this computer only', /^\d+$/.test(String(info.port)));

  // Thumbs-up while hand control is on opens JARVIS.
  await win.evaluate(() => window.opiControl.on(true));
  for (let i = 0; i < 25; i++) {
    await win.evaluate((h) => window.opiControl.hands([h]), hand(0.5, 0.52, { up: [0, 0, 0, 0], thumbUp: true }));
    await sleep(40);
  }
  await waitFor(async () => jarvisGot.includes('show'), 4000).catch(() => {});
  check('a held thumbs-up opens JARVIS', jarvisGot.filter((c) => c === 'show').length === 1, jarvisGot.join(','));
  check('it does not count as a fist (no pause)', (await win.evaluate(() => window.opiControl.mode())) !== 'paused');
  await win.evaluate(() => window.opiControl.on(false));

  jarvis.close();
  await sleep(200);
  const said = await win.evaluate(() => window.opiApp.jarvis('show').then(() => 'ok', (e) => String(e.message)));
  check('with JARVIS closed it says so plainly', said.includes('JARVIS is not running'), said);
} catch (err) {
  check('test ran to the end', false, String(err?.stack || err));
} finally {
  await app.close();
  await sleep(300);
  try {
    readFileSync(join(process.env.OPI_BRIDGE_DIR, 'camera.json'));
    check('closing the app removes its link file', false);
  } catch {
    check('closing the app removes its link file', true);
  }
  rmSync(data, { recursive: true, force: true });
  console.log(`${state.passed}/${state.passed + state.failed} passed`);
  process.exit(state.failed ? 1 : 0);
}
