// Fog Mirror page: the camera fills the window as a steamed-up mirror. The fog itself (look, breath, writing) is
// in fogmirror.ts, shared with the Fog mirror camera effect in a room.
import { HandWatch } from './fx';
import { FaceWatcher } from './facewatch';
import { BreathMeter, FogMirror, type FogPoint } from './fogmirror';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('stage');
const ctx = canvas.getContext('2d')!;
const video = document.createElement('video');
video.muted = true;
video.playsInline = true;
// The mirrored camera at window size: the sharp picture, and what the frost is made from.
const view = document.createElement('canvas');
const viewCtx = view.getContext('2d')!;
const mirror = new FogMirror(innerWidth / Math.max(1, innerHeight));

// ---------- Where things are: the camera fills the window, mirrored ----------
const fit = { s: 1, dx: 0, dy: 0, vw: 16, vh: 9 };
function layoutVideo(): void {
  fit.vw = video.videoWidth || 1280;
  fit.vh = video.videoHeight || 720;
  fit.s = Math.max(innerWidth / fit.vw, innerHeight / fit.vh);
  fit.dx = (innerWidth - fit.vw * fit.s) / 2;
  fit.dy = (innerHeight - fit.vh * fit.s) / 2;
}
/** A point from the camera picture (0 to 1, as the models report it) to the window, mirrored, as 0 to 1. */
function camToView(nx: number, ny: number): FogPoint {
  return { x: (fit.dx + (1 - nx) * fit.vw * fit.s) / innerWidth, y: (fit.dy + ny * fit.vh * fit.s) / innerHeight };
}

let dpr = 1;
function resize(): void {
  dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  view.width = Math.round(innerWidth * Math.min(dpr, 1.5));
  view.height = Math.round(innerHeight * Math.min(dpr, 1.5));
  layoutVideo();
  mirror.resize(innerWidth / Math.max(1, innerHeight));
  setBrush();
}

function render(): void {
  const w = view.width;
  const h = view.height;
  viewCtx.setTransform(1, 0, 0, 1, 0, 0);
  viewCtx.fillStyle = '#0a0a0a';
  viewCtx.fillRect(0, 0, w, h);
  if (video.readyState >= 2) {
    const k = w / innerWidth;
    viewCtx.setTransform(-1, 0, 0, 1, w, 0);
    viewCtx.drawImage(video, (innerWidth - fit.dx - fit.vw * fit.s) * k, fit.dy * k, fit.vw * fit.s * k, fit.vh * fit.s * k);
    viewCtx.setTransform(1, 0, 0, 1, 0, 0);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(view, 0, 0, canvas.width, canvas.height);
  mirror.paint(ctx, view, canvas.width, canvas.height);
}

// ---------- Writing: a pinch, or the mouse ----------
const penEl = $('pen');
const brushEl = $<HTMLInputElement>('brush');
function setBrush(): void {
  mirror.brush = Number(brushEl.value) / Math.max(1, innerWidth);
}
brushEl.addEventListener('input', setBrush);
const toView = (x: number, y: number): FogPoint => ({ x: x / innerWidth, y: y / innerHeight });
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  mirror.move(toView(e.clientX, e.clientY), true);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.buttons) mirror.move(toView(e.clientX, e.clientY), true);
});
canvas.addEventListener('pointerup', () => mirror.lift());

/** Hands from the model, moved into the window's picture (mirrored and cropped like the camera). */
function onHands(hands: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>): void {
  mirror.hands(
    hands.map((h) => h.map((p) => camToView(p.x, p.y))),
    false,
  );
}

// ---------- Starting ----------
let stream: MediaStream | null = null;
let hands: HandWatch | null = null;
let face: FaceWatcher | null = null;

function tip(text: string, ms = 0): void {
  const el = $('tip');
  el.textContent = text;
  el.hidden = !text;
  if (ms) window.setTimeout(() => el.textContent === text && (el.hidden = true), ms);
}

async function start(): Promise<void> {
  $('card').hidden = true;
  $('bar').hidden = false;
  tip('STARTING THE CAMERA');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch {
    tip('NO CAMERA. ALLOW IT IN THE ADDRESS BAR AND RELOAD.');
    return;
  }
  video.srcObject = stream;
  await video.play().catch(() => undefined);
  layoutVideo();
  try {
    mirror.breath = await BreathMeter.open();
    tip('BREATHE ON THE MIC. PINCH TO WRITE.', 6000);
  } catch {
    tip('NO MIC: HOLD SPACE TO BREATHE.', 6000);
  }
  const track = stream.getVideoTracks()[0];
  try {
    hands = await HandWatch.create(track, null, () => undefined);
    hands.onHands = (h) => {
      if (!fakeHands) onHands(h);
    };
  } catch {
    tip('THE HAND MODEL DID NOT LOAD. DRAW WITH THE MOUSE.', 6000);
  }
  face = new FaceWatcher(
    track,
    (r) => (mirror.mouth = r.mouth ? camToView(r.mouth.x, r.mouth.y) : null),
    () => undefined,
    true, // only the mouth is needed here, so the light model
  );
  void face.start();
}
$('start').addEventListener('click', () => void start());

// ---------- Controls ----------
let holdBreath = false;
const breatheBtn = $('breathe');
const holdOn = () => (holdBreath = true);
const holdOff = () => (holdBreath = false);
breatheBtn.addEventListener('pointerdown', holdOn);
breatheBtn.addEventListener('pointerup', holdOff);
breatheBtn.addEventListener('pointerleave', holdOff);
addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !e.repeat) {
    holdBreath = true;
    e.preventDefault();
  }
});
addEventListener('keyup', (e) => {
  if (e.code === 'Space') holdBreath = false;
});
$('wipe').addEventListener('click', () => mirror.field.clear());
$('photo').addEventListener('click', () => {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `fog-mirror-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    tip('PHOTO SAVED', 2000);
  }, 'image/png');
});

// ---------- The loop ----------
const meterDots = [...$('meter').querySelectorAll('i')];
function frame(now: number): void {
  mirror.extraBreath = Math.max(holdBreath ? 0.8 : 0, testBreath);
  mirror.update(now);
  render();
  meterDots.forEach((dot, i) => dot.classList.toggle('on', mirror.level > (i + 0.5) / meterDots.length));
  const pen = mirror.pen;
  if (pen) {
    penEl.hidden = false;
    penEl.style.transform = `translate(${pen.x * innerWidth}px, ${pen.y * innerHeight}px)`;
    penEl.style.width = penEl.style.height = `${mirror.brush * innerWidth * 2}px`;
    penEl.classList.toggle('down', pen.down);
  } else penEl.hidden = true;
  requestAnimationFrame(frame);
}

addEventListener('resize', resize);
video.addEventListener('loadedmetadata', layoutVideo);
resize();
requestAnimationFrame(frame);

// For tests: breathe, write and read the fog without a real mic or hand. Points are in window pixels.
let testBreath = 0;
let fakeHands = false;
(window as unknown as { opiFog: unknown }).opiFog = {
  breathe: (level: number) => (testBreath = level),
  fogAt: (x: number, y: number) => mirror.field.at(toView(x, y)),
  average: () => mirror.field.average(),
  draw: (points: Array<[number, number]>) => {
    points.forEach(([x, y]) => mirror.move(toView(x, y), true));
    mirror.lift();
  },
  hands: (h: Array<Array<{ x: number; y: number }>>) => {
    fakeHands = true; // made-up hands replace the camera ones
    onHands(h);
  },
  mic: () => mirror.breath?.last ?? null,
  pen: () => (mirror.pen ? { x: mirror.pen.x * innerWidth, y: mirror.pen.y * innerHeight, down: mirror.pen.down } : null),
  started: () => !!stream,
};
