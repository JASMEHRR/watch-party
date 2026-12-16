// Pinch Shot page: the camera fills the background (mirrored, like a mirror), the hand model runs in a background
// thread, and the game is drawn on top. Without a camera, the mouse or a finger pulls the band.
import { HandWatch } from './fx';
import { LEVELS, PinchShot, WORLD_H, WORLD_W, type SlingState } from './sling';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};

const canvas = $<HTMLCanvasElement>('stage');
const g = canvas.getContext('2d', { alpha: false });
if (!g) throw new Error('Canvas 2D is not available.');
const params = new URLSearchParams(location.search);
const game = new PinchShot(Math.max(0, Math.min(LEVELS.length - 1, Number(params.get('level') ?? 1) - 1 || 0)));

// ---------- Camera ----------
const video = document.createElement('video');
video.muted = true;
video.playsInline = true;
let stream: MediaStream | null = null;
let watch: HandWatch | null = null;

async function cameraOn(): Promise<void> {
  if (stream) return;
  hint('Starting the camera...');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: false });
  } catch (err) {
    stream = null;
    hint(err instanceof DOMException && err.name === 'NotAllowedError' ? 'Camera blocked. Allow it in the address bar, or play with the mouse.' : 'No camera found. Play with the mouse.');
    return;
  }
  video.srcObject = stream;
  await video.play().catch(() => undefined);
  setCameraButton(true);
  hint('Loading the hand model...');
  try {
    const track = stream.getVideoTracks()[0];
    watch = await HandWatch.create(track, null, () => undefined);
    // The track may have been stopped while the model loaded.
    if (!stream) {
      watch.stop();
      watch = null;
      return;
    }
    watch.onHands = (hands) => game.hands(hands);
    hint('Show your hand. Pinch to grab the band, pull back, let go.', 5000);
  } catch (err) {
    console.error('hand model failed', err);
    hint('The hand model did not load. You can still play with the mouse.');
  }
}

function cameraOff(): void {
  watch?.stop();
  watch = null;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
  game.hands([]);
  setCameraButton(false);
}

function setCameraButton(on: boolean): void {
  const b = $('camera');
  b.textContent = on ? 'Camera on' : 'Camera off';
  b.setAttribute('aria-pressed', String(on));
}

// ---------- Layout: where the world and the camera sit on the screen ----------
let scale = 1;
let ox = 0;
let oy = 0;
let dpr = 1;
function resize(): void {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  scale = Math.min(innerWidth / WORLD_W, innerHeight / WORLD_H);
  ox = (innerWidth - WORLD_W * scale) / 2;
  oy = (innerHeight - WORLD_H * scale) / 2;
  if (innerHeight > innerWidth * 1.1) hint('Turn your phone sideways for a bigger view.', 6000);
}
let hintTimer = 0;
addEventListener('resize', resize);
resize();

/** The camera picture covers the screen, mirrored; this is where it lands, in screen pixels. */
function videoRect(): { x: number; y: number; w: number; h: number } {
  const vw = video.videoWidth || 16;
  const vh = video.videoHeight || 9;
  const s = Math.max(innerWidth / vw, innerHeight / vh);
  return { x: (innerWidth - vw * s) / 2, y: (innerHeight - vh * s) / 2, w: vw * s, h: vh * s };
}
game.toWorld = (p) => {
  const r = videoRect();
  const sx = r.x + (1 - p.x) * r.w;
  const sy = r.y + p.y * r.h;
  return { x: (sx - ox) / scale, y: (sy - oy) / scale };
};
const screenToWorld = (e: PointerEvent): { x: number; y: number } => ({ x: (e.clientX - ox) / scale, y: (e.clientY - oy) / scale });

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  canvas.style.cursor = 'grabbing';
  game.pointer('down', screenToWorld(e));
});
canvas.addEventListener('pointermove', (e) => game.pointer('move', screenToWorld(e)));
const up = (e: PointerEvent): void => {
  canvas.style.cursor = 'grab';
  game.pointer('up', screenToWorld(e));
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);

// ---------- Drawing ----------
function frame(now: number): void {
  game.update(now);
  g!.setTransform(dpr, 0, 0, dpr, 0, 0);
  g!.fillStyle = '#0b0d12';
  g!.fillRect(0, 0, innerWidth, innerHeight);
  if (stream && video.readyState >= 2) {
    const r = videoRect();
    g!.save();
    g!.translate(r.x + r.w, r.y);
    g!.scale(-1, 1);
    g!.globalAlpha = 0.55;
    g!.drawImage(video, 0, 0, r.w, r.h);
    g!.restore();
  } else {
    const sky = g!.createLinearGradient(0, 0, 0, innerHeight);
    sky.addColorStop(0, '#1a2036');
    sky.addColorStop(1, '#0b0d12');
    g!.fillStyle = sky;
    g!.fillRect(0, 0, innerWidth, innerHeight);
  }
  g!.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
  game.draw(g!);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- Panel ----------
const levelSelect = $<HTMLSelectElement>('level');
LEVELS.forEach((l, i) => levelSelect.add(new Option(`Level ${i + 1}: ${l.name}`, String(i))));
levelSelect.addEventListener('change', () => {
  game.load(Number(levelSelect.value));
  levelSelect.blur();
});
$('restart').addEventListener('click', () => game.restart());
$('sound').addEventListener('click', () => {
  game.soundOn = !game.soundOn;
  $('sound').textContent = game.soundOn ? 'Sound on' : 'Sound off';
  $('sound').setAttribute('aria-pressed', String(game.soundOn));
});
$('camera').addEventListener('click', () => (stream ? cameraOff() : void cameraOn()));

const card = $('card');
let cardAction: (() => void) | null = null;
function showCard(title: string, text: string, go: string, action: () => void, small = ''): void {
  $('card-title').textContent = title;
  $('card-text').textContent = text;
  $('card-small').textContent = small;
  $('card-go').textContent = go;
  $('card-mouse').hidden = true;
  cardAction = action;
  card.hidden = false;
}
$('card-go').addEventListener('click', () => {
  card.hidden = true;
  if (cardAction) {
    cardAction();
    cardAction = null;
  } else void cameraOn();
});
$('card-mouse').addEventListener('click', () => {
  card.hidden = true;
});

function hint(text: string, ms = 0): void {
  const el = $('hint');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(hintTimer);
  if (ms) hintTimer = window.setTimeout(() => (el.hidden = true), ms);
}

let lastPhase: SlingState['phase'] = 'aim';
game.onChange = (s) => {
  $('level-name').textContent = s.levelName;
  $('score').textContent = String(s.score);
  $('orbs').textContent = String(s.shotsLeft);
  $('cores').textContent = String(s.coresLeft);
  levelSelect.value = String(s.level);
  if (s.phase !== lastPhase) {
    if (s.phase === 'won') showCard('Tower down', `Score ${s.score}. On to the next one.`, 'Next level', () => game.next());
    else if (s.phase === 'done') showCard('Every tower down', `Final score ${s.score}.`, 'Play again', () => game.load(0));
    else if (s.phase === 'lost') showCard('Out of orbs', `${s.coresLeft} ${s.coresLeft === 1 ? 'core is' : 'cores are'} still standing.`, 'Try again', () => game.restart());
    else if (s.phase === 'aim' && (lastPhase === 'won' || lastPhase === 'lost' || lastPhase === 'done')) card.hidden = true;
    lastPhase = s.phase;
  }
};
game.onChange(game.state());

addEventListener('keydown', (e) => {
  if (e.key === 'r' || e.key === 'R') game.restart();
  if (e.key === 'n' || e.key === 'N') game.next();
});

// Tests drive the game with made-up hands instead of a camera.
if (localStorage.getItem('opi-test')) {
  Object.assign(window, {
    opiSling: {
      hands: (h: Array<Array<{ x: number; y: number }>>, t?: number) => game.hands(h, t),
      state: () => game.state(),
      load: (n: number) => game.load(n),
    },
  });
}
