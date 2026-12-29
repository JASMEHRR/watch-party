// Camera effects: vanish from your camera and come back, drawn on your picture so everyone in the call sees it.
// The idea comes from the Vision app's teleport effects; these are drawn from scratch for the browser.
// Google's MediaPipe selfie segmenter (Apache-2.0) finds you in the picture, on this device only. While you are
// gone the call sees your room: a picture of what is behind you, built up from the frames where you were not.
import type { FogMirror } from './fogmirror';
import { HandFigure } from './handfigure';
import type { ImageSegmenter } from '@mediapipe/tasks-vision';
import type { VisionFrame, VisionInit, VisionKind, VisionReply } from './visionworker';
import { makeVisionWorker } from './visionthread';

/** What is behind you: your real room, the room blurred a little or a lot, or a picture. */
export type Backdrop = 'none' | 'soft' | 'blur' | 'picture';

export type FxId = 'crows' | 'logswap' | 'teleport' | 'dust' | 'smoke' | 'flash' | 'beam' | 'swirl' | 'ring' | 'glitch' | 'zap' | 'scatter' | 'poof';

export const EFFECTS: ReadonlyArray<{ id: FxId; name: string }> = [
  { id: 'crows', name: 'Crows' },
  { id: 'logswap', name: 'Log swap' },
  { id: 'teleport', name: 'Teleport' },
  { id: 'dust', name: 'Dust' },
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
export const FREE_FX: readonly FxId[] = ['crows', 'logswap', 'teleport', 'dust', 'smoke', 'flash'];
export const isFxId = (v: unknown): v is FxId => EFFECTS.some((e) => e.id === v);

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite';
const ANIM_MS = 1400;
/** Effects that need longer to play out. */
const DURATION: Partial<Record<FxId, number>> = { crows: 1900, logswap: 1450, teleport: 600, dust: 1700 };
/** Before an effect runs, the background picture is kept fresh a few times a second. */
const WARM_MS = 300;
/** The plain picture runs this long before the effect starts. */
const LEAD_MS = 250;
/** The width the model looks at. */
const MW = 256;

// ---------- Slower computers and weaker cameras ----------
/** What the person picked: Auto (fits the computer), Best, or Light (for slower computers and older cameras). */
export type FxQuality = 'auto' | 'best' | 'light';
export const isFxQuality = (v: unknown): v is FxQuality => v === 'auto' || v === 'best' || v === 'light';
const TIERS = {
  best: { edges: 384, maxW: 960, segMs: 60, frameMs: 33, crows: 110, feathers: 44, dust: 128, lookMs: 120 },
  medium: { edges: 288, maxW: 640, segMs: 90, frameMs: 33, crows: 75, feathers: 30, dust: 96, lookMs: 160 },
  light: { edges: 192, maxW: 480, segMs: 140, frameMs: 50, crows: 45, feathers: 18, dust: 64, lookMs: 240 },
} as const;
export type FxTier = keyof typeof TIERS;
const TIER_ORDER: readonly FxTier[] = ['best', 'medium', 'light'];
const LEARNED_KEY = 'wp-fx-tier-learned';
let quality: FxQuality = 'auto';
let tier: FxTier = startTier();

/** A first guess from the computer, before anything is measured; then what an earlier session learned. */
function startTier(): FxTier {
  try {
    const learned = localStorage.getItem(LEARNED_KEY);
    if (learned === 'best' || learned === 'medium' || learned === 'light') return learned;
  } catch {
    // Storage can be off (private windows); the guess below still works.
  }
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  if (cores <= 2 || memory <= 2) return 'light';
  if (cores <= 4 || memory <= 4) return 'medium';
  return 'best';
}

export function setFxQuality(q: FxQuality): void {
  quality = q;
  tier = q === 'best' ? 'best' : q === 'light' ? 'light' : startTier();
}

/** The level in use now. */
export const fxTier = (): FxTier => tier;

/** Auto only: one step lighter when frames take too long, remembered for next time. */
function stepDown(): boolean {
  if (quality !== 'auto') return false;
  const next = TIER_ORDER[TIER_ORDER.indexOf(tier) + 1];
  if (!next) return false;
  tier = next;
  try {
    localStorage.setItem(LEARNED_KEY, next);
  } catch {
    // Not remembered, but still used for this session.
  }
  return true;
}

// ---------- Afterimage: edge stamps in a feedback loop ----------
/** A copy is stamped every 6 frames and the hue turns 10 degrees each time; the copies fade a little each frame. */
/** Afterimage: a copy every 70 ms, kept for 560 ms, in a run of neon colours. */
const TRAIL_EVERY_MS = 70;
const TRAIL_LIFE_MS = 560;
const TRAIL_COPIES = 8;
const TRAIL_COLOURS = ['rgba(0,255,200,0.75)', 'rgba(0,170,255,0.75)', 'rgba(130,90,255,0.75)', 'rgba(255,60,240,0.75)', 'rgba(255,80,80,0.75)', 'rgba(255,210,60,0.75)', 'rgba(150,255,60,0.75)'];

/** The two trail looks: coloured copies of you, or neon outlines in a feedback loop. */
export type TrailStyle = 'ghost' | 'neon';
export const TRAIL_STYLES: ReadonlyArray<{ id: TrailStyle; name: string }> = [
  { id: 'ghost', name: 'Afterimage' },
  { id: 'neon', name: 'Neon echo' },
];
export const isTrailStyle = (v: unknown): v is TrailStyle => v === 'ghost' || v === 'neon';

// Neon echo
const TRAIL_EVERY = 6;
const TRAIL_HUE_STEP = 10;
const TRAIL_FADE = 0.05;
/** How strong an edge has to be before it shows (the Threshold step), on a 0 to 255 scale. */
const EDGE_MIN = 28;
/** The room's lines need a stronger edge, so a busy room does not fill with green noise. */
const ROOM_EDGE_MIN = 44;
/** How strongly each stamp fills your shape with its colour (the outline is drawn brighter on top). */
const NEON_FILL = 0.1;

interface Edges {
  w: number;
  h: number;
  src: [HTMLCanvasElement, CanvasRenderingContext2D];
  alpha: [HTMLCanvasElement, CanvasRenderingContext2D];
  person: [HTMLCanvasElement, CanvasRenderingContext2D];
  room: [HTMLCanvasElement, CanvasRenderingContext2D];
  lum: Float32Array;
  mag: Float32Array;
  img: ImageData;
}

function makeEdges(w: number, h: number): Edges {
  const src = makeCanvas(w, h);
  const person = makeCanvas(w, h);
  return {
    w,
    h,
    src,
    alpha: makeCanvas(w, h),
    person,
    room: makeCanvas(w, h),
    lum: new Float32Array(w * h),
    mag: new Float32Array(w * h),
    img: person[1].createImageData(w, h),
  };
}

/** Sobel edge strength of lum, written into mag (0 at the border). */
function sobel(lum: Float32Array, mag: Float32Array, w: number, h: number): void {
  mag.fill(0);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const tl = lum[i - w - 1], t = lum[i - w], tr = lum[i - w + 1];
      const l = lum[i - 1], r = lum[i + 1];
      const bl = lum[i + w - 1], b = lum[i + w], br = lum[i + w + 1];
      const gx = tr + 2 * r + br - tl - 2 * l - bl;
      const gy = bl + 2 * b + br - tl - 2 * t - tr;
      mag[i] = Math.sqrt(gx * gx + gy * gy);
    }
  }
}

/** Neon ramp: dark to the hue's full colour to white for the strongest edges. Returns [r, g, b]. */
function ramp(hue: number, v: number): [number, number, number] {
  const h = hue / 60;
  const c = 255;
  const x = c * (1 - Math.abs((h % 2) - 1));
  const [r, g, b] = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
  const white = Math.max(0, v - 0.75) / 0.25;
  const k = Math.min(1, v / 0.75);
  return [(r + (255 - r) * white) * k, (g + (255 - g) * white) * k, (b + (255 - b) * white) * k];
}

/** One stamp: the person's edges in the hue of the moment, the room's edges in green. */
function stampEdges(e: Edges, video: CanvasImageSource, mask: HTMLCanvasElement, hue: number): void {
  const { w, h, lum, mag, img } = e;
  const [, sx] = e.src;
  sx.drawImage(video, 0, 0, w, h);
  const px = sx.getImageData(0, 0, w, h).data;
  const [, ax] = e.alpha;
  ax.clearRect(0, 0, w, h);
  ax.drawImage(mask, 0, 0, w, h);
  const al = ax.getImageData(0, 0, w, h).data;
  const d = img.data;
  for (const part of ['person', 'room'] as const) {
    const inside = part === 'person';
    for (let i = 0; i < w * h; i++) {
      const a = al[i * 4 + 3] / 255;
      // The cut-out (the Inside step): only this part's pixels, the rest black, so its outline counts as an edge.
      lum[i] = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) * (inside ? a : 1 - a);
    }
    sobel(lum, mag, w, h);
    for (let i = 0; i < w * h; i++) {
      const edge = Math.min(1, Math.max(0, (mag[i] / 4 - (inside ? EDGE_MIN : ROOM_EDGE_MIN)) / 100));
      // Your whole shape in the stamp's colour, with the outline and features brighter: coloured copies of you.
      const v = inside ? Math.max(edge, (al[i * 4 + 3] / 255) * NEON_FILL) : edge * 0.7;
      const [r, g, b] = inside ? ramp(hue, v) : [0, 255 * v, 70 * v];
      d[i * 4] = r;
      d[i * 4 + 1] = g;
      d[i * 4 + 2] = b;
      d[i * 4 + 3] = v > 0 ? 255 : 0;
    }
    // putImageData ignores blending, so go through the spare canvas and add it on top of the loop.
    sx.putImageData(img, 0, 0);
    e[part][1].drawImage(e.src[0], 0, 0);
  }
}


/** Safari draws canvas blur only in newer versions: check once and use a stand-in where it is missing. */
const canBlur = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

/**
 * A steady timer. Browsers slow page timers down to once a second in a background tab, which would freeze the
 * camera the others see; a timer inside a worker keeps its pace. Falls back to a page timer where workers are blocked.
 */
class Ticker {
  private worker: Worker | null = null;
  private timer = 0;

  constructor(private ms: number, private readonly fn: () => void) {
    // Call sites lock workers down, and browsers do not slow a tab that is using the camera, so the extension
    // uses a plain timer.
    if (__OPI_EXT__) {
      this.start();
      return;
    }
    try {
      const src = 'let t=0;onmessage=(e)=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),e.data)}';
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      this.worker = new Worker(url);
      URL.revokeObjectURL(url);
      this.worker.onmessage = () => this.fn();
      this.worker.onerror = () => this.fallback();
    } catch {
      this.worker = null;
    }
    this.start();
  }

  set pace(ms: number) {
    if (ms === this.ms) return;
    this.ms = ms;
    this.start();
  }

  stop(): void {
    this.ms = 0;
    clearInterval(this.timer);
    this.worker?.terminate();
    this.worker = null;
  }

  private start(): void {
    clearInterval(this.timer);
    if (this.worker) this.worker.postMessage(this.ms);
    else if (this.ms > 0) this.timer = window.setInterval(this.fn, this.ms);
  }

  private fallback(): void {
    this.worker?.terminate();
    this.worker = null;
    this.start();
  }
}

/**
 * A hidden video for reading the camera. Safari only keeps decoding a video that is on the page, so it is
 * placed out of sight rather than left off the page.
 */
async function hiddenVideo(source: MediaStreamTrack): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('aria-hidden', 'true');
  video.style.cssText = 'position:fixed;left:-10px;top:-10px;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.append(video);
  video.srcObject = new MediaStream([source]);
  await video.play();
  return video;
}

function dropVideo(video: HTMLVideoElement): void {
  video.srcObject = null;
  video.remove();
}

/**
 * Where the models and their runtime come from. The site loads its own copies; the browser extension hands in
 * the ones packed inside it (web pages like Meet do not let an extension load outside scripts).
 */
export interface VisionFiles {
  fileset: () => Promise<{ wasmLoaderPath: string; wasmBinaryPath: string }>;
  segmenter: string;
  gesture: string;
  /** Runs before each model is made (the extension puts the runtime back in place here). */
  before?: () => void;
}

function siteFileset(): Promise<{ wasmLoaderPath: string; wasmBinaryPath: string }> {
  // The extension build leaves the site's copies out entirely (it packs its own).
  return __OPI_EXT__
    ? Promise.reject(new Error('The extension must call useVisionFiles first.'))
    : Promise.all([
        import('@mediapipe/tasks-vision/vision_wasm_internal.js?url'),
        import('@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'),
      ]).then(([loader, binary]) => ({ wasmLoaderPath: loader.default, wasmBinaryPath: binary.default }));
}

/** The 15 MB AI runtime comes from a free public CDN on the live site (the same file, same version); ours is the spare. */
const RUNTIME_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm/vision_wasm_internal.wasm';
let runtime: Promise<string | null> | null = null;
async function liveFileset(): Promise<{ wasmLoaderPath: string; wasmBinaryPath: string }> {
  if (__OPI_EXT__ || location.hostname !== 'onepieceit.vercel.app') return siteFileset();
  runtime ??= fetch(RUNTIME_CDN, { method: 'HEAD', signal: AbortSignal.timeout(4000) }).then((r) => (r.ok ? RUNTIME_CDN : null), () => null);
  const [own, cdn] = await Promise.all([siteFileset(), runtime]);
  return cdn ? { ...own, wasmBinaryPath: cdn } : own;
}

let files: VisionFiles = { fileset: liveFileset, segmenter: MODEL_URL, gesture: '' };

export function useVisionFiles(f: VisionFiles): void {
  files = f;
}

/** Models are made one at a time: the runtime is shared and is cleared after each one is made. */
let visionQueue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(make: () => Promise<T>): Promise<T> {
  const next = visionQueue.then(make, make);
  visionQueue = next.catch(() => undefined);
  return next;
}

// ---------- Models in a background thread ----------
/**
 * A model running in its own thread (src/visionworker.ts). Frames go in only while it is free; take() hands back
 * the newest answer once. Reading the model's answer back from the graphics chip stalls whichever thread does it,
 * so doing it here keeps the page smooth.
 */
export class OffThread<R> {
  private busy = false;
  private latest: R | null = null;
  private dead = false;

  private constructor(private worker: Worker) {
    this.listen(worker);
  }

  private listen(worker: Worker): void {
    worker.addEventListener('message', (e: MessageEvent<VisionReply>) => {
      if (worker !== this.worker) return;
      const m = e.data;
      if (m.type === 'mask') this.latest = m.mask as R | null;
      else if (m.type === 'hands') this.latest = { landmarks: m.landmarks, gestures: m.gestures } as R;
      else if (m.type === 'objects') this.latest = m.items as R;
      else if (m.type === 'faces') this.latest = m.faces as R;
      if (m.type === 'mask' || m.type === 'hands' || m.type === 'objects' || m.type === 'faces' || m.type === 'failed') this.busy = false;
    });
    worker.addEventListener('error', () => {
      if (worker === this.worker) this.dead = true;
    });
  }

  /** Carries on with another copy of the same model, and stops the one used so far. */
  handOver(to: OffThread<R>): void {
    const old = this.worker;
    this.worker = to.worker;
    this.listen(this.worker);
    this.busy = false;
    this.dead = to.dead;
    old.terminate();
  }

  static async start<R>(kind: VisionKind, model: string, light = false, on?: 'GPU' | 'CPU'): Promise<OffThread<R>> {
    if (__OPI_EXT__ || typeof Worker === 'undefined' || typeof createImageBitmap === 'undefined') throw new Error('no background threads here');
    const fs = await files.fileset();
    const abs = (u: string): string => new URL(u, location.href).href;
    const worker = makeVisionWorker();
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('the background model took too long to start')), 45_000);
      worker.addEventListener('message', function first(e: MessageEvent<VisionReply>) {
        if (e.data.type !== 'ready' && e.data.type !== 'error') return;
        window.clearTimeout(timer);
        worker.removeEventListener('message', first);
        if (e.data.type === 'ready') resolve();
        else reject(new Error(e.data.message));
      });
      worker.addEventListener('error', (e) => {
        window.clearTimeout(timer);
        reject(new Error(e.message || 'the background thread failed'));
      });
      const init: VisionInit = { type: 'init', kind, loader: abs(fs.wasmLoaderPath), wasm: abs(fs.wasmBinaryPath), model: abs(model), light, on };
      worker.postMessage(init);
    }).catch((err: unknown) => {
      worker.terminate();
      throw err;
    });
    return new OffThread<R>(worker);
  }

  get alive(): boolean {
    return !this.dead;
  }

  /** Sends a frame if the thread is free, scaled to the given size. */
  send(src: HTMLCanvasElement | HTMLVideoElement, t: number, width: number, height: number): void {
    if (this.busy || this.dead) return;
    this.busy = true;
    createImageBitmap(src, { resizeWidth: width, resizeHeight: height, resizeQuality: 'low' })
      .then((bitmap) => {
        const msg: VisionFrame = { type: 'frame', bitmap, t };
        this.worker.postMessage(msg, [bitmap]);
      })
      .catch(() => {
        this.busy = false;
      });
  }

  take(): R | null {
    const r = this.latest;
    this.latest = null;
    return r;
  }
}

export type HandsResult = { landmarks: Pt3[][]; gestures: Array<Array<{ categoryName: string; score: number }>> };
type Pt3 = { x: number; y: number; z: number };

let segThread: Promise<OffThread<Float32Array> | null> | null = null;
/**
 * Finds you on the processor at once, while the graphics chip gets ready; then the chip takes over. Measured on a
 * laptop (Intel UHD): first picture 0.2 s against 6.4 s, each one after that 31 ms against 13 ms.
 */
async function quickSegmenter(): Promise<OffThread<Float32Array>> {
  const now = await OffThread.start<Float32Array>('seg', files.segmenter, false, 'CPU').catch(() => null);
  if (!now) return OffThread.start<Float32Array>('seg', files.segmenter);
  OffThread.start<Float32Array>('seg', files.segmenter, false, 'GPU').then(
    (chip) => now.handOver(chip),
    (err: unknown) => console.info('Camera effects: staying on the processor.', err),
  );
  return now;
}

/** The cut-out model in a background thread, or null where that cannot run (then it runs on the page). */
function segmenterThread(): Promise<OffThread<Float32Array> | null> {
  segThread ??= quickSegmenter().catch((err: unknown) => {
    console.info('Camera effects: background model unavailable, using the page instead.', err);
    return null;
  });
  return segThread;
}

let modelLoad: Promise<ImageSegmenter> | null = null;

async function createModel(): Promise<ImageSegmenter> {
  const [{ ImageSegmenter }, fileset] = await Promise.all([import('@mediapipe/tasks-vision'), files.fileset()]);
  const options = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: files.segmenter, delegate },
    runningMode: 'VIDEO' as const,
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  });
  return oneAtATime(async () => {
    try {
      files.before?.();
      return await ImageSegmenter.createFromOptions(fileset, options('GPU'));
    } catch {
      files.before?.();
      return await ImageSegmenter.createFromOptions(fileset, options('CPU'));
    }
  });
}

/** Starts loading the cut-out model early, so the first effect does not wait for it. */
export function preloadFx(): Promise<void> {
  return model().then(() => undefined);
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
  for (let i = 0; i < TIERS[tier].feathers; i++) {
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
  const n = TIERS[tier].crows;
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

// The next three follow the gestures of VanishCam (github.com/tanmayybuilds/VanishCam, MIT): its timings and
// shapes, redrawn here for the browser. The log is drawn here, not taken from that project.

/** A cut wooden log lying across, centred on x, y. */
function drawLog(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, rot: number): void {
  const th = len * 0.3;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  const bark = ctx.createLinearGradient(0, -th / 2, 0, th / 2);
  bark.addColorStop(0, '#8a5a32');
  bark.addColorStop(0.45, '#6b4226');
  bark.addColorStop(1, '#3e2614');
  ctx.fillStyle = bark;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(-len / 2, -th / 2, len, th, th * 0.18);
  else ctx.rect(-len / 2, -th / 2, len, th);
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,24,12,0.55)';
  ctx.lineWidth = Math.max(1, th * 0.04);
  for (let i = 0; i < 4; i++) {
    const yy = -th / 2 + (th * (i + 1)) / 5;
    ctx.beginPath();
    ctx.moveTo(-len * 0.4, yy);
    ctx.bezierCurveTo(-len * 0.1, yy - th * 0.06, len * 0.15, yy + th * 0.06, len * 0.42, yy);
    ctx.stroke();
  }
  // The cut end, with its rings
  ctx.fillStyle = '#d8a86a';
  ctx.beginPath();
  ctx.ellipse(len / 2, 0, th * 0.22, th / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,72,34,0.7)';
  for (let r = 0.2; r < 0.95; r += 0.25) {
    ctx.beginPath();
    ctx.ellipse(len / 2, 0, th * 0.22 * r, (th / 2) * r, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Where the log lands: on the floor of the picture, under where you stood. */
function logFloor(f: Frame): number {
  const len = f.box.w * 0.95;
  return Math.min(f.H - len * 0.3 * 0.55, Math.max(f.box.cy, f.box.y + f.box.h - len * 0.15));
}

function smokeBurst(f: Frame, p: number): void {
  const { box } = f;
  const size = Math.min(box.h * 0.75, box.w * 1.6);
  const expansion = Math.sin(Math.min(1, p * 1.6) * Math.PI * 0.5);
  const fade = Math.max(0, 1 - p) ** 1.3;
  if (fade <= 0.01) return;
  const base = size * 0.38 * (0.55 + 0.95 * expansion);
  const puffs: ReadonlyArray<[number, number, number]> = [
    [0, 0.05, 1.05], [-0.35, -0.15, 0.78], [0.35, -0.15, 0.78], [-0.55, 0.15, 0.65],
    [0.55, 0.15, 0.65], [-0.25, 0.35, 0.85], [0.25, 0.35, 0.85], [0, -0.35, 0.6],
  ];
  for (const [ox, oy, s] of puffs) {
    const px = box.cx + ox * size * (0.8 + 0.4 * expansion);
    const py = box.cy + oy * size * (0.8 + 0.4 * expansion);
    glowFill(f, px, py, base * s * 1.5, 'rgba(238,242,246,A)', Math.min(0.95, fade * 1.15));
  }
}

/** Smoke puffs up, you are gone in a blink, and a log drops where you stood. */
function logswap(f: Frame): void {
  const { p, box } = f;
  drawPerson(f, 1 - clamp(p / 0.18));
  if (p > 0.07) {
    const t = clamp((p - 0.07) / 0.55);
    const y = box.cy + (logFloor(f) - box.cy) * t * t * 0.95 + (logFloor(f) - box.cy) * 0.05 * smooth(t);
    drawLog(f.ctx, box.cx, y, box.w * 0.95, -0.12 + 0.12 * t);
  }
  smokeBurst(f, p);
}

/** While you are gone, the log lies where it landed. */
function logswapHold(f: Frame): void {
  drawLog(f.ctx, f.box.cx, logFloor(f), f.box.w * 0.95, 0);
}

/** A glow around your outline and vertical speed lines, then you blink out. */
function teleport(f: Frame): void {
  const { ctx, p, box, now, H } = f;
  const alpha = clamp(1 - p / 0.42);
  const aura = Math.sin(p * Math.PI) * 0.9;
  if (alpha > 0.01) {
    ctx.save();
    ctx.shadowColor = `rgba(80,230,255,${aura})`;
    ctx.shadowBlur = Math.max(8, box.w * 0.08);
    drawPerson(f, alpha);
    ctx.restore();
  }
  const lines = Math.sin(p * Math.PI) ** 0.7;
  if (lines > 0.05) {
    const tick = Math.floor(now / 8);
    ctx.save();
    for (let i = 0; i < Math.floor(35 * lines); i++) {
      const lx = box.x - 20 + rnd(tick, i) * (box.w + 40);
      const len = box.h * (0.4 + rnd(tick, i + 100) * 0.9);
      const ly = Math.max(0, box.y - 60) + rnd(tick, i + 200) * (box.h + 100);
      ctx.strokeStyle = rnd(tick, i + 300) < 0.65 ? `rgba(255,255,255,${lines})` : `rgba(80,230,255,${lines})`;
      ctx.lineWidth = 1 + Math.floor(rnd(tick, i + 400) * 3);
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx, Math.min(H, ly + len));
      ctx.stroke();
    }
    ctx.restore();
  }
}

// Dust: a field over the picture decides when each spot of you dissolves; the edge glows and the spots drift off.
let dustCanvas: [HTMLCanvasElement, CanvasRenderingContext2D] | null = null;
let glowCanvas: [HTMLCanvasElement, CanvasRenderingContext2D] | null = null;
let sampleCanvas: [HTMLCanvasElement, CanvasRenderingContext2D] | null = null;

function dustLayers(cw: number, ch: number): void {
  if (dustCanvas?.[0].width === cw && dustCanvas[0].height === ch) return;
  dustCanvas = makeCanvas(cw, ch);
  glowCanvas = makeCanvas(cw, ch);
  sampleCanvas = makeCanvas(cw, ch);
}

/** Soft noise in 0..1, the same for the same seed. */
function softNoise(seed: number, x: number, y: number): number {
  const gx = Math.floor(x);
  const gy = Math.floor(y);
  const fx = smooth(x - gx);
  const fy = smooth(y - gy);
  const v = (i: number, j: number): number => rnd(seed, (gx + i) * 7919 + (gy + j) * 104729);
  return (v(0, 0) * (1 - fx) + v(1, 0) * fx) * (1 - fy) + (v(0, 1) * (1 - fx) + v(1, 1) * fx) * fy;
}

function dust(f: Frame): void {
  const { ctx, p, box, W, H, seed, now } = f;
  const cw = TIERS[tier].dust;
  const ch = Math.max(8, Math.round((cw * H) / W));
  dustLayers(cw, ch);
  const [dc, dctx] = dustCanvas!;
  const [gc, gctx] = glowCanvas!;
  const sctx = sampleCanvas![1];
  sctx.clearRect(0, 0, cw, ch);
  sctx.drawImage(f.person, 0, 0, cw, ch);
  const colour = sctx.getImageData(0, 0, cw, ch).data;
  const keep = dctx.createImageData(cw, ch);
  const glow = gctx.createImageData(cw, ch);
  // Starts at once and sweeps steadily, so the first moment already shows you breaking up.
  const eased = 1.22 * p ** 0.85 - 0.1;
  const cell = W / cw;
  ctx.save();
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const i = y * cw + x;
      const px = (x + 0.5) * cell;
      const py = (y + 0.5) * cell;
      const across = clamp((px - box.x) / Math.max(1, box.w));
      const field = 0.55 * softNoise(seed, x / 9, y / 9) + 0.12 * rnd(seed, i) + 0.33 * across;
      const live = smooth((field - eased + 0.055) / 0.11);
      keep.data[i * 4 + 3] = Math.round(live * 255);
      const here = colour[i * 4 + 3] > 128;
      if (!here) continue;
      if (Math.abs(field - eased) < 0.022) {
        glow.data[i * 4] = 80;
        glow.data[i * 4 + 1] = 230;
        glow.data[i * 4 + 2] = 255;
        glow.data[i * 4 + 3] = 255;
      }
      const age = eased - field;
      if (age > 0 && age < 0.3 && rnd(seed, i + 5000) < 0.45) {
        const k = age / 0.3;
        const dx = (0.5 + rnd(seed, i + 6000)) * W * 0.35 * k + Math.sin(now / 200 + i) * 4 * k;
        const dy = -(0.2 + rnd(seed, i + 7000) * 0.6) * H * 0.3 * k;
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = k < 0.25 ? 'rgb(140,240,255)' : `rgb(${colour[i * 4]},${colour[i * 4 + 1]},${colour[i * 4 + 2]})`;
        const s = cell * (0.7 - 0.4 * k);
        ctx.fillRect(px + dx, py + dy, s, s);
      }
    }
  }
  ctx.restore();
  dctx.putImageData(keep, 0, 0);
  gctx.putImageData(glow, 0, 0);
  f.pctx.save();
  f.pctx.globalCompositeOperation = 'destination-in';
  f.pctx.drawImage(dc, 0, 0, W, H);
  f.pctx.restore();
  drawPerson(f, 1);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (canBlur) ctx.filter = 'blur(3px)';
  ctx.globalAlpha = 0.9;
  ctx.drawImage(gc, 0, 0, W, H);
  ctx.restore();
}

/** What stays on screen while you are gone. */
const HOLD: Partial<Record<FxId, (f: Frame) => void>> = { logswap: logswapHold };

const DRAW: Record<FxId, (f: Frame) => void> = { crows, logswap, teleport, dust, smoke, flash, beam, swirl, ring, glitch, zap, scatter, poof };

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
  private hasConf = false;
  /** The wire shape over your hand, when switched on; hand points come from HandWatch. */
  figure: HandFigure | null = null;
  /** The steamed-up mirror, when switched on. While on, the picture everyone gets is mirrored, so writing reads right. */
  fog: FogMirror | null = null;
  private flip: [HTMLCanvasElement, CanvasRenderingContext2D] | null = null;
  /** The browser extension sends this picture all the time, so the plain camera has to keep flowing through it. */
  passthrough = false;
  private costs: number[] = [];
  private lastStep = 0;
  private box: Box;
  private plateReady = false;
  private phase: Phase = 'idle';
  private trailOn = false;
  private edges: Edges | null = null;
  /** Which trail look plays while the trail is on. */
  trailStyle: TrailStyle = 'ghost';
  private ghosts: Array<[HTMLCanvasElement, CanvasRenderingContext2D, number]> = [];
  private spare: Array<[HTMLCanvasElement, CanvasRenderingContext2D, number]> = [];
  private lastGhost = 0;
  private ghostCount = 0;
  private trailFrame = 0;
  private hue = 0;
  private effect: FxId = 'crows';
  private started = 0;
  private seed = 1;
  private pts: Array<[number, number]> = [];
  private lastWarm = 0;
  private lastSeg = 0;
  private done: (() => void) | null = null;
  private readonly timer: Ticker;
  /** Frame timings while an effect plays, for tests and tuning. */
  readonly timing = { frames: 0, mask: 0, plate: 0, draw: 0, last: 0, gaps: [] as number[] };

  private constructor(
    readonly source: MediaStreamTrack,
    private readonly video: HTMLVideoElement,
    /** Tests: an oval stands in for the model. */
    private readonly fake: boolean,
  ) {
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 360;
    this.W = Math.min(TIERS[tier].maxW, vw);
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
    this.timer = new Ticker(TIERS[tier].frameMs, this.tick);
  }

  private seg: ImageSegmenter | null = null;
  private segOff: OffThread<Float32Array> | null = null;
  /** Settles when the cut-out model is there. */
  ready: Promise<void> = Promise.resolve();
  /** True once a person has been looked for, so there is a cut-out to use. */
  private seen = false;
  get found(): boolean {
    return this.seen;
  }
  backdrop: Backdrop = 'none';
  /** Lifts a dark picture: how much follows the light in the room, and a bright room is left alone. */
  brighten = false;
  private glow = 0;
  private glowTo = 0;
  private lastMeter = 0;
  private lit: [HTMLCanvasElement, CanvasRenderingContext2D] | null = null;
  private meter: CanvasRenderingContext2D | null = null;
  private picture: HTMLImageElement | null = null;
  private wall: [HTMLCanvasElement, CanvasRenderingContext2D] | null = null;
  private wallDone = false;
  private haze: [HTMLCanvasElement, CanvasRenderingContext2D] | null = null;
  private scene: [HTMLCanvasElement, CanvasRenderingContext2D] | null = null;

  /** Chooses what is behind you. It stays under every other effect. */
  setBackdrop(kind: Backdrop, picture: HTMLImageElement | null = null): void {
    this.backdrop = kind === 'picture' && !picture ? 'blur' : kind;
    this.picture = picture;
    this.wallDone = false;
  }

  private async loadModel(): Promise<void> {
    // A background thread where possible; the page itself where not (the extension, older browsers).
    this.segOff = await segmenterThread();
    if (!this.segOff) this.seg = await model();
  }

  /**
   * Starts watching the camera and loads the model (or a stand-in oval for tests). With `early` it does not wait for
   * the model: a chosen backdrop blurs the whole picture until you can be cut out, so the room is never shown.
   */
  static async create(source: MediaStreamTrack, fake = false, early = false): Promise<Teleporter> {
    const video = await hiddenVideo(source);
    if (!video.videoWidth) {
      await new Promise<void>((resolve) => {
        const t = window.setTimeout(resolve, 3000);
        video.addEventListener('loadeddata', () => {
          clearTimeout(t);
          resolve();
        }, { once: true });
      });
    }
    const t = new Teleporter(source, video, fake);
    if (!fake) t.ready = t.loadModel();
    if (early) t.ready.catch(() => undefined);
    else {
      try {
        await t.ready;
      } catch (err) {
        t.stop();
        throw err;
      }
    }
    return t;
  }

  get gone(): boolean {
    return this.phase === 'gone';
  }

  /** Afterimage trail: while on, the picture always goes through here and fast moves leave coloured copies. */
  get trail(): boolean {
    return this.trailOn;
  }

  set trail(on: boolean) {
    this.trailOn = on;
    this.resetTrail();
  }

  /** Clears the loop and starts the colours over (key 2 does this as it switches). */
  resetTrail(): void {
    this.spare.push(...this.ghosts);
    this.ghosts = [];
    this.trailFrame = 0;
    this.hue = 0;
    if (this.edges) for (const [c, x] of [this.edges.person, this.edges.room]) x.clearRect(0, 0, c.width, c.height);
  }

  get busy(): boolean {
    return this.phase === 'out' || this.phase === 'in';
  }

  /** Plays the effect and leaves you gone. Resolves when the animation ends. */
  /** The effect playing now, or played last. */
  get playing(): FxId {
    return this.effect;
  }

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
    this.timer.stop();
    this.output.stop();
    dropVideo(this.video);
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
    // Effects and the trail need the cut-out every few frames; the hand figure alone only draws over the camera.
    const masked = this.phase !== 'idle' || this.trailOn || this.backdrop !== 'none';
    const active = masked || !!this.figure || !!this.fog || this.brighten;
    if (!active && !this.passthrough && now - this.lastWarm < WARM_MS) return;
    try {
      if (this.brighten) this.paintLight(now);
      if (!active && this.passthrough) {
        // Nothing playing: send the plain camera, and look for the person only now and then.
        this.out.drawImage(this.video, 0, 0, this.W, this.H);
        if (now - this.lastWarm < WARM_MS) return;
      }
      const due = masked ? now - this.lastSeg >= TIERS[tier].segMs : now - this.lastWarm >= WARM_MS;
      if (due) {
        this.lastWarm = now;
        this.lastSeg = now;
      }
      // With the model in a background thread, an answer can land on any frame; use it the moment it does.
      const fresh = this.readMask(now, due);
      const t1 = performance.now();
      if (fresh) this.updatePlate(active);
      const t2 = performance.now();
      if (this.backdrop !== 'none') this.paintBackdrop(fresh);
      if (this.phase !== 'idle') this.compose(now);
      else if (this.trailOn && this.trailStyle === 'ghost') this.composeGhosts(now, fresh);
      else if (this.trailOn) this.composeTrail();
      else if (this.figure || this.fog || this.backdrop !== 'none' || this.brighten) this.out.drawImage(this.shot, 0, 0, this.W, this.H);
      this.figure?.draw(this.out, this.W, this.H, now);
      if (this.fog) this.drawFog(this.fog, now);
      if (active) {
        const t3 = performance.now();
        const m = this.timing;
        if (m.last) m.gaps.push(now - m.last);
        if (m.gaps.length > 200) m.gaps.shift();
        m.last = now;
        m.frames++;
        m.mask += t1 - now;
        m.plate += t2 - t1;
        m.draw += t3 - t2;
        this.watchCost(now, t3 - now);
      } else this.timing.last = 0;
    } catch (err) {
      console.warn('Camera effect frame failed:', err);
    }
  };

  /** The camera, or the camera made lighter. */
  private get cam(): CanvasImageSource {
    return this.brighten && this.lit ? this.lit[0] : this.video;
  }

  private paintLight(now: number): void {
    const { W, H } = this;
    if (now - this.lastMeter > 400) {
      this.lastMeter = now;
      if (!this.meter) {
        const c = document.createElement('canvas');
        c.width = 32;
        c.height = 18;
        this.meter = c.getContext('2d', { willReadFrequently: true });
      }
      if (this.meter) {
        this.meter.drawImage(this.video, 0, 0, 32, 18);
        const d = this.meter.getImageData(0, 0, 32, 18).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4) sum += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
        this.glowTo = Math.max(0, Math.min(2, (105 - sum / (d.length / 4)) / 42));
      }
    }
    this.glow += (this.glowTo - this.glow) * 0.06; // eases in, so a film's flashes on your face do not make it flicker
    const [lit, lc] = (this.lit ??= makeCanvas(W, H));
    lc.globalCompositeOperation = 'source-over';
    lc.globalAlpha = 1;
    lc.drawImage(this.video, 0, 0, W, H);
    // Screened over itself, the dark parts rise the most and the bright parts do not burn out
    lc.globalCompositeOperation = 'screen';
    for (const k of [Math.min(1, this.glow), Math.min(1, this.glow - 1)]) {
      if (k < 0.02) continue;
      lc.globalAlpha = k;
      lc.drawImage(lit, 0, 0);
    }
    lc.globalCompositeOperation = 'source-over';
    lc.globalAlpha = 1;
  }

  /** What the effects draw from: the camera, or you in front of your chosen backdrop. */
  private get shot(): CanvasImageSource {
    return this.backdrop !== 'none' && this.scene ? this.scene[0] : this.cam;
  }

  /** The room with nobody in it: the real one, or your chosen backdrop. */
  private get empty(): HTMLCanvasElement {
    return this.backdrop !== 'none' && this.wall ? this.wall[0] : this.plate[0];
  }

  /** You, cut out of the camera and laid over a blur or a picture. */
  private paintBackdrop(fresh: boolean): void {
    const { W, H } = this;
    const [wall, wc] = (this.wall ??= makeCanvas(W, H));
    const [, sc] = (this.scene ??= makeCanvas(W, H));
    if (!this.seen) {
      this.blurInto(wc, this.cam, true); // nobody cut out yet: all of it stays blurred
      sc.drawImage(wall, 0, 0);
      return;
    }
    if (this.backdrop === 'picture' && this.picture) {
      if (!this.wallDone) {
        const { naturalWidth: pw, naturalHeight: ph } = this.picture;
        const k = Math.max(W / pw, H / ph);
        wc.imageSmoothingQuality = 'high';
        wc.drawImage(this.picture, (W - pw * k) / 2, (H - ph * k) / 2, pw * k, ph * k);
        this.wallDone = true;
      }
      // The picture of the empty room has you painted out, so its blur has no glow of you around your outline.
    } else if (fresh || !this.wallDone) {
      this.blurInto(wc, this.plate[0], this.backdrop === 'blur');
      this.wallDone = true;
    }
    const [personCanvas, pc] = this.person;
    pc.globalCompositeOperation = 'source-over';
    pc.clearRect(0, 0, W, H);
    pc.drawImage(this.cam, 0, 0, W, H);
    pc.globalCompositeOperation = 'destination-in';
    pc.drawImage(this.mask[0], 0, 0, W, H);
    pc.globalCompositeOperation = 'source-over';
    sc.drawImage(wall, 0, 0);
    sc.drawImage(personCanvas, 0, 0);
  }

  private blurInto(to: CanvasRenderingContext2D, src: CanvasImageSource, strong: boolean): void {
    const { W, H } = this;
    // Blurred small and drawn large: it looks the same and costs a fraction.
    const w = Math.max(8, Math.round(W / (canBlur ? 4 : strong ? 24 : 12)));
    const h = Math.max(4, Math.round((w * H) / W));
    if (!this.haze || this.haze[0].width !== w) this.haze = makeCanvas(w, h);
    const [haze, hc] = this.haze;
    const r = canBlur ? w * (strong ? 0.024 : 0.009) : 0;
    const m = Math.ceil(r * 3); // past the edges, where a blur would fade out
    if (canBlur) hc.filter = `blur(${r.toFixed(2)}px)`;
    hc.imageSmoothingQuality = 'high';
    hc.drawImage(src, -m, -m, w + 2 * m, h + 2 * m);
    hc.filter = 'none';
    to.imageSmoothingQuality = 'high';
    to.drawImage(haze, 0, 0, W, H);
  }

  /** Mirrors the picture, then lays the fog over it. */
  private drawFog(fog: FogMirror, now: number): void {
    this.flip ??= makeCanvas(this.W, this.H);
    const [flipCanvas, f] = this.flip;
    f.setTransform(-1, 0, 0, 1, this.W, 0);
    f.drawImage(this.out.canvas, 0, 0);
    this.out.drawImage(flipCanvas, 0, 0);
    fog.update(now);
    fog.paint(this.out, flipCanvas, this.W, this.H);
  }

  /** Updates the cut-out; true when there is a new one. `send` says a new look at the camera is due. */
  private readMask(now: number, send: boolean): boolean {
    const [small, sctx] = this.small;
    const n = this.conf.length;
    if (this.segOff?.alive) {
      if (send) {
        sctx.drawImage(this.cam, 0, 0, MW, this.mh);
        this.segOff.send(small, now, MW, this.mh);
      }
      const next = this.segOff.take();
      if (!next || next.length < n) return false;
      const conf = this.conf;
      if (this.hasConf) for (let i = 0; i < n; i++) conf[i] = next[i] * 0.65 + conf[i] * 0.35;
      else conf.set(next.subarray(0, n));
      this.hasConf = true;
      this.checkInvert();
    } else if (this.seg) {
      if (!send) return false;
      sctx.drawImage(this.cam, 0, 0, MW, this.mh);
      const res = this.seg.segmentForVideo(small, now);
      const masks = res.confidenceMasks ?? [];
      const m = masks[masks.length > 1 ? 1 : 0];
      if (m) {
        // Weaker cameras give a noisy picture and the outline flickers: blend in a little of the last frame.
        const next = m.getAsFloat32Array();
        const conf = this.conf;
        if (this.hasConf) for (let i = 0; i < n; i++) conf[i] = next[i] * 0.65 + conf[i] * 0.35;
        else conf.set(next.subarray(0, n));
        this.hasConf = true;
      }
      res.close();
      this.checkInvert();
    } else {
      if (!send || !this.fake) return false;
      // Test stand-in: an oval where a person would sit (a test can move it sideways with opiFxFakeX).
      const cx = (globalThis as { opiFxFakeX?: number }).opiFxFakeX ?? 0.5;
      for (let y = 0; y < this.mh; y++) {
        for (let x = 0; x < MW; x++) {
          const dx = (x / MW - cx) / 0.18;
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
    this.seen = true;
    const [, fctx] = this.fat;
    fctx.clearRect(0, 0, MW, this.mh);
    fctx.globalCompositeOperation = 'lighter';
    if (canBlur) {
      fctx.filter = 'blur(2px)';
      for (let i = 0; i < 3; i++) fctx.drawImage(this.mask[0], 0, 0);
      fctx.filter = 'none';
    } else {
      // No canvas blur (older Safari): widen the outline by drawing it nudged every way instead.
      for (let dy = -2; dy <= 2; dy += 2) for (let dx = -2; dx <= 2; dx += 2) fctx.drawImage(this.mask[0], dx, dy);
    }
    fctx.globalCompositeOperation = 'source-over';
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
    return true;
  }

  /**
   * Some builds of the model answer "background" rather than "person": the person is usually in the middle, so
   * compare the middle with the corners and flip when they disagree strongly.
   */
  private checkInvert(): void {
    const mid = this.conf[Math.floor(this.mh * 0.6) * MW + MW / 2];
    const corners = (this.conf[0] + this.conf[MW - 1]) / 2;
    if (corners - mid > 0.5) this.invert = true;
    else if (mid - corners > 0.5) this.invert = false;
  }

  /** Keeps a picture of the room behind you, from the parts of each frame where you are not. */
  private updatePlate(active: boolean): void {
    const { W, H } = this;
    const [bgCanvas, bctx] = this.bg;
    bctx.globalCompositeOperation = 'source-over';
    bctx.clearRect(0, 0, W, H);
    bctx.drawImage(this.cam, 0, 0, W, H);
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
    pc.drawImage(this.cam, 0, 0, W, H);
    pc.globalCompositeOperation = 'destination-in';
    pc.drawImage(this.mask[0], 0, 0, W, H);
    pc.globalCompositeOperation = 'source-over';
    const [fillCanvas, fc] = this.fill;
    fc.globalCompositeOperation = 'source-over';
    fc.clearRect(0, 0, W, H);
    fc.drawImage(this.empty, 0, 0);
    fc.globalCompositeOperation = 'destination-in';
    fc.drawImage(this.fat[0], 0, 0, W, H);
    fc.globalCompositeOperation = 'source-over';
    const ctx = this.out;
    ctx.drawImage(this.shot, 0, 0, W, H);
    ctx.drawImage(fillCanvas, 0, 0);
    const frame = (p: number): Frame => ({ ctx, person: personCanvas, pctx: pc, W, H, box: this.box, p, seed: this.seed, now, pts: this.pts });
    if (this.phase === 'gone') {
      const hold = HOLD[this.effect];
      if (hold) hold(frame(1));
      return;
    }
    if (this.phase !== 'out' && this.phase !== 'in') return;
    const t = clamp((now - this.started) / (DURATION[this.effect] ?? ANIM_MS));
    const p = this.phase === 'out' ? t : 1 - t;
    ctx.save();
    DRAW[this.effect](frame(p));
    ctx.restore();
    if (t >= 1) {
      this.phase = this.phase === 'out' ? 'gone' : 'idle';
      this.finish();
    }
  }

  /** Afterimage: you, plus fading coloured copies of where you were a moment ago. */
  private composeGhosts(now: number, fresh: boolean): void {
    const { W, H } = this;
    const [personCanvas, pc] = this.person;
    pc.globalCompositeOperation = 'source-over';
    pc.clearRect(0, 0, W, H);
    pc.drawImage(this.cam, 0, 0, W, H);
    pc.globalCompositeOperation = 'destination-in';
    pc.drawImage(this.mask[0], 0, 0, W, H);
    pc.globalCompositeOperation = 'source-over';
    // A new copy every TRAIL_EVERY_MS, taken when the cut-out is fresh so it lines up with the picture.
    if (fresh && now - this.lastGhost >= TRAIL_EVERY_MS) {
      this.lastGhost = now;
      const g = this.spare.pop() ?? [...makeCanvas(Math.round(W / 2), Math.round(H / 2)), 0];
      const [gc, gx] = g;
      gx.globalCompositeOperation = 'source-over';
      gx.clearRect(0, 0, gc.width, gc.height);
      gx.drawImage(personCanvas, 0, 0, gc.width, gc.height);
      gx.globalCompositeOperation = 'source-atop';
      gx.fillStyle = TRAIL_COLOURS[this.ghostCount++ % TRAIL_COLOURS.length];
      gx.fillRect(0, 0, gc.width, gc.height);
      g[2] = now;
      this.ghosts.push(g);
    }
    while (this.ghosts.length && (this.ghosts.length > TRAIL_COPIES || now - this.ghosts[0][2] > TRAIL_LIFE_MS)) {
      this.spare.push(this.ghosts.shift()!);
    }
    const ctx = this.out;
    ctx.drawImage(this.shot, 0, 0, W, H);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const [gc, , at] of this.ghosts) {
      ctx.globalAlpha = 0.75 * (1 - (now - at) / TRAIL_LIFE_MS);
      ctx.drawImage(gc, 0, 0, W, H);
    }
    ctx.restore();
    ctx.drawImage(personCanvas, 0, 0);
  }

  /**
   * Neon echo: the neon trail look. Following the TouchDesigner recipe it is modelled on: cut the person out,
   * find the edges, colour them through a ramp, stamp a copy every 6 frames turning the hue by 10 degrees each
   * time, and feed the copies back over each other so they linger and fade. The room behind gets the same
   * treatment in green only. The live person goes on top.
   */
  private composeTrail(): void {
    const { W, H } = this;
    const [personCanvas, pc] = this.person;
    pc.globalCompositeOperation = 'source-over';
    pc.clearRect(0, 0, W, H);
    pc.drawImage(this.cam, 0, 0, W, H);
    pc.globalCompositeOperation = 'destination-in';
    pc.drawImage(this.mask[0], 0, 0, W, H);
    pc.globalCompositeOperation = 'source-over';

    const ew = TIERS[tier].edges;
    const eh = Math.max(8, Math.round((ew * H) / W));
    if (!this.edges || this.edges.w !== ew) this.edges = makeEdges(ew, eh);
    const e = this.edges;
    // The feedback loop: everything stamped so far fades a little every frame.
    for (const [, fx] of [e.person, e.room]) {
      fx.globalCompositeOperation = 'destination-out';
      fx.fillStyle = `rgba(0,0,0,${TRAIL_FADE})`;
      fx.fillRect(0, 0, ew, eh);
      fx.globalCompositeOperation = 'lighter';
    }
    if (this.trailFrame++ % TRAIL_EVERY === 0) {
      stampEdges(e, this.shot, this.mask[0], this.hue);
      this.hue = (this.hue + TRAIL_HUE_STEP) % 360;
    }
    const ctx = this.out;
    ctx.save();
    ctx.fillStyle = '#04060a';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(e.room[0], 0, 0, W, H);
    // A soft copy underneath gives the lines their neon glow.
    if (canBlur) {
      ctx.filter = `blur(${Math.max(2, W / 240)}px)`;
      ctx.drawImage(e.person[0], 0, 0, W, H);
      ctx.filter = 'none';
    }
    ctx.drawImage(e.person[0], 0, 0, W, H);
    ctx.restore();
    ctx.drawImage(personCanvas, 0, 0);
  }

  /**
   * Auto quality: if frames keep taking most of their time (or arrive late), go one step lighter. Checked over
   * the last 20 frames, at most every 2 seconds, so one slow moment does not change it.
   */
  private watchCost(now: number, cost: number): void {
    const c = this.costs;
    c.push(cost);
    if (c.length > 20) c.shift();
    const gaps = this.timing.gaps.slice(-20);
    if (c.length < 20 || now - this.lastStep < 2000) return;
    const avg = c.reduce((a, b) => a + b, 0) / c.length;
    const late = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;
    const budget = TIERS[tier].frameMs;
    if ((avg > budget * 0.7 || late > budget * 1.4) && stepDown()) {
      this.lastStep = now;
      this.costs = [];
      this.timer.pace = TIERS[tier].frameMs;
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

export type HandSign = 'Combo' | 'Seal_Tiger' | 'Seal_Cross' | 'Seal_One' | 'Victory' | 'Open_Palm' | 'Thumb_Up';
/** Signs only read inside Combo. */
type ComboSign = 'Seal_Palms' | 'Seal_Forehead' | 'Victory';
export const HAND_SIGNS: ReadonlyArray<{ id: HandSign; name: string; how: string }> = [
  {
    id: 'Combo',
    name: 'Three signs, three effects',
    how: 'Palms pressed together: Log swap. Two fingers held together at your forehead: Teleport. Peace sign: Dust. Any of them brings you back.',
  },
  { id: 'Seal_Tiger', name: 'Tiger seal 🐯 (two hands)', how: 'Hands together, index and middle fingers of both pointing straight up, side by side.' },
  { id: 'Seal_Cross', name: 'Cross seal ✚ (two hands)', how: 'Index and middle fingers of both hands out, crossed in a plus: one hand up, one sideways.' },
  { id: 'Seal_One', name: 'One-hand seal ☝️', how: 'One hand, index and middle fingers up and pressed together, the others folded.' },
  { id: 'Victory', name: 'Peace sign ✌️', how: 'Index and middle fingers up in a V.' },
  { id: 'Open_Palm', name: 'Open hand 🖐️', how: 'Your open hand, facing the camera.' },
  { id: 'Thumb_Up', name: 'Thumbs up 👍', how: 'A thumbs up.' },
];
export const isHandSign = (v: unknown): v is HandSign => HAND_SIGNS.some((s) => s.id === v);
/** In Combo, the effect each sign plays (the same gestures as VanishCam). */
export const COMBO: Readonly<Record<ComboSign, FxId>> = { Seal_Palms: 'logswap', Seal_Forehead: 'teleport', Victory: 'dust' };

type Pt = { x: number; y: number };
const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
const lerpPt = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const mean = (pts: Pt[]): Pt => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });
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
const palmCentre = (h: Pt[]): Pt => mean([h[0], h[5], h[9], h[13], h[17]]);
const palmSize = (h: Pt[]): number => Math.max(dist(h[5], h[17]), dist(h[0], h[9]));
/** Wrist to middle knuckle, as a unit vector: up is negative y. */
function palmUp(h: Pt[]): Pt {
  const len = dist(h[0], h[9]) || 1;
  return { x: (h[9].x - h[0].x) / len, y: (h[9].y - h[0].y) / len };
}

/** Two palms pressed together (VanishCam's joined_hands_from_landmarks). */
function palmsJoined(a: Pt[], b: Pt[]): boolean {
  const sa = palmSize(a);
  const sb = palmSize(b);
  if (Math.max(sa, sb) > Math.min(sa, sb) * 3) return false;
  const size = (sa + sb) / 2;
  const ua = palmUp(a);
  const ub = palmUp(b);
  const alignment = ua.x * ub.x + ua.y * ub.y;
  const tips = (h: Pt[]): Pt => mean([h[8], h[12], h[16], h[20]]);
  return alignment > 0.35 && dist(palmCentre(a), palmCentre(b)) < size * 1.15 && dist(tips(a), tips(b)) < size * 1.25;
}

/**
 * Reads the hand seals from the 21 points the model finds on each hand (wrist 0, then four points per finger
 * from the thumb), with x and y from 0 to 1 across the picture. `aspect` is its width over its height, so
 * distances are true. Every seal that fits is returned.
 */
export function readSeal(hands: ReadonlyArray<ReadonlyArray<Pt>>, aspect: number): string[] {
  const raw = hands.filter((h) => h.length >= 21);
  const hs = raw.map((h) => h.map((p) => ({ x: p.x * aspect, y: p.y })));
  const found: string[] = [];
  const two = hs.filter(twoFingers);
  if (two.length >= 2) {
    const [a, b] = two;
    const s = (handSize(a) + handSize(b)) / 2;
    const da = pointing(a);
    const db = pointing(b);
    if (da.y < -0.6 && db.y < -0.6 && dist(a[8], b[8]) < 0.7 * s && dist(a[12], b[12]) < 0.8 * s) found.push('Seal_Tiger');
    const across = Math.abs(da.x * db.x + da.y * db.y) < 0.45;
    if (across && dist(lerpPt(a[5], a[8], 0.6), lerpPt(b[5], b[8], 0.6)) < 0.8 * s) found.push('Seal_Cross');
  }
  if (hs.length >= 2 && !found.length && palmsJoined(hs[0], hs[1])) found.push('Seal_Palms');
  // A two-hand seal is made of two one-hand shapes: report only the two-hand seal then.
  if (found.length) return found;
  hs.forEach((h, i) => {
    if (!twoFingers(h) || dist(h[8], h[12]) >= 0.35 * handSize(h)) return;
    // Two fingers held together high in the picture: at the forehead (VanishCam's fallback with no face found).
    const tipY = (raw[i][8].y + raw[i][12].y) / 2;
    if (tipY < 0.4 && pointing(h).y < 0.3) found.push('Seal_Forehead');
    else if (pointing(h).y < -0.7) found.push('Seal_One');
  });
  return found;
}

/**
 * Palms pressed hard together often read as one hand. Like VanishCam's JoinTracker: remember two upright hands
 * coming close, then accept the one hand left between them.
 */
class JoinTracker {
  private pair: { at: number; middle: Pt; size: number } | null = null;
  private mergedSince = 0;

  update(hands: Pt[][], now: number): boolean {
    const measured = hands.map((h) => ({ centre: palmCentre(h), size: palmSize(h), up: palmUp(h) })).filter((m) => m.size > 0.01);
    if (measured.length >= 2) {
      const [a, b] = measured;
      const size = (a.size + b.size) / 2;
      const close = dist(a.centre, b.centre) < size * 2.4;
      const similar = Math.max(a.size, b.size) < Math.min(a.size, b.size) * 2;
      const upright = a.up.y < -0.35 && b.up.y < -0.35;
      this.pair = close && similar && upright ? { at: now, middle: lerpPt(a.centre, b.centre, 0.5), size } : null;
      this.mergedSince = 0;
      return false;
    }
    if (!this.pair || now - this.pair.at > 700 || measured.length !== 1) {
      if (!this.pair || now - this.pair.at > 700) this.pair = null;
      this.mergedSince = 0;
      return false;
    }
    const one = measured[0];
    if (dist(one.centre, this.pair.middle) > this.pair.size * 0.75 || one.up.y > -0.35) {
      this.mergedSince = 0;
      return false;
    }
    if (!this.mergedSince) this.mergedSince = now;
    if (now - this.mergedSince >= 120) {
      this.pair = null;
      this.mergedSince = 0;
      return true;
    }
    return false;
  }
}

const GESTURE_URL =
  'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';
/** How long the sign has to be held, so a passing hand does not set it off. */
const HOLD_MS = 500;
/** After it fires, a pause before it can fire again, so one long sign is one action. */
const COOLDOWN_MS = 2500;
const MIN_SCORE = 0.6;
/** How often the camera is looked at while the hand figure follows a hand. */
const FIGURE_LOOK_MS = 40;

type GestureModel = import('@mediapipe/tasks-vision').GestureRecognizer;
let gestureLoad: Promise<GestureModel> | null = null;

async function createGestureModel(): Promise<GestureModel> {
  const [{ GestureRecognizer }, fileset] = await Promise.all([import('@mediapipe/tasks-vision'), files.fileset()]);
  const options = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: files.gesture || GESTURE_URL, delegate },
    runningMode: 'VIDEO' as const,
    numHands: 2,
  });
  return oneAtATime(async () => {
    try {
      files.before?.();
      return await GestureRecognizer.createFromOptions(fileset, options('GPU'));
    } catch {
      files.before?.();
      return await GestureRecognizer.createFromOptions(fileset, options('CPU'));
    }
  });
}

let handsThreadLoad: Promise<OffThread<HandsResult> | null> | null = null;
/** The hand model in a background thread, or null where that cannot run. */
function handsThread(): Promise<OffThread<HandsResult> | null> {
  handsThreadLoad ??= OffThread.start<HandsResult>('hands', files.gesture || GESTURE_URL).catch((err: unknown) => {
    console.info('Hand signs: background model unavailable, using the page instead.', err);
    return null;
  });
  return handsThreadLoad;
}

function gestureModel(): Promise<GestureModel> {
  gestureLoad ??= createGestureModel().catch((err) => {
    gestureLoad = null;
    throw err;
  });
  return gestureLoad;
}

/** Watches the camera for hand signs held for half a second, on this device only. */
export class HandWatch {
  private holding = '';
  private since = 0;
  private quietUntil = 0;
  private readonly join = new JoinTracker();
  private readonly timer: Ticker;
  private onHandsFn: ((hands: Pt[][], aspect: number) => void) | null = null;

  private constructor(
    readonly source: MediaStreamTrack,
    private readonly video: HTMLVideoElement,
    private readonly model: GestureModel | null,
    /** The sign that vanishes you, or null when only the hand figure is listening. */
    public sign: HandSign | null,
    private readonly onSign: (seen: string) => void,
    private readonly off: OffThread<HandsResult> | null = null,
  ) {
    this.timer = new Ticker(TIERS[tier].lookMs, this.look);
  }

  /**
   * Every look's hand points (0 to 1 across the picture) go here too. While something listens the camera is
   * looked at every 40 ms instead of every 120 to 240, so the hand figure keeps up with the hand.
   */
  set onHands(fn: ((hands: Pt[][], aspect: number) => void) | null) {
    this.onHandsFn = fn;
    this.timer.pace = fn ? FIGURE_LOOK_MS : TIERS[tier].lookMs;
  }

  /** `fake` skips the model, for tests: they hand in what the camera "sees" with feed(). */
  static async create(source: MediaStreamTrack, sign: HandSign | null, onSign: (seen: string) => void, fake = false): Promise<HandWatch> {
    const off = fake ? null : await handsThread();
    const model = fake || off ? null : await gestureModel();
    const video = await hiddenVideo(source);
    return new HandWatch(source, video, model, sign, onSign, off);
  }

  /** One look at the camera: every sign seen now (none is an empty list). */
  feed(seen: string | readonly string[], now = performance.now()): void {
    const list = typeof seen === 'string' ? (seen ? [seen] : []) : seen;
    if (!this.sign) return;
    const wanted = this.sign === 'Combo' ? list.find((s) => s in COMBO) : list.find((s) => s === this.sign);
    if (!wanted) {
      this.holding = '';
      this.since = 0;
      return;
    }
    if (wanted !== this.holding) {
      this.holding = wanted;
      this.since = now;
    }
    if (now - this.since >= HOLD_MS && now >= this.quietUntil) {
      this.holding = '';
      this.since = 0;
      this.quietUntil = now + COOLDOWN_MS;
      this.onSign(wanted);
    }
  }

  /** For tests: what a set of hands reads as, run through the same steps as the camera. */
  feedHands(hands: Pt[][], now = performance.now()): string[] {
    this.onHandsFn?.(hands, 16 / 9);
    const seen = readSeal(hands, 16 / 9);
    if (this.join.update(hands.map((h) => h.map((p) => ({ x: p.x * (16 / 9), y: p.y }))), now) && !seen.length) seen.push('Seal_Palms');
    this.feed(seen, now);
    return seen;
  }

  stop(): void {
    this.timer.stop();
    dropVideo(this.video);
  }

  private readonly look = (): void => {
    if ((!this.model && !this.off?.alive) || this.video.readyState < 2 || this.source.readyState !== 'live') return;
    try {
      const now = performance.now();
      let res: HandsResult | null;
      if (this.off?.alive) {
        // Hand points are 0 to 1 across the picture, so a smaller copy reads the same and costs less.
        const vw = this.video.videoWidth || 640;
        const vh = this.video.videoHeight || 360;
        const w = Math.min(480, vw);
        this.off.send(this.video, now, w, Math.round((w * vh) / vw));
        res = this.off.take();
        if (!res) return;
      } else if (this.model) res = this.model.recognizeForVideo(this.video, now);
      else return;
      const aspect = (this.video.videoWidth || 16) / (this.video.videoHeight || 9);
      this.onHandsFn?.(res.landmarks, aspect);
      const seen = readSeal(res.landmarks, aspect);
      const scaled = res.landmarks.filter((h) => h.length >= 21).map((h) => h.map((p) => ({ x: p.x * aspect, y: p.y })));
      if (this.join.update(scaled, now) && !seen.length) seen.push('Seal_Palms');
      for (const g of res.gestures) if (g[0] && g[0].score >= MIN_SCORE) seen.push(g[0].categoryName);
      this.feed(seen, now);
    } catch (err) {
      console.warn('Hand sign look failed:', err);
    }
  };
}
