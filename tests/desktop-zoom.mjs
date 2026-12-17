// The Zoom camera through OBS: the clean output window opens with the effect picture in it, the right title for OBS
// to find, the button and JARVIS's command switch it, and it cannot be minimised. OBS itself is not started
// (OPI_OBS_DRY); a stand-in OBS folder makes the app think it is installed.
import { _electron as electron } from 'playwright-core';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeChecker, sleep, waitFor } from './helpers.mjs';

const require = createRequire(import.meta.url);
const link = require('../desktop/bridge-link.cjs');
const { check, state } = makeChecker();
const EXE = new URL('../desktop/node_modules/electron/dist/electron.exe', import.meta.url).pathname.replace(/^\//, '');
const APP = new URL('../desktop', import.meta.url).pathname.replace(/^\//, '');
const data = mkdtempSync('E:/imp/scratch/watch-party/zoom-');
const obsDir = join(data, 'obs');
mkdirSync(join(obsDir, 'bin', '64bit'), { recursive: true });
writeFileSync(join(obsDir, 'bin', '64bit', 'obs64.exe'), '');
process.env.OPI_BRIDGE_DIR = join(data, 'bridge');

const app = await electron.launch({
  executablePath: EXE,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', APP],
  env: { ...process.env, OPI_POINTER_DRY: '1', OPI_WORKSPACE_DRY: '1', OPI_OBS_DRY: '1', OPI_OBS_DIR: obsDir, OPI_USER_DATA: join(data, 'user'), OPI_BRIDGE_DIR: process.env.OPI_BRIDGE_DIR },
  timeout: 45000,
});
try {
  const win = await app.firstWindow();
  await win.evaluate(() => localStorage.setItem('opi-test', 'zoom'));
  await win.reload();
  await win.waitForFunction(() => window.opiZoom, null, { timeout: 20000 });
  await sleep(5000);
  check('the button is ready when OBS is found', !(await win.isDisabled('#zoom-start')) && (await win.textContent('#zoom-state')) === 'Off', await win.textContent('#zoom-state'));
  await win.click('#zoom-start');
  await waitFor(async () => app.windows().length === 2, 5000).catch(() => {});
  check('Start opens the output window', app.windows().length === 2);
  const titles = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => ({ t: w.getTitle(), m: w.isMinimizable() })));
  const out = titles.find((w) => w.t === 'OnePieceIt Camera Output');
  check('its title is the one OBS looks for', !!out, JSON.stringify(titles));
  const scene = join(obsDir, 'config', 'obs-studio', 'basic', 'scenes', 'OnePieceIt.json');
  check('OBS is set up: settings kept next to OBS, not on C', existsSync(join(obsDir, 'portable_mode.txt')) && existsSync(join(obsDir, 'config', 'obs-studio', 'basic', 'profiles', 'OnePieceIt', 'basic.ini')));
  check('the OBS scene captures that exact window', existsSync(scene) && JSON.parse(readFileSync(scene, 'utf8')).sources[1].settings.window === 'OnePieceIt Camera Output:Chrome_WidgetWin_1:electron.exe');
  check('it cannot be minimised (OBS cannot see minimised windows)', out && out.m === false);
  await sleep(1500);
  const px = await win.evaluate(() => window.opiZoom.pixel());
  check('the effect picture is drawn into it', !!px && px.some((v) => v > 0), JSON.stringify(px));
  check('the button now says Stop', (await win.textContent('#zoom-start')) === 'Stop the Zoom camera');
  await win.click('#zoom-start');
  await sleep(800);
  check('Stop closes it', app.windows().length === 1 && !(await win.evaluate(() => window.opiZoom.open())));
  const said = await link.call('unused', 'camera', 'zoom-camera', { on: true });
  await sleep(800);
  check('JARVIS can switch it on', said.startsWith('Zoom camera on') && (await win.evaluate(() => window.opiZoom.open())), said);
  const off = await link.call('unused', 'camera', 'zoom-camera', { on: false });
  check('and off', off.startsWith('Zoom camera off') && !(await win.evaluate(() => window.opiZoom.open())), off);
} catch (err) {
  check('run', false, String(err?.stack || err));
} finally {
  await app.close();
  rmSync(data, { recursive: true, force: true });
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
