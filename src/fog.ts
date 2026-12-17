// Fog Mirror: the camera as a steamed-up mirror. Breath on the mic fogs it around your mouth, a pinch (or the
// mouse) wipes lines through the fog, and the fog slowly clears, leaving faint streaks where you wrote.
import { HandWatch } from './fx';
import { FaceWatcher } from './facewatch';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('stage');
const ctx = canvas.getContext('2d')!;
const video = document.createElement('video');
video.muted = true;
video.playsInline = true;

// ---------- The fog: a density grid, 0 clear to 1 white, plus a faint streak grid where it was wiped ----------
let GW = 480;
let GH = 180;
let fog = new Float32Array(0);
let streak = new Float32Array(GW * GH);
let grain = new Float32Array(GW * GH);
const maskCanvas = document.createElement('canvas');
const mask = maskCanvas.getContext('2d')!;
let maskImage = mask.createImageData(1, 1);
const fogCanvas = document.createElement('canvas');
const fogCtx = fogCanvas.getContext('2d')!;
const CLEAR_SECONDS = 14; // a full fog clears in about this long
const STREAK_SECONDS = 40;

function makeGrid(): void {
  GW = 480;
  GH = Math.max(90, Math.round((GW * innerHeight) / Math.max(1, innerWidth)));
  fog = new Float32Array(GW * GH);
  streak = new Float32Array(GW * GH);
  grain = new Float32Array(GW * GH);
  // Fog clears unevenly, like a real mirror: a soft random grain sets how fast each spot dries.
  const seeds = Array.from({ length: 40 }, () => ({ x: Math.random() * GW, y: Math.random() * GH, r: 15 + Math.random() * 60, a: Math.random() }));
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      let g = 0.75;
      for (const s of seeds) g += (s.a - 0.5) * 0.5 * Math.exp(-((x - s.x) ** 2 + (y - s.y) ** 2) / (s.r * s.r));
      grain[y * GW + x] = Math.max(0.45, Math.min(1.3, g + (Math.random() - 0.5) * 0.08));
    }
  }
  maskCanvas.width = GW;
  maskCanvas.height = GH;
  maskImage = mask.createImageData(GW, GH);
  fogCanvas.width = GW;
  fogCanvas.height = GH;
}

/** Breath: adds fog around a point (grid units), stronger in the middle, with a ragged edge. */
function breatheAt(cx: number, cy: number, amount: number, radius: number): void {
  const blobs = [{ x: cx, y: cy, r: radius }];
  for (let i = 0; i < 5; i++) {
    const a = Math.random() * Math.PI * 2;
    blobs.push({ x: cx + Math.cos(a) * radius * 0.55, y: cy + Math.sin(a) * radius * 0.45, r: radius * (0.35 + Math.random() * 0.3) });
  }
  for (const b of blobs) {
    const x0 = Math.max(0, Math.floor(b.x - b.r));
    const x1 = Math.min(GW - 1, Math.ceil(b.x + b.r));
    const y0 = Math.max(0, Math.floor(b.y - b.r));
    const y1 = Math.min(GH - 1, Math.ceil(b.y + b.r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d2 = ((x - b.x) ** 2 + (y - b.y) ** 2) / (b.r * b.r);
        if (d2 >= 1) continue;
        const i = y * GW + x;
        fog[i] = Math.min(1, fog[i] + amount * (1 - d2) * (1 - d2));
      }
    }
  }
}

/** A wipe along a line (grid units): clears the fog and leaves a faint streak behind. */
function wipe(ax: number, ay: number, bx: number, by: number, r: number): void {
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r - 1));
  const x1 = Math.min(GW - 1, Math.ceil(Math.max(ax, bx) + r + 1));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by) - r - 1));
  const y1 = Math.min(GH - 1, Math.ceil(Math.max(ay, by) + r + 1));
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
      const d = Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
      // How much of this spot the finger covers, with a soft edge one step wide. The fog is capped rather than
      // reduced, so where two parts of a line overlap the edge is not cleared twice (that shows as beads).
      const c = Math.max(0, Math.min(1, (r + 0.75 - d) / 1.5));
      if (c <= 0) continue;
      const i = y * GW + x;
      if (fog[i] > 0.05) streak[i] = Math.max(streak[i], c * Math.min(1, fog[i] * 2));
      fog[i] = Math.min(fog[i], 1 - c);
    }
  }
}

function dry(dt: number): void {
  const f = dt / CLEAR_SECONDS;
  const s = dt / STREAK_SECONDS;
  for (let i = 0; i < fog.length; i++) {
    if (fog[i] > 0) fog[i] = Math.max(0, fog[i] - f * grain[i]);
    if (streak[i] > 0) streak[i] = Math.max(0, streak[i] - s);
  }
}

// ---------- Where things are on the screen: the camera fills the window, mirrored ----------
const fit = { s: 1, dx: 0, dy: 0, vw: 16, vh: 9 };
function layoutVideo(): void {
  fit.vw = video.videoWidth || 1280;
  fit.vh = video.videoHeight || 720;
  fit.s = Math.max(innerWidth / fit.vw, innerHeight / fit.vh);
  fit.dx = (innerWidth - fit.vw * fit.s) / 2;
  fit.dy = (innerHeight - fit.vh * fit.s) / 2;
}
/** A point from the camera picture (0 to 1, as the models report it) to the screen, mirrored like a mirror. */
function camToScreen(nx: number, ny: number): { x: number; y: number } {
  return { x: fit.dx + (1 - nx) * fit.vw * fit.s, y: fit.dy + ny * fit.vh * fit.s };
}
const toGrid = (x: number, y: number) => ({ x: (x / innerWidth) * GW, y: (y / innerHeight) * GH });

let dpr = 1;
function resize(): void {
  dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  layoutVideo();
  // Keep what is written when the window only changes a little (a phone's address bar sliding away).
  const wantH = Math.max(90, Math.round((480 * innerHeight) / Math.max(1, innerWidth)));
  if (!fog.length || Math.abs(wantH - GH) / GH > 0.12) makeGrid();
}

// ---------- Drawing a frame ----------
function render(): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#0a0a0a';
  ctx.fillRect(0, 0, innerWidth, innerHeight);
  const live = video.readyState >= 2;
  if (live) {
    ctx.save();
    ctx.translate(innerWidth, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, innerWidth - fit.dx - fit.vw * fit.s, fit.dy, fit.vw * fit.s, fit.vh * fit.s);
    ctx.restore();
  }
  // The mask from the grid.
  const d = maskImage.data;
  for (let i = 0; i < fog.length; i++) {
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255;
    d[i * 4 + 3] = Math.round(Math.min(1, fog[i]) * 255);
  }
  mask.putImageData(maskImage, 0, 0);
  // The fogged picture: blurred, pale and grey, only where the mask says.
  const fw = fogCanvas.width;
  const fh = fogCanvas.height;
  fogCtx.globalCompositeOperation = 'source-over';
  fogCtx.clearRect(0, 0, fw, fh);
  if (live) {
    fogCtx.filter = 'blur(3px) saturate(0.45) brightness(1.2) contrast(0.8)';
    fogCtx.save();
    fogCtx.translate(fw, 0);
    fogCtx.scale(-1, 1);
    const k = fw / innerWidth;
    fogCtx.drawImage(video, (innerWidth - fit.dx - fit.vw * fit.s) * k, fit.dy * k, fit.vw * fit.s * k, fit.vh * fit.s * k);
    fogCtx.restore();
    fogCtx.filter = 'none';
  }
  fogCtx.fillStyle = 'rgba(232, 236, 240, 0.5)';
  fogCtx.fillRect(0, 0, fw, fh);
  fogCtx.globalCompositeOperation = 'destination-in';
  fogCtx.imageSmoothingQuality = 'high';
  fogCtx.drawImage(maskCanvas, 0, 0, fw, fh);
  fogCtx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(fogCanvas, 0, 0, innerWidth, innerHeight);
  // Faint streaks where a finger went through the fog.
  for (let i = 0; i < streak.length; i++) d[i * 4 + 3] = Math.round(Math.min(1, streak[i]) * 34);
  mask.putImageData(maskImage, 0, 0);
  ctx.drawImage(maskCanvas, 0, 0, innerWidth, innerHeight);
}

// ---------- Breath from the mic ----------
let analyser: AnalyserNode | null = null;
let micData: Float32Array<ArrayBuffer> | null = null;
let freqData: Float32Array<ArrayBuffer> | null = null;
let breath = 0; // 0 to 1, smoothed
let holdBreath = false;
let lastMic = { rms: 0, peaky: 0 };

/**
 * How hard someone is blowing: loud, and noise rather than a tone. A voice, a hum or a beep is made of sharp
 * peaks, each frequency far above the ones next to it; breath and wind are noise with no sharp peak. So: the
 * strongest frequency compared with its close neighbours. Measured on test sounds, hiss and rumble stay under 3,
 * a hummed note reaches hundreds and a beep over 12. The cutoff is 8.
 */
function readBreath(): number {
  if (!analyser || !micData || !freqData) return 0;
  analyser.getFloatTimeDomainData(micData);
  let sum = 0;
  for (const v of micData) sum += v * v;
  const rms = Math.sqrt(sum / micData.length);
  analyser.getFloatFrequencyData(freqData);
  const binHz = analyser.context.sampleRate / 2 / freqData.length;
  const lo = Math.max(8, Math.floor(80 / binHz));
  const hi = Math.min(freqData.length - 8, Math.floor(4000 / binHz));
  const mags = magBuf.length === freqData.length ? magBuf : (magBuf = new Float32Array(freqData.length));
  for (let i = 0; i < freqData.length; i++) mags[i] = Math.pow(10, freqData[i] / 20);
  let peaky = 0;
  for (let i = lo; i < hi; i++) {
    let near = 0;
    for (let k = 3; k <= 7; k++) near += mags[i - k] + mags[i + k];
    const ratio = mags[i] / (near / 10 + 1e-9);
    if (ratio > peaky) peaky = ratio;
  }
  const loud = Math.max(0, Math.min(1, (rms - 0.02) / 0.1));
  lastMic = { rms, peaky };
  return peaky < 8 ? loud : 0;
}
let magBuf = new Float32Array(0);

// ---------- Your mouth, from the face model (a few looks a second) ----------
let mouth: { x: number; y: number } | null = null;
let face: FaceWatcher | null = null;

// ---------- Writing: a pinch, or the mouse ----------
interface Pen {
  x: number;
  y: number;
  down: boolean;
}
let pen: Pen | null = null;
let last: { x: number; y: number } | null = null;
const penEl = $('pen');

function brush(): number {
  return (Number($<HTMLInputElement>('brush').value) / innerWidth) * GW;
}
function penMove(x: number, y: number, down: boolean): void {
  if (down && last) {
    const a = toGrid(last.x, last.y);
    const b = toGrid(x, y);
    wipe(a.x, a.y, b.x, b.y, brush());
  } else if (down) {
    const a = toGrid(x, y);
    wipe(a.x, a.y, a.x, a.y, brush());
  }
  last = down ? { x, y } : null;
  pen = { x, y, down };
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  penMove(e.clientX, e.clientY, true);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.buttons) penMove(e.clientX, e.clientY, true);
});
canvas.addEventListener('pointerup', () => {
  last = null;
});

/** Hands from the model: pinch to write, at the point between thumb and first finger. */
let pinched = false;
let smooth: { x: number; y: number } | null = null;
function onHands(hands: Array<Array<{ x: number; y: number }>>): void {
  const h = hands[0];
  if (!h || h.length < 9) {
    if (pinched) last = null;
    pinched = false;
    smooth = null;
    pen = null;
    return;
  }
  const size = Math.hypot(h[0].x - h[5].x, h[0].y - h[5].y) || 0.1;
  const gap = Math.hypot(h[4].x - h[8].x, h[4].y - h[8].y) / size;
  // Two thresholds so a pinch doesn't flicker on and off at the edge.
  if (!pinched && gap < 0.32) pinched = true;
  else if (pinched && gap > 0.5) {
    pinched = false;
    last = null;
  }
  const p = camToScreen((h[4].x + h[8].x) / 2, (h[4].y + h[8].y) / 2);
  smooth = smooth ? { x: smooth.x + (p.x - smooth.x) * 0.55, y: smooth.y + (p.y - smooth.y) * 0.55 } : p;
  if (pinched) penMove(smooth.x, smooth.y, true);
  else pen = { x: smooth.x, y: smooth.y, down: false };
}

// ---------- Starting ----------
let stream: MediaStream | null = null;
let hands: HandWatch | null = null;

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
  // A light first fog, so there is something to write in straight away.
  for (let i = 0; i < 40; i++) breatheAt(GW / 2 + (Math.random() - 0.5) * GW * 0.6, GH * 0.55 + (Math.random() - 0.5) * GH * 0.5, 0.5, GH * 0.35);
  // The mic, raw: noise suppression would remove the very hiss we listen for.
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    stream.addTrack(mic.getAudioTracks()[0]);
    const ac = new AudioContext();
    const src = ac.createMediaStreamSource(mic);
    analyser = ac.createAnalyser();
    analyser.fftSize = 4096; // about 12 Hz per step, so a voice's harmonics stand apart
    analyser.smoothingTimeConstant = 0.5;
    src.connect(analyser);
    micData = new Float32Array(analyser.fftSize);
    freqData = new Float32Array(analyser.frequencyBinCount);
    tip('BLOW ON THE MIC TO FOG IT UP. PINCH TO WRITE.', 6000);
  } catch {
    tip('NO MIC: HOLD "BREATHE" OR SPACE TO FOG IT UP.', 6000);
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
    (r) => (mouth = r.mouth ?? null),
    () => undefined,
  );
  void face.start();
}
$('start').addEventListener('click', () => void start());

// ---------- Controls ----------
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
$('wipe').addEventListener('click', () => {
  fog.fill(0);
  streak.fill(0);
});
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
let prev = performance.now();
let micFor = 0;
let blowFor = 0;
function frame(now: number): void {
  const dt = Math.min(0.1, (now - prev) / 1000);
  prev = now;
  // A breath has to last a moment: a cough, a clap or a click does not fog the glass.
  const mic = readBreath();
  micFor = mic > 0 ? micFor + dt : 0;
  const heard = Math.max(micFor > 0.15 ? mic : 0, holdBreath ? 0.8 : 0, testBreath);
  breath += (heard - breath) * Math.min(1, dt * 8);
  if (breath > 0.05) {
    const m = mouth ? camToScreen(mouth.x, mouth.y) : { x: innerWidth / 2, y: innerHeight * 0.62 };
    const g = toGrid(m.x, m.y);
    // The longer you keep blowing, the wider the fog spreads, until it covers most of the mirror.
    blowFor = Math.min(3, blowFor + dt);
    breatheAt(g.x, g.y + GH * 0.04, breath * dt * 2.4, GH * (0.22 + breath * 0.18 + blowFor * 0.22));
  } else blowFor = Math.max(0, blowFor - dt * 2);
  dry(dt);
  render();
  meterDots.forEach((dot, i) => dot.classList.toggle('on', breath > (i + 0.5) / meterDots.length));
  if (pen) {
    penEl.hidden = false;
    penEl.style.transform = `translate(${pen.x}px, ${pen.y}px)`;
    penEl.style.width = penEl.style.height = `${Number($<HTMLInputElement>('brush').value) * 2}px`;
    penEl.classList.toggle('down', pen.down);
  } else penEl.hidden = true;
  requestAnimationFrame(frame);
}

addEventListener('resize', resize);
video.addEventListener('loadedmetadata', layoutVideo);
resize();
requestAnimationFrame(frame);

// For tests: breathe, write and read the fog without a real mic or hand.
let testBreath = 0;
let fakeHands = false;
const fogAt = (x: number, y: number) => {
  const g = toGrid(x, y);
  return fog[Math.max(0, Math.min(GH - 1, Math.round(g.y))) * GW + Math.max(0, Math.min(GW - 1, Math.round(g.x)))];
};
(window as unknown as { opiFog: unknown }).opiFog = {
  breathe: (level: number) => (testBreath = level),
  fogAt,
  average: () => fog.reduce((a, b) => a + b, 0) / fog.length,
  draw: (points: Array<[number, number]>) => {
    points.forEach(([x, y]) => penMove(x, y, true));
    last = null;
  },
  hands: (h: Array<Array<{ x: number; y: number }>>) => {
    fakeHands = true; // made-up hands replace the camera ones
    onHands(h);
  },
  mic: () => lastMic,
  pen: () => pen,
  started: () => !!stream,
};
