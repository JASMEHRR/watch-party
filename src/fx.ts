// Camera effects: vanish from your camera and come back, drawn on your picture so everyone in the call sees it.
// The idea comes from the Vision app's teleport effects; these are drawn from scratch for the browser.
// Google's MediaPipe selfie segmenter (Apache-2.0) finds you in the picture, on this device only. While you are
// gone the call sees your room: a picture of what is behind you, built up from the frames where you were not.
import type { ImageSegmenter } from '@mediapipe/tasks-vision';

export type FxId = 'crows' | 'smoke' | 'flash' | 'beam' | 'swirl' | 'ring' | 'glitch' | 'zap' | 'scatter' | 'poof';

export const EFFECTS: ReadonlyArray<{ id: FxId; name: string }> = [
  { id: 'crows', name: 'Crows' },
  { id: 'smoke', name: 'Smoke puff' },
  { id: 'flash', name: 'Flash' },
  { id: 'beam', name: 'Light beam' },
  { id: 'swirl', name: 'Whirlpool' },
  { id: 'ring', name: 'Spark ring' },
  { id: 'glitch', name: 'Glitch' },
  { id: 'zap', name: 'Lightning dash' },
  { id: 'scatter', name: 'Pixel scatter' },
  { id: 'poof', name: 'Comic poof' },
];
export const FREE_FX: readonly FxId[] = ['crows', 'smoke', 'flash'];
export const isFxId = (v: unknown): v is FxId => EFFECTS.some((e) => e.id === v);

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite';
const ANIM_MS = 1400;
/** Effects that need longer to play out. */
const DURATION: Partial<Record<FxId, number>> = { crows: 1900 };
const FRAME_MS = 33;
/** Before an effect runs, the background picture is kept fresh a few times a second. */
const WARM_MS = 300;
/** While an effect plays, finding you in the picture is the slow part: do it every other frame and reuse it. */
const SEG_MS = 60;
/** The plain picture runs this long before the effect starts. */
const LEAD_MS = 250;
const MAX_W = 960;
/** The width the model looks at. */
const MW = 256;

let modelLoad: Promise<ImageSegmenter> | null = null;

async function createModel(): Promise<ImageSegmenter> {
  const [{ ImageSegmenter }, loader, binary] = await Promise.all([
    import('@mediapipe/tasks-vision'),
    import('@mediapipe/tasks-vision/vision_wasm_internal.js?url'),
    import('@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'),
  ]);
  const fileset = { wasmLoaderPath: loader.default, wasmBinaryPath: binary.default };
  const options = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO' as const,
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  });
  try {
    return await ImageSegmenter.createFromOptions(fileset, options('GPU'));
  } catch {
    return await ImageSegmenter.createFromOptions(fileset, options('CPU'));
  }
}

/** One model for the whole page, loaded once. A failed load can be tried again. */
function model(): Promise<ImageSegmenter> {
  modelLoad ??= createModel().catch((err) => {
    modelLoad = null;
    throw err;
  });
  return modelLoad;
}

type Box = { x: number; y: number; w: number; h: number; cx: number; cy: number };
type Phase = 'idle' | 'out' | 'gone' | 'in';

interface Frame {
  ctx: CanvasRenderingContext2D;
  person: HTMLCanvasElement;
  pctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  box: Box;
  /** 0: fully here, 1: fully gone. Coming back runs it from 1 to 0. */
  p: number;
  seed: number;
  now: number;
  /** Points on the person, as fractions of the box, picked when the effect started. */
  pts: Array<[number, number]>;
}

const clamp = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (x: number): number => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
/** The same pseudo-random number for the same seed and index, so an animation does not flicker. */
function rnd(seed: number, i: number): number {
  let t = (seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw camera effects.');
  return [c, ctx];
}

function drawPerson(
  f: Frame,
  alpha: number,
  o: { sx?: number; sy?: number; dx?: number; dy?: number; ox?: number; oy?: number; rot?: number } = {},
): void {
  if (alpha <= 0.01) return;
  const { ctx, box } = f;
  const ox = o.ox ?? box.cx;
  const oy = o.oy ?? box.cy;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(ox + (o.dx ?? 0), oy + (o.dy ?? 0));
  if (o.rot) ctx.rotate(o.rot);
  ctx.scale(o.sx ?? 1, o.sy ?? 1);
  ctx.translate(-ox, -oy);
  ctx.drawImage(f.person, 0, 0);
  ctx.restore();
}

function at(f: Frame, i: number): [number, number] {
  const pt = f.pts[i % Math.max(1, f.pts.length)] ?? [0.5, 0.5];
  return [f.box.x + pt[0] * f.box.w, f.box.y + pt[1] * f.box.h];
}

function glowFill(f: Frame, x: number, y: number, r: number, color: string, alpha: number): void {
  if (alpha <= 0.01 || r <= 0) return;
  const g = f.ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color.replace('A', String(alpha)));
  g.addColorStop(1, color.replace('A', '0'));
  f.ctx.fillStyle = g;
  f.ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

// ---------- The effects ----------

/**
 * A crow seen from below as it flies off, one unit from wingtip to wingtip, head up. `flap` runs -1 (wings
 * down) to 1 (wings up). The splayed feathers at the wingtips and the fanned tail make it read as a crow.
 * Each part is filled on its own, so overlapping parts never leave light seams.
 */
function crowShape(ctx: CanvasRenderingContext2D, flap: number): void {
  const span = 0.5 * (0.82 + 0.18 * Math.cos(flap * 1.3));
  const wristY = -0.1 - 0.14 * flap;
  const tipY = -0.06 - 0.3 * flap;
  for (const side of [-1, 1]) {
    const x = (v: number): number => side * v;
    ctx.beginPath();
    ctx.moveTo(x(0.03), -0.075);
    ctx.quadraticCurveTo(x(0.15), wristY - 0.05, x(0.27), wristY);
    for (let j = 0; j < 5; j++) {
      const a = j / 4;
      const tx = span - a * 0.07;
      const ty = tipY + a * 0.16;
      ctx.quadraticCurveTo(x(tx + 0.02), ty - 0.02, x(tx), ty + 0.012);
      ctx.quadraticCurveTo(x(tx - 0.03), ty + 0.03, x(0.29 + a * 0.02), wristY + 0.03 + a * 0.1);
    }
    ctx.quadraticCurveTo(x(0.2), 0.1 - 0.08 * flap, x(0.03), 0.07);
    ctx.closePath();
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.065, 0.18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -0.165, 0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-0.028, -0.2);
  ctx.quadraticCurveTo(0, -0.33, 0.028, -0.2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-0.045, 0.1);
  ctx.lineTo(-0.1, 0.32);
  ctx.quadraticCurveTo(0, 0.37, 0.1, 0.32);
  ctx.lineTo(0.045, 0.1);
  ctx.closePath();
  ctx.fill();
}

function drawCrow(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, flap: number, tilt: number, alpha: number, shade: string): void {
  if (alpha <= 0.01 || size < 1) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = shade;
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(size, size);
  crowShape(ctx, flap);
  ctx.restore();
}

/** A long black feather with its shaft, `len` pixels. */
function feather(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, rot: number, alpha: number): void {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, -len / 2);
  ctx.quadraticCurveTo(len * 0.2, -len * 0.1, len * 0.06, len * 0.45);
  ctx.lineTo(0, len / 2);
  ctx.lineTo(-len * 0.06, len * 0.45);
  ctx.quadraticCurveTo(-len * 0.16, -len * 0.1, 0, -len / 2);
  ctx.fill();
  ctx.restore();
}

/**
 * You burst into a flock of crows. They cover your body as they take off, so you seem to turn into them,
 * then scatter outward and toward the camera, leaving feathers drifting down. Coming back plays it in reverse.
 */
function crows(f: Frame): void {
  const { ctx, p, box, W, H, now, seed } = f;
  // Your picture holds until the first crows cover it, then goes quickly: no dark tint or shadow over you.
  drawPerson(f, 1 - smooth((p - 0.1) / 0.16));
  ctx.fillStyle = '#0a0a10';

  // Feathers shake loose as the flock breaks out and drift down, swaying.
  for (let i = 0; i < 44; i++) {
    const k = clamp((p - 0.06 - rnd(seed, 900 + i) * 0.3) / 0.62);
    if (k <= 0 || k >= 1) continue;
    const [sx, sy] = at(f, i * 2 + 1);
    const drift = (rnd(seed, 950 + i) - 0.5) * box.w * 1.4;
    const x = sx + drift * (1 - (1 - k) ** 2) + Math.sin(now / 240 + i) * box.w * 0.04 * k;
    const y = sy - box.h * 0.12 * Math.sin(k * Math.PI * 0.6) + k * k * box.h * 0.45;
    const len = box.w * (0.05 + rnd(seed, 980 + i) * 0.05);
    feather(ctx, x, y, len, Math.sin(now / 300 + i * 2) * 0.9 + i, (k < 0.1 ? k / 0.1 : 1) * (1 - k * k));
  }

  // The flock. Bigger crows (nearer the camera) are drawn last so they pass in front.
  const n = 110;
  const flock: Array<[number, number, number, number, number, number, string]> = [];
  for (let i = 0; i < n; i++) {
    const launch = 0.02 + rnd(seed, 500 + i) ** 1.6 * 0.24;
    const k = clamp((p - launch) / 0.74);
    if (k <= 0 || k >= 1) continue;
    const [ox, oy] = at(f, i);
    // Outward from the middle of you, mostly upward, each on its own gentle curve.
    let dx = (ox - box.cx) / Math.max(1, box.w) + (rnd(seed, 600 + i) - 0.5) * 1.2;
    let dy = (oy - box.cy) / Math.max(1, box.h) * 0.5 - 0.75 + (rnd(seed, 650 + i) - 0.5) * 0.7;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const dist = (0.75 + rnd(seed, 700 + i) * 0.7) * Math.max(W, H);
    const e = 0.3 * k + 0.7 * k * k;
    const bend = (rnd(seed, 720 + i) - 0.5) * 0.35 * dist * Math.sin(k * Math.PI);
    const x = ox + dx * dist * e - dy * bend;
    const y = oy + dy * dist * e + dx * bend;
    // Some fly at the camera and grow fast, some fly away and shrink a little.
    const toward = rnd(seed, 800 + i);
    const grow = toward > 0.8 ? 1 + k * 4 : toward > 0.3 ? 1 + k * 1.2 : 1 - k * 0.35;
    const size = box.w * (0.14 + rnd(seed, 820 + i) * 0.1) * grow;
    const tilt = Math.max(-0.9, Math.min(0.9, Math.atan2(dx, -dy) * 0.6));
    const flap = Math.sin((now / 1000) * (17 + rnd(seed, 840 + i) * 8) + i * 2.1);
    const alpha = (k < 0.05 ? k / 0.05 : 1) * (k > 0.92 ? (1 - k) / 0.08 : 1);
    // Slightly different blacks, with a hint of blue, so crows in front stand out from those behind.
    const v = Math.floor(rnd(seed, 860 + i) * 22);
    flock.push([size, x, y, flap, tilt, alpha, `rgb(${8 + v},${8 + v},${14 + v})`]);
  }
  flock.sort((a, b) => a[0] - b[0]);
  for (const [size, x, y, flap, tilt, alpha, shade] of flock) drawCrow(ctx, x, y, size, flap, tilt, alpha, shade);
}

function smoke(f: Frame): void {
  const { p, box, seed } = f;
  drawPerson(f, 1 - smooth((p - 0.15) / 0.4));
  const fog = 0.85 * Math.sin(Math.PI * Math.min(1, p * 1.15));
  for (let i = 0; i < 36; i++) {
    const ang = rnd(seed, i) * Math.PI * 2;
    const d = (0.15 + rnd(seed, 40 + i) * 0.7) * box.w * smooth(p * 1.3);
    const [sx, sy] = at(f, i);
    const x = sx * 0.4 + box.cx * 0.6 + Math.cos(ang) * d;
    const y = sy * 0.4 + box.cy * 0.6 + Math.sin(ang) * d - p * box.h * 0.2;
    const r = box.w * (0.22 + rnd(seed, 80 + i) * 0.25) * (0.5 + 0.9 * p);
    const shade = 150 + Math.floor(rnd(seed, 120 + i) * 70);
    glowFill(f, x, y, r, `rgba(${shade},${shade},${shade + 6},A)`, fog);
  }
}

function flash(f: Frame): void {
  const { ctx, p, box, W, H } = f;
  drawPerson(f, 1 - smooth(p * 1.5), { sx: 1 + 0.18 * p, sy: 1 + 0.18 * p });
  const glow = Math.sin(Math.PI * p);
  glowFill(f, box.cx, box.cy, box.h * 1.1, 'rgba(255,255,255,A)', glow);
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${0.8 * glow})`;
  ctx.lineWidth = 3;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + p;
    const r0 = box.h * 0.15;
    const r1 = box.h * (0.4 + p * 0.8);
    ctx.beginPath();
    ctx.moveTo(box.cx + Math.cos(a) * r0, box.cy + Math.sin(a) * r0);
    ctx.lineTo(box.cx + Math.cos(a) * r1, box.cy + Math.sin(a) * r1);
    ctx.stroke();
  }
  ctx.fillStyle = `rgba(255,255,255,${Math.max(0, 1 - Math.abs(p - 0.5) * 6) * 0.55})`;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function beam(f: Frame): void {
  const { ctx, p, box, H, seed, now } = f;
  const glow = Math.sin(Math.PI * p);
  const bw = box.w * 0.8;
  const g = ctx.createLinearGradient(box.cx - bw / 2, 0, box.cx + bw / 2, 0);
  g.addColorStop(0, 'rgba(125,249,255,0)');
  g.addColorStop(0.5, `rgba(200,252,255,${0.85 * glow})`);
  g.addColorStop(1, 'rgba(125,249,255,0)');
  const strips = 16;
  const sh = box.h / strips;
  for (let i = 0; i < strips; i++) {
    const k = smooth(p * 1.7 - (i / strips) * 0.7);
    const y = box.y + i * sh;
    if (k >= 1) continue;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.drawImage(f.person, box.x, y, box.w, sh + 1, box.x, y - k * H, box.w, sh + 1);
    ctx.restore();
  }
  ctx.fillStyle = g;
  ctx.fillRect(box.cx - bw / 2, 0, bw, H);
  ctx.fillStyle = `rgba(255,255,255,${glow})`;
  for (let i = 0; i < 40; i++) {
    const x = box.cx + (rnd(seed, i) - 0.5) * bw * 0.8;
    const y = (((rnd(seed, 50 + i) * H - now * 0.35 * (0.5 + rnd(seed, 90 + i))) % H) + H) % H;
    ctx.fillRect(x, y, 3, 3);
  }
}

function swirl(f: Frame): void {
  const { ctx, p, box, now } = f;
  const turn = p * p * Math.PI * 5;
  drawPerson(f, 1 - p * 0.6, { sx: 1 - smooth(p), sy: 1 - smooth(p), rot: turn });
  const glow = Math.sin(Math.PI * p);
  ctx.save();
  ctx.strokeStyle = `rgba(180,150,255,${0.9 * glow})`;
  ctx.lineWidth = 4;
  const R = box.h * 0.6 * (1 - p * 0.4);
  for (let arm = 0; arm < 3; arm++) {
    ctx.beginPath();
    for (let s = 0; s <= 40; s++) {
      const r = (s / 40) * R;
      const a = (s / 40) * Math.PI * 4 + turn + (arm * Math.PI * 2) / 3 + now / 400;
      const x = box.cx + Math.cos(a) * r;
      const y = box.cy + Math.sin(a) * r;
      if (s) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function ring(f: Frame): void {
  const { ctx, p, box, seed, now } = f;
  const sweep = smooth((p - 0.15) / 0.75);
  const ringY = box.y + box.h * (1.05 * sweep - 0.02);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, ringY, f.W, f.H);
  ctx.clip();
  drawPerson(f, 1);
  ctx.restore();
  const show = Math.min(1, p / 0.15, (1 - p) / 0.1);
  const rx = box.w * 0.7 * smooth(p / 0.15);
  if (show <= 0 || rx <= 1) return;
  ctx.save();
  ctx.globalAlpha = show;
  ctx.shadowColor = '#ff9f1c';
  ctx.shadowBlur = 22;
  ctx.strokeStyle = '#ffb347';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.ellipse(box.cx, ringY, rx, rx * 0.22, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffd27a';
  for (let i = 0; i < 46; i++) {
    const a = rnd(seed, i) * Math.PI * 2 + now / 240;
    const out = 1 + rnd(seed, 60 + i) * 0.35 * ((now / 90 + i) % 1);
    ctx.fillRect(box.cx + Math.cos(a) * rx * out, ringY + Math.sin(a) * rx * 0.22 * out, 3, 3);
  }
  ctx.restore();
}

function glitch(f: Frame): void {
  const { ctx, p, box, now, seed } = f;
  const alpha = 1 - smooth((p - 0.3) / 0.6);
  const slices = 18;
  const sh = box.h / slices;
  const tick = Math.floor(now / 60);
  for (let i = 0; i < slices; i++) {
    const off = (rnd(seed, i + tick * 31) - 0.5) * 2 * box.w * 0.6 * p;
    const y = box.y + i * sh;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(f.person, box.x, y, box.w, sh + 1, box.x + off, y, box.w, sh + 1);
    ctx.restore();
  }
  const glow = Math.sin(Math.PI * p);
  ctx.save();
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 ? `rgba(0,255,240,${0.55 * glow})` : `rgba(255,0,170,${0.55 * glow})`;
    const w = box.w * (0.1 + rnd(seed, 300 + i + tick) * 0.4);
    ctx.fillRect(box.x + rnd(seed, 400 + i + tick) * box.w - w / 2, box.y + rnd(seed, 500 + i + tick) * box.h, w, 4 + rnd(seed, 600 + i) * 10);
  }
  ctx.fillStyle = `rgba(0,0,0,${0.25 * glow})`;
  for (let y = box.y; y < box.y + box.h; y += 4) ctx.fillRect(box.x - box.w * 0.3, y, box.w * 1.6, 1);
  ctx.restore();
}

function zap(f: Frame): void {
  const { ctx, p, box, W, seed, now } = f;
  const side = rnd(seed, 1) < 0.5 ? -1 : 1;
  const e = smooth(p);
  for (let k = 4; k >= 1; k--) drawPerson(f, (1 - p) * 0.18, { dx: side * e * W * 0.7 * (k / 5), sx: 1 + 2 * p * (k / 5) });
  drawPerson(f, 1 - p, { dx: side * e * W * 0.7, sx: 1 + 2 * p });
  const glow = Math.sin(Math.PI * p);
  ctx.save();
  ctx.strokeStyle = `rgba(255,225,77,${glow})`;
  ctx.shadowColor = '#ffe14d';
  ctx.shadowBlur = 16;
  ctx.lineWidth = 3;
  const tick = Math.floor(now / 50);
  for (let b = 0; b < 3; b++) {
    ctx.beginPath();
    let x = box.x + rnd(seed, b + tick * 7) * box.w;
    ctx.moveTo(x, box.y);
    for (let s = 1; s <= 8; s++) {
      x += (rnd(seed, b * 20 + s + tick * 13) - 0.5) * box.w * 0.35;
      ctx.lineTo(x, box.y + (s / 8) * box.h);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function scatter(f: Frame): void {
  const { ctx, p, box, W, H, seed } = f;
  const cell = Math.max(8, Math.round(box.w / 26));
  const cols = Math.ceil(box.w / cell);
  const rows = Math.ceil(box.h / cell);
  for (let gy = 0; gy < rows; gy++) {
    const delay = (gy / rows) * 0.35;
    const k = clamp((p - delay) / 0.65);
    for (let gx = 0; gx < cols; gx++) {
      const sx = box.x + gx * cell;
      const sy = box.y + gy * cell;
      if (k <= 0) {
        ctx.drawImage(f.person, sx, sy, cell, cell, sx, sy, cell, cell);
        continue;
      }
      if (k >= 1) continue;
      const i = gy * cols + gx;
      const e = k ** 1.5;
      const dx = (rnd(seed, i) - 0.5) * 2 * W * 0.5 * e;
      const dy = -(0.2 + rnd(seed, i + 9999)) * H * 0.6 * e;
      const s = cell * (1 - k * 0.5);
      ctx.globalAlpha = 1 - k;
      ctx.drawImage(f.person, sx, sy, cell, cell, sx + dx, sy + dy, s, s);
    }
  }
  ctx.globalAlpha = 1;
}

function poof(f: Frame): void {
  const { ctx, p, box } = f;
  const squash = smooth(p / 0.45);
  drawPerson(f, 1 - squash, { sy: 1 - squash, sx: 1 + 0.4 * squash, oy: box.y + box.h });
  const k = clamp((p - 0.2) / 0.3);
  const pop = k < 1 ? k * (1 + 0.3 * Math.sin(k * Math.PI)) : 1;
  const alpha = clamp((1 - p) / 0.15);
  const R = box.h * 0.45 * pop;
  if (R <= 1 || alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  for (let i = 0; i < 28; i++) {
    const r = i % 2 ? R * 0.62 : R;
    const a = (i / 28) * Math.PI * 2;
    ctx.lineTo(box.cx + Math.cos(a) * r, box.cy + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = '#ffd23f';
  ctx.strokeStyle = '#141414';
  ctx.lineWidth = 6;
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(box.cx, box.cy, R * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

const DRAW: Record<FxId, (f: Frame) => void> = { crows, smoke, flash, beam, swirl, ring, glitch, zap, scatter, poof };

// ---------- The picture pipeline ----------

export class Teleporter {
  readonly output: MediaStreamTrack;
  private readonly W: number;
  private readonly H: number;
  private readonly mh: number;
  private readonly out: CanvasRenderingContext2D;
  private readonly person: [HTMLCanvasElement, CanvasRenderingContext2D];
  private readonly fill: [HTMLCanvasElement, CanvasRenderingContext2D];
  private readonly plate: [HTMLCanvasElement, CanvasRenderingContext2D];
  private readonly bg: [HTMLCanvasElement, CanvasRenderingContext2D];
  private readonly mask: [HTMLCanvasElement, CanvasRenderingContext2D];
  private readonly fat: [HTMLCanvasElement, CanvasRenderingContext2D];
  private readonly small: [HTMLCanvasElement, CanvasRenderingContext2D];
  private readonly maskImg: ImageData;
  private readonly conf: Float32Array;
  private invert = false;
  private box: Box;
  private plateReady = false;
  private phase: Phase = 'idle';
  private effect: FxId = 'crows';
  private started = 0;
  private seed = 1;
  private pts: Array<[number, number]> = [];
  private lastWarm = 0;
  private lastSeg = 0;
  private done: (() => void) | null = null;
  private readonly timer: number;
  /** Frame timings while an effect plays, for tests and tuning. */
  readonly timing = { frames: 0, mask: 0, plate: 0, draw: 0, last: 0, gaps: [] as number[] };

  private constructor(
    readonly source: MediaStreamTrack,
    private readonly video: HTMLVideoElement,
    private readonly seg: ImageSegmenter | null,
  ) {
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 360;
    this.W = Math.min(MAX_W, vw);
    this.H = Math.round((this.W * vh) / vw);
    this.mh = Math.max(32, Math.round((MW * this.H) / this.W));
    const [outCanvas, out] = makeCanvas(this.W, this.H);
    this.out = out;
    this.person = makeCanvas(this.W, this.H);
    this.fill = makeCanvas(this.W, this.H);
    this.plate = makeCanvas(this.W, this.H);
    this.bg = makeCanvas(this.W, this.H);
    this.mask = makeCanvas(MW, this.mh);
    this.fat = makeCanvas(MW, this.mh);
    this.small = makeCanvas(MW, this.mh);
    this.maskImg = this.mask[1].createImageData(MW, this.mh);
    this.conf = new Float32Array(MW * this.mh);
    this.box = { x: this.W * 0.3, y: this.H * 0.15, w: this.W * 0.4, h: this.H * 0.85, cx: this.W / 2, cy: this.H * 0.57 };
    out.drawImage(video, 0, 0, this.W, this.H);
    this.output = outCanvas.captureStream(30).getVideoTracks()[0];
    // Tells the call to keep the frame rate up rather than the sharpness while things move fast.
    this.output.contentHint = 'motion';
    this.timer = window.setInterval(this.tick, FRAME_MS);
  }

  /** Loads the model (or a stand-in oval for tests) and starts watching the camera. */
  static async create(source: MediaStreamTrack, fake = false): Promise<Teleporter> {
    const seg = fake ? null : await model();
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = new MediaStream([source]);
    await video.play();
    if (!video.videoWidth) {
      await new Promise<void>((resolve) => {
        const t = window.setTimeout(resolve, 3000);
        video.addEventListener('loadeddata', () => {
          clearTimeout(t);
          resolve();
        }, { once: true });
      });
    }
    return new Teleporter(source, video, seg);
  }

  get gone(): boolean {
    return this.phase === 'gone';
  }

  get busy(): boolean {
    return this.phase === 'out' || this.phase === 'in';
  }

  /** Plays the effect and leaves you gone. Resolves when the animation ends. */
  vanish(effect: FxId): Promise<void> {
    if (this.phase !== 'idle') return Promise.resolve();
    this.effect = effect;
    return this.run('out');
  }

  /** Plays the effect backwards and brings you back. */
  appear(): Promise<void> {
    if (this.phase !== 'gone') return Promise.resolve();
    return this.run('in');
  }

  stop(): void {
    clearInterval(this.timer);
    this.output.stop();
    this.video.srcObject = null;
    this.phase = 'idle';
    this.finish();
  }

  private run(phase: 'out' | 'in'): Promise<void> {
    this.finish();
    this.seed = (Math.random() * 2 ** 31) | 0;
    this.pts = this.samplePoints();
    // Vanishing starts a moment late: the picture switches to this one first, so friends see the whole burst.
    this.started = performance.now() + (phase === 'out' ? LEAD_MS : 0);
    this.phase = phase;
    return new Promise<void>((resolve) => {
      this.done = resolve;
    });
  }

  private finish(): void {
    const done = this.done;
    this.done = null;
    done?.();
  }

  private readonly tick = (): void => {
    if (this.video.readyState < 2 || this.source.readyState !== 'live') return;
    const now = performance.now();
    const active = this.phase !== 'idle';
    if (!active && now - this.lastWarm < WARM_MS) return;
    this.lastWarm = now;
    try {
      const fresh = !active || now - this.lastSeg >= SEG_MS;
      if (fresh) {
        this.lastSeg = now;
        this.readMask(now);
      }
      const t1 = performance.now();
      if (fresh) this.updatePlate(active);
      const t2 = performance.now();
      if (active) this.compose(now);
      if (active) {
        const t3 = performance.now();
        const m = this.timing;
        if (m.last) m.gaps.push(now - m.last);
        m.last = now;
        m.frames++;
        m.mask += t1 - now;
        m.plate += t2 - t1;
        m.draw += t3 - t2;
      } else this.timing.last = 0;
    } catch (err) {
      console.warn('Camera effect frame failed:', err);
    }
  };

  private readMask(now: number): void {
    const [small, sctx] = this.small;
    sctx.drawImage(this.video, 0, 0, MW, this.mh);
    const n = this.conf.length;
    if (this.seg) {
      const res = this.seg.segmentForVideo(small, now);
      const masks = res.confidenceMasks ?? [];
      const m = masks[masks.length > 1 ? 1 : 0];
      if (m) this.conf.set(m.getAsFloat32Array().subarray(0, n));
      res.close();
      // Some builds of the model answer "background" rather than "person": the person is usually in the
      // middle, so compare the middle with the corners and flip when they disagree strongly.
      const mid = this.conf[Math.floor(this.mh * 0.6) * MW + MW / 2];
      const corners = (this.conf[0] + this.conf[MW - 1]) / 2;
      if (corners - mid > 0.5) this.invert = true;
      else if (mid - corners > 0.5) this.invert = false;
    } else {
      // Test stand-in: an oval where a person would sit.
      for (let y = 0; y < this.mh; y++) {
        for (let x = 0; x < MW; x++) {
          const dx = (x / MW - 0.5) / 0.18;
          const dy = (y / this.mh - 0.62) / 0.42;
          this.conf[y * MW + x] = dx * dx + dy * dy < 1 ? 1 : 0;
        }
      }
    }
    const data = this.maskImg.data;
    let minX = MW;
    let minY = this.mh;
    let maxX = -1;
    let maxY = -1;
    for (let i = 0; i < n; i++) {
      const c = this.invert ? 1 - this.conf[i] : this.conf[i];
      this.conf[i] = c;
      data[i * 4 + 3] = Math.round(smooth((c - 0.3) / 0.4) * 255);
      if (c > 0.5) {
        const x = i % MW;
        const y = (i / MW) | 0;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    this.mask[1].putImageData(this.maskImg, 0, 0);
    const [, fctx] = this.fat;
    fctx.clearRect(0, 0, MW, this.mh);
    fctx.filter = 'blur(2px)';
    fctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) fctx.drawImage(this.mask[0], 0, 0);
    fctx.globalCompositeOperation = 'source-over';
    fctx.filter = 'none';
    if (maxX > minX && maxY > minY) {
      const sx = this.W / MW;
      const sy = this.H / this.mh;
      const next = { x: minX * sx, y: minY * sy, w: (maxX - minX + 1) * sx, h: (maxY - minY + 1) * sy };
      const b = this.box;
      const mix = (a: number, z: number): number => a + (z - a) * 0.35;
      const x = mix(b.x, next.x);
      const y = mix(b.y, next.y);
      const w = mix(b.w, next.w);
      const h = mix(b.h, next.h);
      this.box = { x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
    }
  }

  /** Keeps a picture of the room behind you, from the parts of each frame where you are not. */
  private updatePlate(active: boolean): void {
    const { W, H } = this;
    const [bgCanvas, bctx] = this.bg;
    bctx.globalCompositeOperation = 'source-over';
    bctx.clearRect(0, 0, W, H);
    bctx.drawImage(this.video, 0, 0, W, H);
    bctx.globalCompositeOperation = 'destination-out';
    bctx.drawImage(this.fat[0], 0, 0, W, H);
    bctx.drawImage(this.fat[0], 0, 0, W, H);
    bctx.globalCompositeOperation = 'source-over';
    const [, pctx] = this.plate;
    if (!this.plateReady) {
      // The first picture has a hole where you sit. Fill it from ever smaller copies of the room: shrinking
      // averages the colours around the hole into it, so the gap takes on the room's own colours, not a shadow.
      pctx.clearRect(0, 0, W, H);
      pctx.drawImage(bgCanvas, 0, 0);
      pctx.globalCompositeOperation = 'destination-over';
      pctx.imageSmoothingQuality = 'high';
      let level: HTMLCanvasElement = bgCanvas;
      for (let w = Math.round(W / 4); w >= 1; w = w > 1 ? Math.max(1, Math.round(w / 2)) : 0) {
        const [next, nctx] = makeCanvas(w, Math.max(1, Math.round((w * H) / W)));
        nctx.imageSmoothingQuality = 'high';
        nctx.drawImage(level, 0, 0, next.width, next.height);
        pctx.drawImage(next, 0, 0, W, H);
        level = next;
        if (w === 1) break;
      }
      // Whatever is still see-through gets the room's average colour, fully solid.
      const [r, g, b] = level.getContext('2d')?.getImageData(0, 0, 1, 1).data ?? [28, 31, 38];
      pctx.fillStyle = `rgb(${r},${g},${b})`;
      pctx.fillRect(0, 0, W, H);
      pctx.globalCompositeOperation = 'source-over';
      this.plateReady = true;
      return;
    }
    pctx.globalAlpha = active ? 0.35 : 0.6;
    pctx.drawImage(bgCanvas, 0, 0);
    pctx.globalAlpha = 1;
  }

  private compose(now: number): void {
    const { W, H } = this;
    const [personCanvas, pc] = this.person;
    pc.globalCompositeOperation = 'source-over';
    pc.clearRect(0, 0, W, H);
    pc.drawImage(this.video, 0, 0, W, H);
    pc.globalCompositeOperation = 'destination-in';
    pc.drawImage(this.mask[0], 0, 0, W, H);
    pc.globalCompositeOperation = 'source-over';
    const [fillCanvas, fc] = this.fill;
    fc.globalCompositeOperation = 'source-over';
    fc.clearRect(0, 0, W, H);
    fc.drawImage(this.plate[0], 0, 0);
    fc.globalCompositeOperation = 'destination-in';
    fc.drawImage(this.fat[0], 0, 0, W, H);
    fc.globalCompositeOperation = 'source-over';
    const ctx = this.out;
    ctx.drawImage(this.video, 0, 0, W, H);
    ctx.drawImage(fillCanvas, 0, 0);
    if (this.phase !== 'out' && this.phase !== 'in') return;
    const t = clamp((now - this.started) / (DURATION[this.effect] ?? ANIM_MS));
    const p = this.phase === 'out' ? t : 1 - t;
    ctx.save();
    DRAW[this.effect]({ ctx, person: personCanvas, pctx: pc, W, H, box: this.box, p, seed: this.seed, now, pts: this.pts });
    ctx.restore();
    if (t >= 1) {
      this.phase = this.phase === 'out' ? 'gone' : 'idle';
      this.finish();
    }
  }

  private samplePoints(): Array<[number, number]> {
    const pts: Array<[number, number]> = [];
    const seed = this.seed;
    for (let i = 0; pts.length < 90 && i < 1200; i++) {
      const u = rnd(seed, 2000 + i * 2);
      const v = rnd(seed, 2001 + i * 2);
      const mx = Math.floor(((this.box.x + u * this.box.w) / this.W) * MW);
      const my = Math.floor(((this.box.y + v * this.box.h) / this.H) * this.mh);
      if (this.conf[my * MW + mx] > 0.5 || i > 900) pts.push([u, v]);
    }
    return pts;
  }
}

// ---------- Hand signs: vanish or come back without touching anything ----------

export type HandSign = 'Seal_Tiger' | 'Seal_Cross' | 'Seal_One' | 'Victory' | 'Open_Palm' | 'Thumb_Up';
export const HAND_SIGNS: ReadonlyArray<{ id: HandSign; name: string; how: string }> = [
  { id: 'Seal_Tiger', name: 'Tiger seal 🐯 (two hands)', how: 'Hands together, index and middle fingers of both pointing straight up, side by side.' },
  { id: 'Seal_Cross', name: 'Cross seal ✚ (two hands)', how: 'Index and middle fingers of both hands out, crossed in a plus: one hand up, one sideways.' },
  { id: 'Seal_One', name: 'One-hand seal ☝️', how: 'One hand, index and middle fingers up and pressed together, the others folded.' },
  { id: 'Victory', name: 'Peace sign ✌️', how: 'Index and middle fingers up in a V.' },
  { id: 'Open_Palm', name: 'Open hand 🖐️', how: 'Your open hand, facing the camera.' },
  { id: 'Thumb_Up', name: 'Thumbs up 👍', how: 'A thumbs up.' },
];

type Pt = { x: number; y: number };
const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
const lerpPt = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
/** How far a fingertip reaches from the wrist, against its knuckle: about 2 straight out, about 1 folded. */
const reach = (h: Pt[], knuckle: number, tip: number): number => dist(h[0], h[tip]) / Math.max(1e-6, dist(h[0], h[knuckle]));
/** Index and middle fingers out, ring and little fingers folded. */
const twoFingers = (h: Pt[]): boolean =>
  reach(h, 5, 8) > 1.5 && reach(h, 9, 12) > 1.5 && reach(h, 13, 16) < 1.4 && reach(h, 17, 20) < 1.45;
const handSize = (h: Pt[]): number => dist(h[0], h[9]);
/** Which way the two fingers point, as a unit vector (picture y grows downward). */
function pointing(h: Pt[]): Pt {
  const base = lerpPt(h[5], h[9], 0.5);
  const tip = lerpPt(h[8], h[12], 0.5);
  const len = dist(base, tip) || 1;
  return { x: (tip.x - base.x) / len, y: (tip.y - base.y) / len };
}

/**
 * Reads the ninja hand seals from the 21 points the model finds on each hand (wrist 0, then four points per
 * finger from the thumb). `aspect` is the picture's width over its height, so distances are true.
 */
export function readSeal(hands: ReadonlyArray<ReadonlyArray<Pt>>, aspect: number): HandSign | null {
  const hs = hands.filter((h) => h.length >= 21).map((h) => h.map((p) => ({ x: p.x * aspect, y: p.y })));
  const two = hs.filter(twoFingers);
  if (two.length >= 2) {
    const [a, b] = two;
    const s = (handSize(a) + handSize(b)) / 2;
    const da = pointing(a);
    const db = pointing(b);
    if (da.y < -0.6 && db.y < -0.6 && dist(a[8], b[8]) < 0.7 * s && dist(a[12], b[12]) < 0.8 * s) return 'Seal_Tiger';
    const across = Math.abs(da.x * db.x + da.y * db.y) < 0.45;
    if (across && dist(lerpPt(a[5], a[8], 0.6), lerpPt(b[5], b[8], 0.6)) < 0.8 * s) return 'Seal_Cross';
  }
  for (const h of two) if (pointing(h).y < -0.7 && dist(h[8], h[12]) < 0.35 * handSize(h)) return 'Seal_One';
  return null;
}
export const isHandSign = (v: unknown): v is HandSign => HAND_SIGNS.some((s) => s.id === v);

const GESTURE_URL =
  'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';
/** How long the sign has to be held, so a passing hand does not set it off. */
const HOLD_MS = 500;
/** After it fires, a pause before it can fire again, so one long sign is one action. */
const COOLDOWN_MS = 2500;
const LOOK_MS = 120;
const MIN_SCORE = 0.6;

type GestureModel = import('@mediapipe/tasks-vision').GestureRecognizer;
let gestureLoad: Promise<GestureModel> | null = null;

async function createGestureModel(): Promise<GestureModel> {
  const [{ GestureRecognizer }, loader, binary] = await Promise.all([
    import('@mediapipe/tasks-vision'),
    import('@mediapipe/tasks-vision/vision_wasm_internal.js?url'),
    import('@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'),
  ]);
  const fileset = { wasmLoaderPath: loader.default, wasmBinaryPath: binary.default };
  const options = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: GESTURE_URL, delegate },
    runningMode: 'VIDEO' as const,
    numHands: 2,
  });
  try {
    return await GestureRecognizer.createFromOptions(fileset, options('GPU'));
  } catch {
    return await GestureRecognizer.createFromOptions(fileset, options('CPU'));
  }
}

function gestureModel(): Promise<GestureModel> {
  gestureLoad ??= createGestureModel().catch((err) => {
    gestureLoad = null;
    throw err;
  });
  return gestureLoad;
}

/** Watches the camera for one hand sign held for half a second, on this device only. */
export class HandWatch {
  private since = 0;
  private quietUntil = 0;
  private readonly timer: number;

  private constructor(
    readonly source: MediaStreamTrack,
    private readonly video: HTMLVideoElement,
    private readonly model: GestureModel | null,
    public sign: HandSign,
    private readonly onSign: () => void,
  ) {
    this.timer = window.setInterval(this.look, LOOK_MS);
  }

  /** `fake` skips the model, for tests: they hand in what the camera "sees" with feed(). */
  static async create(source: MediaStreamTrack, sign: HandSign, onSign: () => void, fake = false): Promise<HandWatch> {
    const model = fake ? null : await gestureModel();
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = new MediaStream([source]);
    await video.play();
    return new HandWatch(source, video, model, sign, onSign);
  }

  /** One look at the camera: the sign seen now, or '' for none. */
  feed(seen: string, now = performance.now()): void {
    if (seen !== this.sign) {
      this.since = 0;
      return;
    }
    if (!this.since) this.since = now;
    if (now - this.since >= HOLD_MS && now >= this.quietUntil) {
      this.since = 0;
      this.quietUntil = now + COOLDOWN_MS;
      this.onSign();
    }
  }

  stop(): void {
    clearInterval(this.timer);
    this.video.srcObject = null;
  }

  private readonly look = (): void => {
    if (!this.model || this.video.readyState < 2 || this.source.readyState !== 'live') return;
    try {
      const now = performance.now();
      const res = this.model.recognizeForVideo(this.video, now);
      const best = res.gestures
        .map((g) => g[0])
        .filter((g) => g && g.score >= MIN_SCORE)
        .sort((a, b) => b.score - a.score)[0];
      const aspect = (this.video.videoWidth || 16) / (this.video.videoHeight || 9);
      this.feed(readSeal(res.landmarks, aspect) ?? best?.categoryName ?? '', now);
    } catch (err) {
      console.warn('Hand sign look failed:', err);
    }
  };
}
