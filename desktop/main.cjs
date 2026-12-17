// OnePieceIt Camera, the desktop app. The window runs the same camera effects as the site; every frame it draws is
// handed to the "OnePieceIt Camera" driver (Softcam by tshino, MIT), which Zoom, Meet, Teams, Discord and OBS can pick
// like any webcam. The driver is registered once, with the user's OK in the Windows admin prompt.
const { app, BrowserWindow, globalShortcut, ipcMain, net, protocol, session, shell } = require('electron');
const { execFile } = require('node:child_process');
const { existsSync } = require('node:fs');
const { join, normalize, sep } = require('node:path');
const { pathToFileURL } = require('node:url');

// ---------- OBS, for apps that cannot see the driver (Smart App Control blocks unsigned drivers) ----------
const OUTPUT_NAME = 'opi-output';
/** OBS finds the window by this exact title (tools/obs-setup.mjs writes the same one into its scene). */
const OUTPUT_TITLE = 'OnePieceIt Camera Output';
const OBS_DIRS = [process.env.OPI_OBS_DIR, 'E:\\Apps\\obs-studio', join(process.env.ProgramFiles || 'C:\\Program Files', 'obs-studio')].filter(Boolean);
function findObs() {
  if (MAC) {
    const appPath = process.env.OPI_OBS_DIR || '/Applications/OBS.app';
    return existsSync(join(appPath, 'Contents', 'MacOS', 'OBS')) ? { dir: appPath, exe: appPath, mac: true } : null;
  }
  for (const d of OBS_DIRS) {
    const exe = join(d, 'bin', '64bit', 'obs64.exe');
    if (existsSync(exe)) return { dir: d, exe };
  }
  return null;
}

const WIN = process.platform === 'win32';
const MAC = process.platform === 'darwin';

/** Must match the class ID the driver is built with (.github/workflows/softcam.yml). */
const CAMERA_ID = '{9F48FE74-D31D-4B68-ABE9-FF1B1F0B24D3}';
const DIST = join(__dirname, 'dist');
const DRIVER = app.isPackaged ? join(process.resourcesPath, 'driver') : join(__dirname, 'driver');
const DLL = join(DRIVER, 'softcam.dll');
const INSTALLER = join(DRIVER, 'softcam_installer.exe');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

// Tests keep their settings and workspaces in a folder of their own.
if (process.env.OPI_USER_DATA) app.setPath('userData', process.env.OPI_USER_DATA);
if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let cam = null;
let camSize = null;
let lib = null;

// ---------- The driver ----------
function loadDriver() {
  if (lib) return lib;
  if (!existsSync(DLL)) throw new Error(`the camera driver is missing (${DLL}). Reinstall the app.`);
  const koffi = require('koffi');
  const dll = koffi.load(DLL);
  lib = {
    create: dll.func('void *__cdecl scCreateCamera(int width, int height, float framerate)'),
    remove: dll.func('void __cdecl scDeleteCamera(void *camera)'),
    send: dll.func('void __cdecl scSendFrame(void *camera, const uint8_t *image)'),
    connected: dll.func('bool __cdecl scIsConnected(void *camera)'),
  };
  return lib;
}

function openCamera(width, height) {
  const d = loadDriver();
  if (cam && camSize && camSize[0] === width && camSize[1] === height) return;
  closeCamera();
  // Frame rate 0: frames go out the moment they are sent, the window already sets the pace.
  cam = d.create(width, height, 0);
  if (!cam) throw new Error('the camera is already in use by another copy of this app');
  camSize = [width, height];
}

function closeCamera() {
  if (cam && lib) lib.remove(cam);
  cam = null;
  camSize = null;
}

/** Where Windows thinks the camera driver lives, or null when it is not installed. */
function registeredPath() {
  return new Promise((resolve) => {
    execFile('reg', ['query', `HKLM\\SOFTWARE\\Classes\\CLSID\\${CAMERA_ID}\\InprocServer32`, '/ve'], { windowsHide: true }, (err, out) => {
      if (err) return resolve(null);
      const m = /REG_(?:EXPAND_)?SZ\s+(.+)\s*$/m.exec(String(out));
      resolve(m ? m[1].trim() : null);
    });
  });
}

async function cameraState() {
  // The driver is Windows only; on a Mac the effects reach Zoom through OBS.
  if (!WIN) return { installed: false, here: false, driverFound: false, inUse: false, unsupported: true };
  const path = await registeredPath();
  const here = path && normalize(path).toLowerCase() === normalize(DLL).toLowerCase();
  return {
    installed: !!path,
    here: !!here,
    driverFound: existsSync(DLL) && existsSync(INSTALLER),
    inUse: !!(cam && lib && lib.connected(cam)),
  };
}

/** Runs the driver's own installer with admin rights. Windows shows its prompt; the user says yes or no. */
function runInstaller(cmd) {
  if (!existsSync(INSTALLER)) return Promise.reject(new Error('the camera installer is missing. Reinstall the app.'));
  const q = (s) => `'${s.replace(/'/g, "''")}'`;
  const ps = `try { $p = Start-Process -FilePath ${q(INSTALLER)} -ArgumentList ${q(`${cmd} "${DLL}"`)} -Verb RunAs -Wait -PassThru; exit $p.ExitCode } catch { exit 1223 }`;
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true }, (err) => {
      if (!err) return resolve();
      if (err.code === 1223) return reject(new Error('Windows did not get the OK, so nothing changed.'));
      reject(new Error(`the installer stopped (code ${err.code}).`));
    });
  });
}

// ---------- Talking to the window ----------
ipcMain.handle('camera:state', () => cameraState());
ipcMain.handle('camera:install', async () => {
  await runInstaller('register');
  return cameraState();
});
ipcMain.handle('camera:remove', async () => {
  closeCamera();
  await runInstaller('unregister');
  return cameraState();
});
ipcMain.handle('camera:open', (_e, width, height) => {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width % 4 || height % 4 || width > 1920 || height > 1080 || width < 160 || height < 120)
    throw new Error('bad camera size');
  openCamera(width, height);
  return true;
});
ipcMain.handle('obs:state', () => ({ installed: !!findObs(), running: obsRunning() }));
ipcMain.handle('obs:start', () => {
  const obs = findObs();
  if (!obs) throw new Error('OBS is not installed');
  require('./obs-setup.cjs').setupObs(obs.dir, OUTPUT_TITLE, app.getPath('appData'), !!obs.mac);
  if (process.env.OPI_OBS_DRY) return 'dry';
  if (obsRunning()) return 'running';
  if (obs.mac) {
    // Not hidden on a Mac: the first time, the window has to be picked in OBS (see the app's Zoom camera note).
    const child = require('node:child_process').spawn('open', ['-a', obs.dir, '--args', '--collection', 'OnePieceIt', '--profile', 'OnePieceIt', '--scene', 'OnePieceIt', '--startvirtualcam', '--disable-shutdown-check'], { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
    return 'started';
  }
  // Starts minimised to the tray with the OnePieceIt scene and the virtual camera already on.
  const child = require('node:child_process').spawn(
    obs.exe,
    ['--collection', 'OnePieceIt', '--profile', 'OnePieceIt', '--scene', 'OnePieceIt', '--startvirtualcam', '--minimize-to-tray', '--disable-shutdown-check'],
    { cwd: join(obs.dir, 'bin', '64bit'), detached: true, stdio: 'ignore' },
  );
  child.on('error', () => {});
  child.unref();
  return 'started';
});
function obsRunning() {
  try {
    if (MAC) return require('node:child_process').spawnSync('pgrep', ['-x', 'OBS']).status === 0;
    return require('node:child_process').execFileSync('tasklist', ['/FI', 'IMAGENAME eq obs64.exe', '/NH'], { encoding: 'utf8', windowsHide: true }).includes('obs64.exe');
  } catch {
    return false;
  }
}
ipcMain.on('camera:frame', (_e, frame) => {
  if (!cam || !camSize || !(frame instanceof Uint8Array)) return;
  if (frame.byteLength !== camSize[0] * camSize[1] * 3) return;
  lib.send(cam, frame);
});
// The Pro code list (hashes only). Fetched here because the window's page is on another origin.
ipcMain.handle('pro:list', async () => {
  const res = await net.fetch('https://onepieceit.vercel.app/pro-codes.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`the list answered ${res.status}`);
  return res.json();
});
ipcMain.handle('open:link', (_e, url) => {
  if (typeof url === 'string' && /^https:\/\/(onepieceit\.vercel\.app|github\.com\/JASMEHRR)\//.test(url)) return shell.openExternal(url);
  return undefined;
});

/** Shortcuts that work while the call app is in front. */
const SHORTCUTS = { 'Alt+Shift+V': 'vanish', 'Alt+Shift+2': 'afterimage', 'Alt+Shift+3': 'figure', 'Control+Alt+H': 'hand-control' };

// ---------- Hand control: the window decides, this moves the real mouse ----------
const pointer = require('./pointer.cjs');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
ipcMain.on('pointer:aim', (_e, x, y) => pointer.aim(num(x), num(y)));
ipcMain.on('pointer:release', () => pointer.release());
ipcMain.on('pointer:freeze', (_e, ms) => pointer.freeze(num(ms) || 0));
ipcMain.on('pointer:button', (_e, which, down) => pointer.button(which === 'right' ? 'right' : 'left', down === true));
ipcMain.on('pointer:scroll', (_e, n) => pointer.scroll(num(n) || 0));
// ---------- Workspaces ----------
const workspaces = require('./workspaces.cjs');
const str = (v) => (typeof v === 'string' ? v : '');
ipcMain.handle('ws:list', () => ({ available: workspaces.available(), error: workspaces.error(), list: workspaces.list() }));
ipcMain.handle('ws:windows', () => workspaces.windows());
ipcMain.handle('ws:save-now', (_e, name, extras) => workspaces.saveNow(str(name), Array.isArray(extras) ? extras : []));
ipcMain.handle('ws:set-items', (_e, id, items) => workspaces.setItems(str(id), items));
ipcMain.handle('ws:remove', (_e, id) => workspaces.remove(str(id)));
ipcMain.handle('ws:open', (_e, id) => workspaces.open(str(id)));
if (process.env.OPI_WORKSPACE_DRY === '1') ipcMain.handle('ws:test-move', (_e, title, rect) => workspaces.testMove(str(title), rect));
// ---------- Link with JARVIS (bridge-link.cjs): JARVIS asks, the window answers ----------
const link = require('./bridge-link.cjs');
let linkServer = null;
const pending = new Map();
let nextCall = 1;
function askWindow(cmd, args) {
  return new Promise((resolve, reject) => {
    if (!win) return reject(new Error('The OnePieceIt Camera window is closed.'));
    const id = nextCall++;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('The camera window did not answer.'));
    }, 20000);
    pending.set(id, { resolve, reject, timer });
    win.webContents.send('bridge:call', { id, cmd, args });
  });
}
ipcMain.on('bridge:reply', (_e, id, ok, value) => {
  const p = pending.get(id);
  if (!p) return;
  pending.delete(id);
  clearTimeout(p.timer);
  if (ok) p.resolve(value);
  else p.reject(new Error(String(value)));
});
ipcMain.handle('jarvis:call', (_e, cmd, args) => link.call(app.getPath('appData'), 'jarvis', str(cmd), args && typeof args === 'object' ? args : {}));
ipcMain.handle('pointer:state', () => ({ available: pointer.available(), error: pointer.error(), position: pointer.position(), log: pointer.log.slice(-40) }));

function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 860,
    minHeight: 600,
    backgroundColor: '#0b0d12',
    title: 'OnePieceIt Camera',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // Keep drawing frames for the call while this window is minimised or behind it.
      backgroundThrottling: false,
    },
  });
  win.webContents.setWindowOpenHandler(({ url, frameName }) => {
    // The clean picture for OBS: a blank page the window draws into itself (same page, so no copying between apps).
    if (frameName === OUTPUT_NAME && url === 'about:blank')
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          title: OUTPUT_TITLE,
          width: 640,
          height: 360,
          useContentSize: true,
          backgroundColor: '#000000',
          autoHideMenuBar: true,
          // OBS cannot see a minimised window, so this one cannot be minimised; it can sit behind the call.
          minimizable: false,
          webPreferences: { backgroundThrottling: false },
        },
      };
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('did-create-window', (child) => {
    child.on('page-title-updated', (e) => e.preventDefault());
    child.setTitle(OUTPUT_TITLE);
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://')) e.preventDefault();
  });
  void win.loadURL('app://camera/index.html');
  win.on('closed', () => {
    win = null;
  });
}

app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const path = decodeURIComponent(new URL(req.url).pathname);
    const file = normalize(join(DIST, path));
    if (!file.startsWith(DIST + sep)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  // Only the camera and microphone are ever allowed, and only for the app's own page.
  session.defaultSession.setPermissionRequestHandler((wc, permission, done, details) => {
    done(permission === 'media' && (details.requestingUrl || '').startsWith('app://'));
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission, origin) => permission === 'media' && (origin || '').startsWith('app://'));
  for (const [key, action] of Object.entries(SHORTCUTS)) {
    globalShortcut.register(key, () => win?.webContents.send('shortcut', action));
  }
  createWindow();
  linkServer = link.serve(app.getPath('appData'), 'camera', askWindow);
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  linkServer?.close();
  closeCamera();
});
app.on('window-all-closed', () => app.quit());
