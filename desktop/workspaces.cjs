// Workspaces: a named set of apps (with where their windows sit), links and folders, opened and laid out in one go.
// Windows are found and moved through Windows' own user32.dll (called with koffi). Saved in workspaces.json in the
// app's data folder. Set OPI_WORKSPACE_DRY=1 to record what would be launched instead of launching it (tests).
const { app, shell } = require('electron');
const { spawn } = require('node:child_process');
const { existsSync, readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const { basename, dirname, join } = require('node:path');

const DRY = process.env.OPI_WORKSPACE_DRY === '1';
const SW_RESTORE = 9;
const SW_MAXIMIZE = 3;
const SWP_NOZORDER = 0x0004;
const SWP_NOACTIVATE = 0x0010;
const GWL_EXSTYLE = -20;
const WS_EX_TOOLWINDOW = 0x00000080;
const GW_OWNER = 4;
const DWMWA_CLOAKED = 14;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
/** Windows that are part of Windows itself, never part of a workspace. */
const SKIP_CLASSES = new Set(['Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd', 'Windows.UI.Core.CoreWindow']);
const SKIP_EXES = new Set(['textinputhost.exe', 'shellexperiencehost.exe', 'searchhost.exe', 'startmenuexperiencehost.exe', 'lockapp.exe']);

let w32 = null;
let loadError = null;
function api() {
  if (w32 || loadError) return w32;
  try {
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    const kernel32 = koffi.load('kernel32.dll');
    const dwm = koffi.load('dwmapi.dll');
    const RECT = koffi.struct('OPI_RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
    const EnumProc = koffi.proto('bool __stdcall OPI_EnumProc(void *hwnd, intptr_t lparam)');
    w32 = {
      koffi,
      EnumProc,
      enumWindows: user32.func('bool __stdcall EnumWindows(OPI_EnumProc *cb, intptr_t lparam)'),
      isVisible: user32.func('bool __stdcall IsWindowVisible(void *hwnd)'),
      isIconic: user32.func('bool __stdcall IsIconic(void *hwnd)'),
      isZoomed: user32.func('bool __stdcall IsZoomed(void *hwnd)'),
      getText: user32.func('int __stdcall GetWindowTextW(void *hwnd, void *buf, int max)'),
      getClass: user32.func('int __stdcall GetClassNameW(void *hwnd, void *buf, int max)'),
      getRect: user32.func('bool __stdcall GetWindowRect(void *hwnd, _Out_ OPI_RECT *r)'),
      getPid: user32.func('uint32_t __stdcall GetWindowThreadProcessId(void *hwnd, _Out_ uint32_t *pid)'),
      getOwner: user32.func('void * __stdcall GetWindow(void *hwnd, uint32_t cmd)'),
      getExStyle: user32.func('intptr_t __stdcall GetWindowLongPtrW(void *hwnd, int index)'),
      show: user32.func('bool __stdcall ShowWindow(void *hwnd, int cmd)'),
      setPos: user32.func('bool __stdcall SetWindowPos(void *hwnd, void *after, int x, int y, int w, int h, uint32_t flags)'),
      metrics: user32.func('int __stdcall GetSystemMetrics(int index)'),
      openProcess: kernel32.func('void * __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)'),
      closeHandle: kernel32.func('bool __stdcall CloseHandle(void *h)'),
      imageName: kernel32.func('bool __stdcall QueryFullProcessImageNameW(void *h, uint32_t flags, void *buf, _Inout_ uint32_t *size)'),
      cloaked: dwm.func('long __stdcall DwmGetWindowAttribute(void *hwnd, uint32_t attr, _Out_ uint32_t *value, uint32_t size)'),
      RECT,
    };
  } catch (err) {
    loadError = err;
    console.error('[workspaces] user32 not available', err);
  }
  return w32;
}

const text16 = (fn, hwnd) => {
  const buf = Buffer.alloc(1024);
  const n = fn(hwnd, buf, 512);
  return n > 0 ? buf.toString('utf16le', 0, n * 2) : '';
};

function exeOf(u, hwnd) {
  const pid = [0];
  u.getPid(hwnd, pid);
  if (!pid[0]) return '';
  const h = u.openProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid[0]);
  if (!h) return '';
  try {
    const buf = Buffer.alloc(2048);
    const size = [1024];
    return u.imageName(h, 0, buf, size) ? buf.toString('utf16le', 0, size[0] * 2) : '';
  } finally {
    u.closeHandle(h);
  }
}

/** Every normal app window on screen now, front to back: its program, title and where it sits. */
function openWindows() {
  const u = api();
  if (!u) return [];
  const list = [];
  const self = process.execPath.toLowerCase();
  const cb = u.koffi.register((hwnd) => {
    try {
      if (!u.isVisible(hwnd) || u.getOwner(hwnd, GW_OWNER)) return true;
      if (Number(u.getExStyle(hwnd, GWL_EXSTYLE)) & WS_EX_TOOLWINDOW) return true;
      const cloak = [0];
      if (u.cloaked(hwnd, DWMWA_CLOAKED, cloak, 4) === 0 && cloak[0]) return true;
      const title = text16(u.getText, hwnd);
      const cls = text16(u.getClass, hwnd);
      if (!title || SKIP_CLASSES.has(cls)) return true;
      const exe = exeOf(u, hwnd);
      if (!exe || exe.toLowerCase() === self || SKIP_EXES.has(basename(exe).toLowerCase())) return true;
      const r = {};
      u.getRect(hwnd, r);
      list.push({ hwnd, exe, title, cls, minimized: u.isIconic(hwnd), maximized: u.isZoomed(hwnd), rect: { x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top } });
    } catch (err) {
      console.error('[workspaces] window skipped', err);
    }
    return true;
  }, u.koffi.pointer(u.EnumProc));
  try {
    u.enumWindows(cb, 0);
  } finally {
    u.koffi.unregister(cb);
  }
  return list;
}

const screen = () => {
  const u = api();
  return u ? { w: u.metrics(0), h: u.metrics(1) } : { w: 1920, h: 1080 };
};

// ---------- Saved workspaces ----------
function file() {
  return join(app.getPath('userData'), 'workspaces.json');
}
function load() {
  try {
    const data = JSON.parse(readFileSync(file(), 'utf8'));
    return Array.isArray(data) ? data.filter((w) => w && typeof w.name === 'string' && Array.isArray(w.items)) : [];
  } catch {
    return [];
  }
}
function save(list) {
  mkdirSync(dirname(file()), { recursive: true });
  writeFileSync(file(), JSON.stringify(list, null, 2));
}
const idOf = (name) => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workspace';

/** Checks one item from the window; anything odd is dropped rather than trusted. */
function cleanItem(it) {
  if (!it || typeof it !== 'object') return null;
  if (it.type === 'url' && typeof it.target === 'string' && /^https?:\/\/\S+$/i.test(it.target)) return { type: 'url', target: it.target };
  if ((it.type === 'folder' || it.type === 'file') && typeof it.target === 'string' && it.target.length < 400) return { type: it.type, target: it.target };
  if (it.type === 'app' && typeof it.target === 'string' && /\.exe$/i.test(it.target)) {
    const r = it.rect;
    const rect = r && [r.x, r.y, r.w, r.h].every(Number.isFinite) ? { x: r.x, y: r.y, w: r.w, h: r.h } : null;
    return { type: 'app', target: it.target, title: String(it.title || basename(it.target)).slice(0, 120), rect, maximized: it.maximized === true };
  }
  return null;
}

/** Turns what is open now into workspace items: one per program, keeping each window's place. */
function captureNow() {
  const s = screen();
  const seen = new Map();
  for (const w of openWindows()) {
    if (w.minimized) continue;
    const key = w.exe.toLowerCase();
    const item = { type: 'app', target: w.exe, title: w.title, rect: w.rect, maximized: w.maximized };
    if (!seen.has(key)) seen.set(key, [item]);
    else seen.get(key).push(item);
  }
  return { screen: s, items: [...seen.values()].flat() };
}

const launched = [];
function launch(item) {
  if (DRY) return void launched.push(`${item.type} ${item.target}`);
  if (item.type === 'url') return void shell.openExternal(item.target);
  if (item.type === 'folder' || item.type === 'file') return void shell.openPath(item.target);
  if (item.type === 'app' && existsSync(item.target)) {
    // Store apps live in a protected folder and cannot be started by path; they are only arranged if open.
    if (/\\WindowsApps\\/i.test(item.target)) return;
    const child = spawn(item.target, [], { detached: true, stdio: 'ignore', cwd: dirname(item.target) });
    child.on('error', (err) => console.error('[workspaces] could not start', item.target, err.message));
    child.unref();
  }
}

/** Puts each saved app window back where it was, scaled if the screen size changed. */
function arrange(items, savedScreen) {
  const u = api();
  if (!u) return 0;
  const s = screen();
  const sx = savedScreen?.w ? s.w / savedScreen.w : 1;
  const sy = savedScreen?.h ? s.h / savedScreen.h : 1;
  const windows = openWindows();
  const used = new Set();
  let placed = 0;
  for (const it of items) {
    if (it.type !== 'app' || !it.rect) continue;
    const exe = it.target.toLowerCase();
    // Prefer the window whose title matches, then any window of the same program not already placed.
    const mine = windows.filter((w) => w.exe.toLowerCase() === exe && !used.has(w.hwnd));
    const win = mine.find((w) => w.title === it.title) ?? mine[0];
    if (!win) continue;
    used.add(win.hwnd);
    u.show(win.hwnd, SW_RESTORE);
    u.setPos(win.hwnd, null, Math.round(it.rect.x * sx), Math.round(it.rect.y * sy), Math.round(it.rect.w * sx), Math.round(it.rect.h * sy), SWP_NOZORDER | SWP_NOACTIVATE);
    if (it.maximized) u.show(win.hwnd, SW_MAXIMIZE);
    placed++;
  }
  return placed;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Tests only (dry mode): moves the window with this exact title, to check that opening a workspace moves it back. */
function testMove(title, rect) {
  const u = api();
  const w = u && openWindows().find((x) => x.title === title);
  if (!w || !DRY) return false;
  return u.setPos(w.hwnd, null, rect.x, rect.y, rect.w, rect.h, SWP_NOZORDER | SWP_NOACTIVATE);
}

module.exports = {
  testMove,
  available: () => !!api(),
  error: () => (loadError ? String(loadError.message || loadError) : null),
  list: () => load(),
  windows: () => openWindows().map(({ exe, title, rect, minimized, maximized }) => ({ exe, title, rect, minimized, maximized })),
  /** Saves what is open now (and any extra links or folders) under a name; replaces one with the same name. */
  saveNow(name, extras = []) {
    const clean = String(name || '').trim().slice(0, 60);
    if (!clean) throw new Error('Give the workspace a name.');
    const now = captureNow();
    const items = [...now.items, ...extras.map(cleanItem).filter(Boolean)];
    const ws = { id: idOf(clean), name: clean, screen: now.screen, items, saved: new Date().toISOString() };
    const list = load().filter((w) => w.id !== ws.id);
    list.push(ws);
    save(list);
    return ws;
  },
  /** Replaces a workspace's items (the window edits the list: removes items, adds links or folders). */
  setItems(id, items) {
    const list = load();
    const ws = list.find((w) => w.id === id);
    if (!ws) throw new Error('No such workspace.');
    ws.items = (Array.isArray(items) ? items : []).map(cleanItem).filter(Boolean);
    save(list);
    return ws;
  },
  remove(id) {
    save(load().filter((w) => w.id !== id));
  },
  /** Finds a workspace by id or by (part of) its name, for Jarvis and gestures. */
  find(query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return null;
    const list = load();
    return list.find((w) => w.id === q || w.name.toLowerCase() === q) ?? list.find((w) => w.name.toLowerCase().includes(q) || q.includes(w.name.toLowerCase())) ?? null;
  },
  /** Opens a workspace: starts what is not running, opens links and folders, then puts windows in place. */
  async open(id) {
    const ws = load().find((w) => w.id === id);
    if (!ws) throw new Error('No such workspace.');
    const running = new Set(openWindows().map((w) => w.exe.toLowerCase()));
    const started = new Set();
    for (const it of ws.items) {
      if (it.type === 'app') {
        const key = it.target.toLowerCase();
        if (running.has(key) || started.has(key)) continue;
        started.add(key);
      }
      launch(it);
    }
    // Arrange now, then again as slow apps finish opening their windows.
    let placed = arrange(ws.items, ws.screen);
    for (const ms of [800, 1500, 3000]) {
      if (!started.size) break;
      await wait(ms);
      placed = arrange(ws.items, ws.screen);
    }
    return { name: ws.name, started: started.size, placed, launched: DRY ? launched.slice() : undefined };
  },
};
