// Desktop app workspaces: save what is open, move a window away, open the workspace, the window comes back.
// Uses a small Chrome window with its own profile that this test starts and closes. Links are recorded, not opened.
import { _electron as electron } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeChecker, sleep, waitFor } from './helpers.mjs';

const { check, state } = makeChecker();
const EXE = new URL('../desktop/node_modules/electron/dist/electron.exe', import.meta.url).pathname.replace(/^\//, '');
const APP = new URL('../desktop', import.meta.url).pathname.replace(/^\//, '');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const data = mkdtempSync(join(process.env.OPI_TMP || 'E:/imp/scratch/watch-party', 'ws-data-'));
void tmpdir;

const page = 'data:text/html,<title>OPI workspace test</title><body style="background:%23223">test window</body>';
const testWin = spawn(CHROME, [`--user-data-dir=${join(data, 'chrome')}`, '--no-first-run', '--no-default-browser-check', '--window-position=140,120', '--window-size=520,360', `--app=${page}`], { stdio: 'ignore' });
const app = await electron.launch({
  executablePath: EXE,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', APP],
  env: { ...process.env, OPI_WORKSPACE_DRY: '1', OPI_POINTER_DRY: '1', OPI_USER_DATA: data },
  timeout: 45000,
});
try {
  const win = await app.firstWindow();
  await win.evaluate(() => localStorage.setItem('opi-test', 'ws'));
  await win.reload();
  await win.waitForFunction(() => window.opiWorkspaces, null, { timeout: 20000 });
  const ws = (fn, ...a) => win.evaluate(([f, args]) => window.opiApp.workspaces[f](...args), [fn, a]);
  const mine = async () => (await ws('windows')).find((w) => w.title === 'OPI workspace test');
  await waitFor(async () => !!(await mine()), 15000);
  const before = await mine();
  check('it sees the open test window and where it sits', !!before && before.rect.w > 300, JSON.stringify(before?.rect));
  check('the empty list says how to start', (await win.textContent('#ws-list')).includes('No workspaces yet'));

  await win.fill('#ws-name', 'Test desk');
  await win.click('#ws-form button[type=submit]');
  await waitFor(async () => (await ws('list')).list.length === 1, 8000);
  const saved = (await ws('list')).list[0];
  const item = saved.items.find((i) => i.title === 'OPI workspace test');
  check('saving keeps every open app, with the test window in it', saved.name === 'Test desk' && !!item && /chrome\.exe$/i.test(item.target), `${saved.items.length} items`);
  check('the new workspace shows in the panel, opened for editing', (await win.textContent('#ws-list')).includes('Test desk') && (await win.$('.ws-add input')) !== null);

  // Keep only the test window, and add a link through the panel.
  await ws('setItems', saved.id, [item]);
  await win.evaluate(() => window.opiWorkspaces.refresh());
  await win.fill('.ws-add input', 'example.com/notes');
  await win.click('.ws-add button[type=submit]');
  await waitFor(async () => (await ws('list')).list[0].items.length === 2, 5000);
  const items = (await ws('list')).list[0].items;
  check('a typed site becomes a link', items[1].type === 'url' && items[1].target === 'https://example.com/notes');

  // Move and shrink the test window; opening the workspace must put it back.
  await ws('testMove', 'OPI workspace test', { x: 640, y: 420, w: 400, h: 300 });
  await waitFor(async () => (await mine())?.rect.x > 500, 8000);
  check('the test window was moved away', (await mine()).rect.x > 500);
  const r = await ws('open', saved.id);
  const after = await mine();
  check(`opening puts the window back (${after?.rect.x},${after?.rect.y} ${after?.rect.w}x${after?.rect.h})`, !!after && Math.abs(after.rect.x - item.rect.x) <= 2 && Math.abs(after.rect.w - item.rect.w) <= 2);
  check('opening reports what it did', r.placed >= 1 && r.launched.some((l) => l === 'url https://example.com/notes'), JSON.stringify(r));
  const said = await win.evaluate(() => window.opiWorkspaces.openByName('test'));
  check('it can be opened by part of its name', said.startsWith('Opened Test desk'), said);
  check('an unknown name lists the saved ones', (await win.evaluate(() => window.opiWorkspaces.openByName('gym'))).includes('Saved ones: Test desk'));
} catch (err) {
  check('test ran to the end', false, String(err?.stack || err));
} finally {
  await app.close();
  spawn('taskkill', ['/PID', String(testWin.pid), '/T', '/F'], { stdio: 'ignore' });
  await sleep(300);
  rmSync(data, { recursive: true, force: true });
  console.log(`${state.passed}/${state.passed + state.failed} passed`);
  process.exit(state.failed ? 1 : 0);
}
