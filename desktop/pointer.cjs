// Moves the real mouse for hand control, through Windows' own user32.dll (called with koffi, which Windows already
// trusts on this laptop). The window sends where the hand points 25 times a second; this glides the cursor there
// 120 times a second, so it moves smoothly instead of jumping. Set OPI_POINTER_DRY=1 to record clicks and scrolls
// instead of making them (tests use it so nothing on screen gets clicked).
const DRY = process.env.OPI_POINTER_DRY === '1';

const MOUSEEVENTF_LEFTDOWN = 0x0002;
const MOUSEEVENTF_LEFTUP = 0x0004;
const MOUSEEVENTF_RIGHTDOWN = 0x0008;
const MOUSEEVENTF_RIGHTUP = 0x0010;
const MOUSEEVENTF_WHEEL = 0x0800;
const SM_CXSCREEN = 0;
const SM_CYSCREEN = 1;

let user32 = null;
let loadError = null;
function api() {
  if (user32 || loadError) return user32;
  try {
    const koffi = require('koffi');
    const lib = koffi.load('user32.dll');
    const POINT = koffi.struct('OPI_POINT', { x: 'long', y: 'long' });
    user32 = {
      setCursorPos: lib.func('bool __stdcall SetCursorPos(int x, int y)'),
      getCursorPos: lib.func('bool __stdcall GetCursorPos(_Out_ OPI_POINT *p)'),
      mouseEvent: lib.func('void __stdcall mouse_event(uint32_t flags, int32_t dx, int32_t dy, int32_t data, uintptr_t extra)'),
      metrics: lib.func('int __stdcall GetSystemMetrics(int index)'),
      POINT,
    };
  } catch (err) {
    loadError = err;
    console.error('[pointer] user32 not available', err);
  }
  return user32;
}

/** Recorded actions in dry mode, newest last. */
const log = [];
let target = null;
let pos = null;
let lastTick = 0;
let timer = null;
let frozenUntil = 0;

function screen() {
  const u = api();
  return u ? { w: u.metrics(SM_CXSCREEN), h: u.metrics(SM_CYSCREEN) } : { w: 1920, h: 1080 };
}

function tick() {
  const u = api();
  if (!u || !target) return;
  const now = Date.now();
  const dt = Math.min(0.05, (now - lastTick) / 1000 || 0.008);
  lastTick = now;
  if (now < frozenUntil) return;
  if (!pos) pos = { ...target };
  const dx = target.x - pos.x;
  const dy = target.y - pos.y;
  const far = Math.hypot(dx, dy);
  // Small moves glide slowly (steady for aiming at a button), big moves catch up fast.
  const tau = Math.max(0.025, Math.min(0.11, 0.11 - far * 0.0009));
  const k = 1 - Math.exp(-dt / tau);
  pos.x += dx * k;
  pos.y += dy * k;
  u.setCursorPos(Math.round(pos.x), Math.round(pos.y));
}

module.exports = {
  available() {
    return !!api();
  },
  error() {
    return loadError ? String(loadError.message || loadError) : null;
  },
  /** Where the hand points, 0 to 1 across the main screen. */
  aim(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const s = screen();
    target = { x: Math.max(0, Math.min(1, x)) * (s.w - 1), y: Math.max(0, Math.min(1, y)) * (s.h - 1) };
    if (!timer) {
      lastTick = Date.now();
      timer = setInterval(tick, 8);
    }
  },
  /** Stop gliding (hand gone or control off); the cursor stays where it is. */
  release() {
    target = null;
    pos = null;
    if (timer) clearInterval(timer);
    timer = null;
  },
  /** Holds the cursor still briefly, so the small hand movement of a pinch does not nudge it off a button. */
  freeze(ms) {
    frozenUntil = Date.now() + Math.max(0, Math.min(400, ms));
  },
  button(which, down) {
    const flags = which === 'right' ? (down ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_RIGHTUP) : down ? MOUSEEVENTF_LEFTDOWN : MOUSEEVENTF_LEFTUP;
    if (DRY) return void log.push(`${which} ${down ? 'down' : 'up'}`);
    api()?.mouseEvent(flags, 0, 0, 0, 0);
  },
  /** Notches of the wheel; positive scrolls up. */
  scroll(notches) {
    const n = Math.max(-10, Math.min(10, Math.round(notches)));
    if (!n) return;
    if (DRY) return void log.push(`scroll ${n}`);
    api()?.mouseEvent(MOUSEEVENTF_WHEEL, 0, 0, n * 120, 0);
  },
  position() {
    const u = api();
    if (!u) return null;
    const p = {};
    u.getCursorPos(p);
    return { x: p.x, y: p.y, screen: screen() };
  },
  log,
};
