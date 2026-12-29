// Eight Ball: draws the table, turns pointer drags into shots, runs the computer player and plays soft table sounds.
// In a room it also plays someone else there: each side runs the same table from the same rack, the shooter sends
// the exact strike, and when the balls stop the shooter's table is the one everyone keeps.
import { Game, W, H, R, HEAD_X, POCKETS, BREAK_BOOST, preview, planning, groupOf, rng, still, MAX_SPEED, type Ball, type Player, type Phase, type Group, type Plan, type Preview, type Spin } from './pool-engine';
import { poolRoom } from './gamescene';
import { RAIL, CUE_LENGTH, BallArt, colorOf, drawAimLines, drawCue, drawShadow, drawTable, smallTable } from './pool-draw';
import { TABLES, tableNamed } from './pool-tables';
import { connect, type GameLink } from './gamelink';
import { COMPUTER, record as tallyUp, scoreWith } from './tally';
import { FUN, COIN_STEPS, WORDS_MAX, words, wishes, readStake, readDeal, readTally, same, agree, honest, forWhat, coinWord, coins, addCoins, topUp, record, saveRecord, owed, owe, changeOwed, type Stake, type Deal, type Tally, type Owed } from './pool-stakes';
import { Glide, OneEuro } from './handfilter.ts';
import type { HandWatch } from './fx';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('stage');
const ctx = canvas.getContext('2d')!;
let game: Game | null = null;
let mode: 'computer' | 'friend' | 'room' = 'computer';
let thinking = false;

// ---------- Fitting the table to the window (turned on its side on a tall phone) ----------
const view = { s: 1, ox: 0, oy: 0, rot: false, dpr: 1 };
function layout(): void {
  view.dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = innerWidth;
  const h = innerHeight;
  canvas.width = Math.round(w * view.dpr);
  canvas.height = Math.round(h * view.dpr);
  view.rot = h > w * 1.15;
  document.body.classList.toggle('tall', view.rot);
  const top = 66;
  const bottom = view.rot ? 92 : 46; // on a phone the aim wheel lies under the table
  const left = w < 520 ? 50 : 74; // the power bar and the spin ball stand here
  const right = view.rot ? 10 : 58; // and the aim wheel here
  const tw = (view.rot ? H : W) + RAIL * 2;
  const th = (view.rot ? W : H) + RAIL * 2;
  view.s = Math.max(0.1, Math.min((w - left - right) / tw, (h - top - bottom) / th));
  const drawnW = (view.rot ? H : W) * view.s;
  const drawnH = (view.rot ? W : H) * view.s;
  view.ox = left + (w - left - right - drawnW) / 2;
  view.oy = top + (h - top - bottom - drawnH) / 2;
}
function toWorld(px: number, py: number): { x: number; y: number } {
  const u = (px - view.ox) / view.s;
  const v = (py - view.oy) / view.s;
  return view.rot ? { x: v, y: H - u } : { x: u, y: v };
}
function setWorldTransform(): void {
  const { s, ox, oy, dpr } = view;
  if (view.rot) ctx.setTransform(0, dpr * s, -dpr * s, 0, dpr * (ox + H * s), dpr * oy);
  else ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
}

// ---------- Sound: short soft noise, no tones ----------
let audio: AudioContext | null = null;
let soundOn = localStorage.getItem('pool-sound') !== 'off';
function click(volume: number, deep = false): void {
  if (!soundOn || volume < 0.02) return;
  try {
    audio ??= new AudioContext();
    const len = Math.round(audio.sampleRate * (deep ? 0.14 : 0.035));
    const buf = audio.createBuffer(1, len, audio.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, deep ? 2 : 4);
    const src = audio.createBufferSource();
    src.buffer = buf;
    const filter = audio.createBiquadFilter();
    filter.type = deep ? 'lowpass' : 'bandpass';
    filter.frequency.value = deep ? 380 : 2600;
    const gain = audio.createGain();
    gain.gain.value = Math.min(0.6, volume) * 0.7;
    src.connect(filter).connect(gain).connect(audio.destination);
    src.start();
  } catch {
    // No sound device: play on silently.
  }
}
/** A clock's tick (or its softer tock), so many seconds from now. */
function tick(wait: number, high: boolean, loud: boolean): void {
  ticks++;
  if (!soundOn) return;
  try {
    audio ??= new AudioContext();
    const buf = audio.createBuffer(1, Math.round(audio.sampleRate * 0.05), audio.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (audio.sampleRate * 0.006));
    const src = audio.createBufferSource();
    src.buffer = buf;
    const wood = audio.createBiquadFilter();
    wood.type = 'bandpass';
    wood.frequency.value = high ? 2900 : 2100;
    wood.Q.value = 5;
    const gain = audio.createGain();
    gain.gain.value = loud ? 2.2 : 1.2; // the narrow filter takes most of it away
    src.connect(wood).connect(gain).connect(audio.destination);
    src.start(audio.currentTime + Math.max(0, wait));
    tickSound = src;
  } catch {
    // No sound device: the ring around the name still shows the time.
  }
}
function renderSound(): void {
  $('sound').setAttribute('aria-pressed', String(soundOn));
}
$('sound').addEventListener('click', () => {
  soundOn = !soundOn;
  localStorage.setItem('pool-sound', soundOn ? 'on' : 'off');
  renderSound();
});
renderSound();

// ---------- The table you play on. In a match either player changes it for everyone; it only changes the looks ----------
let look = tableNamed(localStorage.getItem('pool-table'));
const tablesEl = $('tables');
function showTables(on: boolean): void {
  if (on && !tablesEl.childElementCount)
    for (const t of TABLES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.table = t.id;
      b.append(smallTable(t, 220), t.name);
      b.addEventListener('click', () => {
        look = t;
        localStorage.setItem('pool-table', t.id);
        markTable();
        if (mode === 'room' && table && table.mySeat !== -1) link?.send({ t: 'look', id: t.id });
      });
      tablesEl.append(b);
    }
  markTable();
  tablesEl.hidden = !on;
  $('table-btn').setAttribute('aria-expanded', String(on));
}
/** The table someone else picked for the match. Your own pick is kept for your next game. */
function theirLook(id: unknown): void {
  const t = TABLES.find((x) => x.id === id);
  if (!t) return;
  look = t;
  markTable();
}
function markTable(): void {
  for (const b of tablesEl.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.table === look.id));
}
$('table-btn').addEventListener('click', () => showTables(tablesEl.hidden === true));
addEventListener('pointerdown', (e) => {
  if (!tablesEl.hidden && !(e.target as Element).closest('#tables, #table-btn')) showTables(false);
});

// ---------- Starting and ending ----------
function start(m: 'computer' | 'friend'): void {
  leaveTable();
  mode = m;
  const players: [Player, Player] =
    m === 'computer'
      ? [
          { name: 'You', group: null, computer: false },
          { name: 'Computer', group: null, computer: true },
        ]
      : [
          { name: 'Player 1', group: null, computer: false },
          { name: 'Player 2', group: null, computer: false },
        ];
  game = new Game(players);
  counted = false;
  outcome = '';
  thinking = false;
  art.clear(); // a fresh rack has its numbers facing you
  newTurn();
  $('card').hidden = true;
  renderHud();
}
$('vs-computer').addEventListener('click', () => start('computer'));
$('vs-friend').addEventListener('click', () => start('friend'));
$('restart').addEventListener('click', showStart);
const HOW = $('card-text').textContent ?? '';
function showStart(): void {
  leaveTable();
  game = null;
  $('card-title').textContent = 'Eight Ball';
  $('card-text').textContent = HOW;
  outcome = '';
  $('vs-computer').textContent = 'Play the computer';
  $('vs-friend').textContent = 'Two players here';
  $('card').hidden = false;
  renderShotTools();
  $('turn-line').hidden = true;
  renderRoomButtons();
}
function showEnd(): void {
  if (!game) return;
  $('card-title').textContent = game.winner !== null ? `${game.players[game.winner].name} won` : 'Game over';
  $('card-text').textContent = [game.message, outcome].filter(Boolean).join(' ');
  $('vs-computer').textContent = mode === 'computer' ? 'Play the computer again' : 'Play the computer';
  $('vs-friend').textContent = mode === 'friend' ? 'Two players again' : 'Two players here';
  $('card').hidden = false;
  renderShotTools();
  renderRoomButtons();
}

// ---------- The bar on top: who plays, their balls, and the clock around them ----------
function renderHud(): void {
  if (!game) return;
  const g = game;
  g.players.forEach((p, i) => {
    const seat = $(`seat-${i}`);
    seat.classList.toggle('now', g.turn === i && g.phase !== 'over');
    seat.querySelector('.seat-name')!.textContent = p.name;
    seat.querySelector('.seat-face')!.textContent = p.name.trim().slice(0, 1).toUpperCase() || '?';
    const row = seat.querySelector('.seat-group')!;
    row.replaceChildren();
    if (!p.group) {
      row.textContent = g.breakShot ? '' : 'Any ball';
      return;
    }
    const left = new Set(g.left(p.group));
    const own = p.group === 'solids' ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15];
    for (const id of left.size ? own : [8]) {
      const dot = document.createElement('i');
      dot.className = (id > 8 ? 'stripe' : '') + (left.size && !left.has(id) ? ' gone' : '');
      dot.style.setProperty('--c', colorOf(id));
      row.append(dot);
    }
    row.setAttribute('aria-label', left.size ? `${p.group}, ${left.size} left` : 'on the eight');
  });
  renderScore();
  const line = $('turn-line');
  line.textContent = g.message;
  line.hidden = !g.message || g.phase === 'over';
  renderShotTools();
}

// ---------- The clock: playing another person, each shot has 30 seconds ----------
const SHOT_MS = 30000;
let turnAt = 0;
/** The last beat (in seconds left) that has its tick. */
let lastBeat = Infinity;
let ticks = 0;
let tickSound: AudioBufferSourceNode | null = null;
const timed = () => !!game && mode !== 'computer' && game.phase === 'aim' && game.winner === null;
/** A new shot is up: the clock starts again, and the cue points at the nearest ball that may be hit. */
function newTurn(): void {
  turnAt = performance.now();
  lastBeat = Infinity;
  tickSound?.stop(); // one may still be waiting for its moment
  tickSound = null;
  aim = null;
  drag = null;
  handAims = [];
  aimLocked = false;
  setSpin({ x: 0, y: 0 });
}
window.setInterval(() => {
  const left = timed() ? Math.max(0, 1 - (performance.now() - turnAt) / SHOT_MS) : 1;
  for (const i of [0, 1]) {
    const seat = $(`seat-${i}`);
    const mine = timed() && game!.turn === i;
    seat.style.setProperty('--left', String(mine ? left : 1));
    seat.classList.toggle('timed', mine);
    seat.classList.toggle('hurry', mine && left < 0.34);
  }
  if (!timed()) return;
  // Two people at one device: the clock waits while the page is hidden.
  if (mode === 'friend' && document.hidden) turnAt += 250;
  // Your own clock ticks once a second from ten seconds left, then twice a second and louder for the last five.
  const secs = (left * SHOT_MS) / 1000;
  const beat = secs > 10 ? 10 : secs > 5 ? Math.floor(secs) : Math.floor(secs * 2) / 2;
  if (beat > 0 && beat < lastBeat && secs - beat < 0.27 && myTurn()) {
    lastBeat = beat;
    tick(secs - beat, beat % 1 === 0, beat <= 5);
  }
  if (left > 0 || !myTurn()) return;
  game!.timeout();
  if (mode === 'room' && link) link.send({ t: 'time', s: snap(game!) });
  newTurn();
  renderHud();
}, 250);

// ---------- Aiming ----------
// The cue only moves when you ask it to. A click or a tap points it there, a drag on the table turns it, the wheel at
// the side turns it by a hair. Grab the cue itself (or its line) and pull back: from then on the aim is locked and only
// the power changes. Let go to shoot, or push it back to change your mind. The power bar does the same.
interface Aim {
  angle: number;
  power: number;
}
interface At {
  x: number;
  y: number;
}
let aim: Aim | null = null;
/** Where a hand on the camera pointed in the last half second. */
let handAims: { at: number; angle: number }[] = [];
/** You set the aim yourself with the mouse, the wheel or the keys, so a hand on the camera leaves it alone. */
let aimLocked = false;
let spin: Spin = { x: 0, y: 0 };
const PULL = 230; // screen pixels of pull for full power, where there is room for it
const SWING = 170; // closer to the white than this many screen pixels, a drag turns the cue less, so it never whips around
/** Where the drag began (from), where it was last (at), and how far it has been. */
type Drag =
  | { kind: 'pull'; from: At; full: number }
  | { kind: 'grab'; from: At; behind: boolean; tap: boolean; since: number }
  | { kind: 'turn'; from: At; at: At; moved: number; since: number }
  | { kind: 'place' }
  | { kind: 'bar'; y: number };
let drag: Drag | null = null;
/** A quick press that slipped a little is still a click: the cue points where it was pressed. */
const isClick = (d: Drag): d is Extract<Drag, { kind: 'turn' }> => d.kind === 'turn' && (d.moved < 7 || (d.moved < 16 && performance.now() - d.since < 220));

const myTurn = () =>
  !!game &&
  game.phase === 'aim' &&
  game.winner === null &&
  (mode === 'room' ? !!table && table.mySeat === game.turn && !awaitingRest : !game.shooter.computer);

/** The way from the white to a point on the screen. */
function angleTo(px: number, py: number): number {
  const w = toWorld(px, py);
  return Math.atan2(w.y - game!.cue.y, w.x - game!.cue.x);
}
/** Towards the nearest ball that may be hit, so the cue is never lost at the start of a turn. */
function firstAim(): Aim {
  const g = game!;
  const ok = new Set(g.legalTargets());
  const near = g.balls.filter((b) => !b.potted && ok.has(b.id)).sort((a, b) => Math.hypot(a.x - g.cue.x, a.y - g.cue.y) - Math.hypot(b.x - g.cue.x, b.y - g.cue.y))[0];
  return { angle: near ? Math.atan2(near.y - g.cue.y, near.x - g.cue.x) : 0, power: 0 };
}
const nearCue = (px: number, py: number, reach: number) => {
  const w = toWorld(px, py);
  return Math.hypot(w.x - game!.cue.x, w.y - game!.cue.y) < reach;
};
/** The way the cue is pulled, on the screen. */
function backwards(): At {
  const dx = -Math.cos(aim!.angle);
  const dy = -Math.sin(aim!.angle);
  return view.rot ? { x: -dy, y: dx } : { x: dx, y: dy };
}
/** Whether a point on the screen is on the cue (or the white itself), somewhere along the aim in front of it, or neither. */
function overCue(px: number, py: number, reach: number): 'cue' | 'line' | null {
  if (!game || !aim) return null;
  const w = toWorld(px, py);
  const x = w.x - game.cue.x;
  const y = w.y - game.cue.y;
  const along = x * Math.cos(aim.angle) + y * Math.sin(aim.angle);
  const off = Math.abs(y * Math.cos(aim.angle) - x * Math.sin(aim.angle));
  if (off > Math.max(R * 1.25, reach / view.s)) return null;
  if (along < R * 1.2) return along > -(R + 5 + aim.power * 110 + CUE_LENGTH) ? 'cue' : null;
  return 'line'; // also past the ball it hits, so you can pull back from the very spot you clicked
}
const onBall = (px: number, py: number) => {
  const w = toWorld(px, py);
  return game!.balls.some((b) => b.id !== 0 && !b.potted && Math.hypot(b.x - w.x, b.y - w.y) < R * 1.15);
};

/** Takes the cue at this point. Full power is a comfortable pull, or less when the screen ends sooner. */
function pullFrom(from: At): Drag {
  const b = backwards();
  const room = Math.min(b.x > 0.01 ? (innerWidth - from.x) / b.x : b.x < -0.01 ? -from.x / b.x : Infinity, b.y > 0.01 ? (innerHeight - from.y) / b.y : b.y < -0.01 ? -from.y / b.y : Infinity);
  return { kind: 'pull', from, full: Math.max(80, Math.min(PULL, room * 0.86)) };
}
function pressAt(px: number, py: number, reach: number): void {
  const from = { x: px, y: py };
  aim ??= firstAim();
  aim.power = 0;
  const on = overCue(px, py, reach);
  if (on) drag = { kind: 'grab', from, behind: on === 'cue', tap: on === 'line' || onBall(px, py), since: performance.now() };
  else drag = { kind: 'turn', from, at: from, moved: 0, since: performance.now() };
}
/** The mouse or finger moved while down. */
function dragTo(px: number, py: number): void {
  if (!game || !drag) return;
  if (drag.kind === 'place') {
    const w = toWorld(px, py);
    const maxX = game.ballInHand === 'kitchen' ? HEAD_X : W - R;
    game.placeCue(Math.max(R, Math.min(maxX, w.x)), Math.max(R, Math.min(H - R, w.y)));
    return;
  }
  if (!aim) return;
  if (drag.kind === 'grab') {
    // The first bit of the way decides: backwards takes the cue, sideways turns it.
    const mx = px - drag.from.x;
    const my = py - drag.from.y;
    const far = Math.hypot(mx, my);
    if (far < 7) return;
    const b = backwards();
    const back = (mx * b.x + my * b.y) / far > (drag.behind ? 0.45 : 0.8);
    drag = back ? pullFrom(drag.from) : { kind: 'turn', from: drag.from, at: drag.from, moved: far, since: drag.since };
  }
  if (drag.kind === 'pull') {
    const b = backwards();
    const pulled = (px - drag.from.x) * b.x + (py - drag.from.y) * b.y;
    aim.power = Math.max(0, Math.min(1, (pulled - 6) / drag.full));
  } else if (drag.kind === 'turn') {
    drag.moved = Math.max(drag.moved, Math.hypot(px - drag.from.x, py - drag.from.y));
    const was = toWorld(drag.at.x, drag.at.y);
    const now = toWorld(px, py);
    const near = Math.min(Math.hypot(was.x - game.cue.x, was.y - game.cue.y), Math.hypot(now.x - game.cue.x, now.y - game.cue.y)) * view.s;
    const by = angleTo(px, py) - angleTo(drag.at.x, drag.at.y);
    aim.angle += Math.atan2(Math.sin(by), Math.cos(by)) * Math.min(1, near / SWING);
    drag.at = { x: px, y: py };
  }
}
function releaseAt(): void {
  const d = drag;
  drag = null;
  if (!d || !aim || !game) return;
  if (d.kind === 'pull' || d.kind === 'bar') {
    if (aim.power > 0.03) return takeShot(aim.angle, aim.power);
    aim.power = 0;
  } else if (isClick(d) || (d.kind === 'grab' && (d.tap || (performance.now() - d.since < 220 && !nearCue(d.from.x, d.from.y, R * 2.2))))) aim.angle = angleTo(d.from.x, d.from.y); // a click points the cue there, also where the stick itself lay in the way
}
canvas.addEventListener('pointerdown', (e) => {
  $('spin-pop').hidden = true;
  if (!myTurn() || drag) return;
  canvas.setPointerCapture(e.pointerId);
  const finger = e.pointerType !== 'mouse';
  if (game!.ballInHand && nearCue(e.clientX, e.clientY, R * (finger ? 3.4 : 2.2))) {
    drag = { kind: 'place' };
    return;
  }
  aimLocked = true;
  pressAt(e.clientX, e.clientY, finger ? 26 : 15);
  showGrip(e);
});
canvas.addEventListener('pointermove', (e) => {
  if (drag) dragTo(e.clientX, e.clientY);
  showGrip(e);
});
canvas.addEventListener('pointerup', (e) => {
  releaseAt();
  showGrip(e);
});
/** The pointer says what a press would do: move the white, take the cue, or aim. */
function showGrip(e: PointerEvent): void {
  if (e.pointerType !== 'mouse') return;
  let grip = '';
  if (drag) grip = drag.kind === 'turn' ? '' : 'grabbing';
  else if (myTurn()) grip = game!.ballInHand && nearCue(e.clientX, e.clientY, R * 2.2) ? 'move' : overCue(e.clientX, e.clientY, 15) === 'cue' ? 'grab' : '';
  if (canvas.style.cursor !== grip) canvas.style.cursor = grip;
}

// The aim wheel: slide it, or roll the mouse wheel over the table, and the cue turns by a hair.
const wheelEl = $('aim-wheel');
const FINE = 0.0009; // of a turn for each pixel the wheel slides
let wheelAt = 0;
function turnFine(px: number): void {
  if (!myTurn()) return;
  aim ??= firstAim();
  aim.angle += px * FINE;
  aimLocked = true;
  wheelAt += px;
  wheelEl.style.setProperty('--at', `${((wheelAt % 14) + 14) % 14}px`);
}
let wheelFrom: number | null = null;
/** On a phone the table lies on its side and the wheel lies flat under it. */
const alongWheel = (e: PointerEvent) => (view.rot ? -e.clientX : e.clientY);
wheelEl.addEventListener('pointerdown', (e) => {
  if (!myTurn() || drag) return;
  e.preventDefault();
  wheelEl.setPointerCapture(e.pointerId);
  wheelFrom = alongWheel(e);
});
wheelEl.addEventListener('pointermove', (e) => {
  if (wheelFrom === null) return;
  const to = alongWheel(e);
  turnFine(to - wheelFrom);
  wheelFrom = to;
});
for (const t of ['pointerup', 'pointercancel'] as const) wheelEl.addEventListener(t, () => (wheelFrom = null));
for (const el of [canvas, wheelEl])
  el.addEventListener(
    'wheel',
    (e) => {
      if (!myTurn() || drag) return;
      e.preventDefault();
      turnFine(Math.sign(e.deltaY) * 2.8);
    },
    { passive: false },
  );

// The power bar: pull it down and let go to shoot, slide it back up to change your mind.
const powerEl = $('power');
powerEl.addEventListener('pointerdown', (e) => {
  if (!myTurn()) return;
  e.preventDefault();
  powerEl.setPointerCapture(e.pointerId);
  aim ??= firstAim();
  drag = { kind: 'bar', y: e.clientY };
});
powerEl.addEventListener('pointermove', (e) => {
  if (drag?.kind !== 'bar' || !aim) return;
  aim.power = Math.max(0, Math.min(1, (e.clientY - drag.y - 4) / (powerEl.clientHeight * 0.8)));
});
powerEl.addEventListener('pointerup', releaseAt);
powerEl.addEventListener('pointercancel', () => {
  drag = null;
  if (aim) aim.power = 0;
});

// Spin: where the cue tip meets the white. Top follows on, bottom draws back, the sides change how it leaves a cushion.
const spinBall = $('spin-ball');
function setSpin(to: Spin): void {
  const far = Math.hypot(to.x, to.y);
  const k = far > 1 ? 1 / far : 1;
  spin = { x: to.x * k, y: to.y * k };
  for (const el of [$('spin-btn'), spinBall]) {
    el.style.setProperty('--sx', String(spin.x));
    el.style.setProperty('--sy', String(-spin.y));
  }
  const say = [spin.y > 0.15 ? 'follow' : spin.y < -0.15 ? 'draw' : '', spin.x < -0.15 ? 'left' : spin.x > 0.15 ? 'right' : ''].filter(Boolean).join(' and ');
  $('spin-say').textContent = say ? say[0].toUpperCase() + say.slice(1) : 'No spin';
}
function spinFrom(e: PointerEvent): void {
  const r = spinBall.getBoundingClientRect();
  setSpin({ x: ((e.clientX - r.left) / r.width - 0.5) * 2.9, y: -((e.clientY - r.top) / r.height - 0.5) * 2.9 });
}
$('spin-btn').addEventListener('click', () => {
  if (myTurn()) $('spin-pop').hidden = !$('spin-pop').hidden;
});
spinBall.addEventListener('pointerdown', (e) => {
  spinBall.setPointerCapture(e.pointerId);
  spinFrom(e);
});
spinBall.addEventListener('pointermove', (e) => {
  if (e.buttons) spinFrom(e);
});
$('spin-none').addEventListener('click', () => setSpin({ x: 0, y: 0 }));

/** The bar and the spin ball show only while there is a table to play on, and dim when it is not your shot. */
function renderShotTools(): void {
  const on = !!game && game.phase !== 'over' && $('card').hidden;
  $('shot-tools').hidden = !on;
  $('shot-tools').classList.toggle('off', !myTurn());
  wheelEl.hidden = !on;
  wheelEl.classList.toggle('off', !myTurn());
  if (!on || !myTurn()) $('spin-pop').hidden = true;
}

/** Strikes the cue ball, and in a room tells the others exactly how. */
function takeShot(angle: number, power: number): void {
  if (!game || !game.shoot(angle, power, spin)) return;
  click(power);
  stroke = { x: game.cue.x, y: game.cue.y, angle, power, at: performance.now() };
  const used = spin;
  newTurn();
  if (mode === 'room' && table && link) {
    shooterSeat = game.turn;
    const c = game.cue;
    link.send({ t: 'shot', n: ++shotNo, cx: c.x, cy: c.y, vx: c.vx, vy: c.vy, sx: used.x, sy: used.y });
  }
  renderHud();
}
canvas.addEventListener('pointercancel', () => {
  drag = null;
  if (aim) aim.power = 0;
});

// Keys: arrows aim and set power, Space shoots, R starts over.
let keyPower = 0.5;
addEventListener('keydown', (e) => {
  if (e.key === 'r' || e.key === 'R') return showStart();
  if (!myTurn()) return;
  const step = e.shiftKey ? 0.002 : 0.012;
  aim ??= firstAim();
  if (e.key === 'ArrowLeft') aim.angle -= step;
  else if (e.key === 'ArrowRight') aim.angle += step;
  else if (e.key === 'ArrowUp') aim.power = keyPower = Math.min(1, keyPower + 0.05);
  else if (e.key === 'ArrowDown') aim.power = keyPower = Math.max(0.05, keyPower - 0.05);
  else if (e.key === ' ' || e.key === 'Enter') takeShot(aim.angle, keyPower);
  else return;
  aimLocked = true;
  e.preventDefault();
});

// ---------- The computer's turn ----------
const WOBBLE: Record<string, number> = { easy: 0.022, normal: 0.007, hard: 0.0012 };
let level = localStorage.getItem('pool-level') ?? 'normal';
if (!Object.hasOwn(WOBBLE, level)) level = 'normal';
function renderLevel(): void {
  for (const b of $('levels').querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.level === level));
}
$('levels').addEventListener('click', (e) => {
  const to = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.level;
  if (!to) return;
  level = to;
  localStorage.setItem('pool-level', level);
  renderLevel();
});
renderLevel();

/** Works out a shot a few milliseconds at a time, so nothing else on the page stutters. */
function think(g: Game, done: (plan: Plan) => void): void {
  const work = planning(g, Math.random, WOBBLE[level]);
  const go = () => {
    if (game !== g) return;
    const until = performance.now() + 5;
    while (performance.now() < until) {
      const r = work.next();
      if (r.done) return done(r.value);
    }
    window.setTimeout(go, 4);
  };
  go();
}
function computerTurn(): void {
  if (!game || thinking || game.phase !== 'aim' || game.winner !== null || !game.shooter.computer) return;
  thinking = true;
  const g = game;
  const began = performance.now();
  think(g, (plan) => {
    const wait = Math.max(0, 700 - (performance.now() - began));
    window.setTimeout(() => {
      if (game !== g) return;
      if (plan.place) g.placeCue(plan.place.x, plan.place.y);
      // Swing the cue onto the line, pull back, then shoot.
      const from = firstAim().angle;
      const turn = Math.atan2(Math.sin(plan.angle - from), Math.cos(plan.angle - from));
      const t0 = performance.now();
      const play = () => {
        if (game !== g) return;
        const t = performance.now() - t0;
        const swing = Math.min(1, t / 650);
        aim = { angle: from + turn * (1 - (1 - swing) ** 3), power: plan.power * Math.max(0, Math.min(1, (t - 850) / 500)) };
        if (t < 1450) return void requestAnimationFrame(play);
        g.shoot(plan.angle, plan.power);
        click(plan.power);
        stroke = { x: g.cue.x, y: g.cue.y, angle: plan.angle, power: plan.power, at: performance.now() };
        aim = null;
        thinking = false;
        renderHud();
      };
      requestAnimationFrame(play);
    }, wait);
  });
}

// ---------- Drawing ----------
/** The cue's last strike, for the short follow-through. */
let stroke: { x: number; y: number; angle: number; power: number; at: number } | null = null;
const art = new Map<number, BallArt>();
const artOf = (id: number): BallArt => {
  let a = art.get(id);
  if (!a) art.set(id, (a = new BallArt(id, view.rot)));
  return a;
};
/** Balls on their way down a pocket. */
interface Drop {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** How far below the cloth, and how fast it falls. */
  z: number;
  vz: number;
  /** How it was rolling. */
  rx: number;
  ry: number;
  p: (typeof POCKETS)[number];
}
let drops: Drop[] = [];
const DEEP = 95;
const seen = new Map<number, { x: number; y: number; vx: number; vy: number; rx: number; ry: number }>();
/** A ball at a pocket keeps its speed, tips over the edge, falls faster and faster, and knocks off the far side. */
function fall(d: Drop, dt: number): boolean {
  const { p } = d;
  for (let left = dt; left > 0; left -= 1 / 480) {
    const t = Math.min(left, 1 / 480);
    let dx = d.x - p.x;
    let dy = d.y - p.y;
    let out = Math.hypot(dx, dy) || 0.001;
    // While part of it still rests on the edge it rolls inwards and only begins to sink
    const on = Math.max(0, Math.min(1, (out - (p.r - R)) / R)) * Math.max(0, 1 - d.z / R);
    d.vx -= (dx / out) * on * 1500 * t;
    d.vy -= (dy / out) * on * 1500 * t;
    d.vz += 1750 * (1 - on * 0.8) * t;
    d.x += d.vx * t;
    d.y += d.vy * t;
    d.z += d.vz * t;
    dx = d.x - p.x;
    dy = d.y - p.y;
    out = Math.hypot(dx, dy) || 0.001;
    const wall = p.r - R * 0.8;
    const into = (d.vx * dx + d.vy * dy) / out;
    if (out > wall && into > 0) {
      d.vx -= (1.4 * into * dx) / out;
      d.vy -= (1.4 * into * dy) / out;
      if (into > 60) click(0.12 + (into / MAX_SPEED) * 1.2, true);
    }
  }
  artOf(d.id).roll(d.rx * dt, d.ry * dt, 0);
  if (d.z < DEEP) return true;
  // Lands in the rail with the others
  click(0.62, true);
  window.setTimeout(() => click(0.16), 70);
  window.setTimeout(() => click(0.07), 135);
  return false;
}
function drawDrop(d: Drop): void {
  const { p } = d;
  ctx.save();
  // Nothing of it shows past the hole once it is below the cloth
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r + Math.max(0, 1 - d.z / 13) * R * 2.2, 0, Math.PI * 2);
  ctx.clip();
  const k = 1 / (1 + d.z / 150);
  // Seen from above, deeper things move towards the middle of the hole
  const x = p.x + (d.x - p.x) * k;
  const y = p.y + (d.y - p.y) * k;
  drawBallAt(d.id, x, y, k);
  ctx.fillStyle = `rgba(2, 4, 7, ${Math.min(0.96, d.z / 62)})`;
  ctx.beginPath();
  ctx.arc(x, y, R * k + 0.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Turns each ball by how far it really moved, and notices the ones that just went down. */
function followBalls(balls: Ball[], dt: number): void {
  for (const b of balls) {
    const was = seen.get(b.id);
    if (b.potted) {
      if (was) {
        const p = POCKETS.reduce((a, c) => (Math.hypot(c.x - was.x, c.y - was.y) < Math.hypot(a.x - was.x, a.y - was.y) ? c : a));
        const far = Math.hypot(p.x - was.x, p.y - was.y);
        if (far < 110) {
          // Seen a moment before it reached the edge: put it there, coming in at its own speed
          const near = Math.min(1, (p.r - 1) / (far || 1));
          const v = Math.hypot(was.vx, was.vy);
          const slow = Math.min(1, 950 / (v || 1));
          drops.push({ id: b.id, x: p.x + (was.x - p.x) * near, y: p.y + (was.y - p.y) * near, vx: was.vx * slow, vy: was.vy * slow, z: 0, vz: 0, rx: was.rx * slow, ry: was.ry * slow, p });
        }
        seen.delete(b.id);
      }
      continue;
    }
    if (b.rx || b.ry || b.side) artOf(b.id).roll(b.rx * dt, b.ry * dt, b.side * dt);
    seen.set(b.id, { x: b.x, y: b.y, vx: b.vx, vy: b.vy, rx: b.rx, ry: b.ry });
  }
}
function drawBallAt(id: number, x: number, y: number, k = 1): void {
  const pic = artOf(id).picture(R * view.s * view.dpr, view.rot);
  const at = view.rot ? { x: view.ox + (H - y) * view.s, y: view.oy + x * view.s } : { x: view.ox + x * view.s, y: view.oy + y * view.s };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const half = (pic.width / 2) * k;
  ctx.drawImage(pic, at.x * view.dpr - half, at.y * view.dpr - half, half * 2, half * 2);
  setWorldTransform();
}
/** The aim lines are worked out again only when something about the shot changed. */
let pvKey = '';
let pv: Preview | null = null;
function drawAim(now: number): void {
  if (stroke) {
    // The cue goes through the ball, then lifts away.
    const t = (now - stroke.at) / 1000;
    if (t < 0.34) drawCue(ctx, stroke.x, stroke.y, stroke.angle, -R + Math.min(1, t / 0.06) * 4 + Math.max(0, t - 0.1) * 60, Math.max(0, 1 - Math.max(0, t - 0.1) / 0.24));
    else stroke = null;
  }
  if (!game || !aim || game.phase !== 'aim') return;
  const cue = game.cue;
  const key = `${aim.angle},${aim.power},${spin.x},${spin.y},${cue.x},${cue.y},${game.turn},${game.breakShot}`;
  if (key !== pvKey || !pv) {
    pvKey = key;
    pv = preview(game.balls, aim.angle, aim.power || 0.5, spin);
  }
  drawAimLines(ctx, cue, pv, !pv.ball || game.legalTargets().includes(pv.ball.id), 0.8 / view.s);
  drawCue(ctx, cue.x, cue.y, aim.angle, aim.power * 110);
}

/** The room around the table, painted again only when the window or the table changes. */
let roomArt: HTMLCanvasElement | null = null;
let roomKey = '';
function room(): HTMLCanvasElement {
  const key = [canvas.width, canvas.height, look.id].join();
  if (roomArt && key === roomKey) return roomArt;
  roomKey = key;
  roomArt ??= document.createElement('canvas');
  roomArt.width = canvas.width;
  roomArt.height = canvas.height;
  const c = roomArt.getContext('2d', { alpha: false })!;
  c.scale(view.dpr, view.dpr);
  if (localStorage.getItem('opi-plain') === 'on') {
    const bg = c.createLinearGradient(0, 0, 0, innerHeight);
    bg.addColorStop(0, look.room[0]);
    bg.addColorStop(1, look.room[1]);
    c.fillStyle = bg;
    c.fillRect(0, 0, innerWidth, innerHeight);
  } else {
    const long = (W + RAIL * 2) * view.s;
    const wide = (H + RAIL * 2) * view.s;
    poolRoom(c, innerWidth, innerHeight, look.room, look.inlay, { x: view.ox - RAIL * view.s, y: view.oy - RAIL * view.s, w: view.rot ? wide : long, h: view.rot ? long : wide });
  }
  return roomArt;
}
let lastHits = 0;
let lastRails = 0;
let last = performance.now();
let wasPhase = '';
function frame(now: number): void {
  drawHand(now);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (game) {
    if (game.phase === 'rolling') {
      game.advance(dt);
      const ev = game.events;
      const speed = Math.max(...game.balls.map((b) => Math.hypot(b.vx, b.vy))) / MAX_SPEED;
      if (ev.hits > lastHits) click(0.04 + (ev.loudest / MAX_SPEED) * 0.9);
      ev.loudest = 0;
      if (ev.rails > lastRails) click(0.08 + speed * 0.4, true);
      lastHits = ev.hits;
      lastRails = ev.rails;
    } else {
      lastHits = lastRails = 0;
    }
    if (game.phase !== wasPhase) {
      if (wasPhase === 'rolling') shotEnded();
      wasPhase = game.phase;
      renderHud();
      if (game.phase === 'over') showEnd();
    }
    if (!aim && !drag && myTurn()) aim = firstAim();
    computerTurn();
    shareAim(now);
    const shown = aim ? aim.power : 0;
    powerEl.style.setProperty('--p', String(shown));
    powerEl.setAttribute('aria-valuenow', String(Math.round(shown * 100)));
    if (aim) wheelEl.setAttribute('aria-valuenow', String(Math.round((((aim.angle * 180) / Math.PI) % 360) + 360) % 360));
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(room(), 0, 0);
  setWorldTransform();
  drawTable(ctx, view.s * view.dpr, look);
  const balls = game?.balls ?? demoBalls;
  followBalls(balls, dt);
  if (game?.ballInHand && game.phase === 'aim' && !game.shooter.computer) {
    if (game.ballInHand === 'kitchen') {
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(0, 0, HEAD_X, H);
    }
    // The white may be moved: a slow ring around it with four small arrows.
    ctx.save();
    ctx.translate(game.cue.x, game.cue.y);
    ctx.strokeStyle = ctx.fillStyle = 'rgba(255, 226, 150, 0.95)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, R + 6 + Math.sin(now / 320) * 1.2, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(R + 16, 0);
      ctx.lineTo(R + 10.5, -4);
      ctx.lineTo(R + 10.5, 4);
      ctx.fill();
    }
    ctx.restore();
  }
  drops = drops.filter((d) => fall(d, dt));
  for (const d of drops) drawDrop(d);
  // The table moves in fixed steps; the little time since the last one is drawn as well, so balls glide on any screen.
  const lag = game?.phase === 'rolling' ? game.lag : 0;
  for (const b of balls) if (!b.potted) drawShadow(ctx, b.x + b.vx * lag, b.y + b.vy * lag);
  for (const b of balls) if (!b.potted) drawBallAt(b.id, b.x + b.vx * lag, b.y + b.vy * lag);
  drawAim(now);
  requestAnimationFrame(frame);
}

// ---------- Playing someone in the room ----------
// One person invites, the first to join takes the other seat, anyone else can watch. Both tables start from the
// same rack (a shared seed). The shooter sends the exact strike, and when the balls stop sends where they ended up,
// which everyone copies, so the tables never drift apart.
interface Snap {
  b: number[]; // x, y, potted (1 or 0) for each ball
  turn: 0 | 1;
  phase: Phase;
  brk: boolean;
  bih: 'kitchen' | 'anywhere' | null;
  win: 0 | 1 | null;
  g: (Group | null)[];
}
interface Msg {
  t?: unknown;
  [k: string]: unknown;
}

let link: GameLink | null = null;
/** The two people at the table (user ids), and which seat is mine (-1 when watching). */
let table: { seats: [string, string]; mySeat: 0 | 1 | -1; seed: number; deal: Deal; tally: Tally } | null = null;
let hosting: { seed: number; stake: Stake } | null = null;
/** Someone joined with words of their own, which I have not said yes to yet. */
let confirming: { from: string; stake: Stake; tally: Tally } | null = null;
let joining: { from: string; timer: number; mine: Stake; theirs: Stake } | null = null;
let invitedBy: { from: string; seed: number; stake: Stake } | null = null;
let watchOffer: [string, string] | null = null;
let wantWatch = false;
let shotNo = 0;
let shooterSeat: 0 | 1 = 0;
let awaitingRest = false;
let pendingRest: Snap | null = null;
let aimSent = 0;
let aimSig = '';

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isSeats = (v: unknown): v is [string, string] =>
  Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'string') && v[0] !== v[1];
const nameOf = (id: string) => (link && id === link.self.id ? 'You' : (link?.nameOf(id) ?? 'Someone'));

function snap(g: Game): Snap {
  return {
    b: g.balls.flatMap((b) => [b.x, b.y, b.potted ? 1 : 0]),
    turn: g.turn,
    phase: g.phase,
    brk: g.breakShot,
    bih: g.ballInHand,
    win: g.winner,
    g: g.players.map((p) => p.group),
  };
}
function validSnap(s: unknown): s is Snap {
  const x = s as Snap;
  return (
    !!x &&
    Array.isArray(x.b) &&
    x.b.length === 48 &&
    x.b.every(num) &&
    (x.turn === 0 || x.turn === 1) &&
    (x.phase === 'aim' || x.phase === 'over') &&
    typeof x.brk === 'boolean' &&
    (x.bih === null || x.bih === 'kitchen' || x.bih === 'anywhere') &&
    (x.win === null || x.win === 0 || x.win === 1) &&
    Array.isArray(x.g) &&
    x.g.length === 2 &&
    x.g.every((v) => v === null || v === 'solids' || v === 'stripes')
  );
}
function applySnap(g: Game, s: Snap): void {
  if (s.b.length !== g.balls.length * 3) return;
  const same = g.turn === s.turn && g.winner === s.win && g.ballInHand === s.bih && g.players.every((p, i) => p.group === s.g[i]);
  g.balls.forEach((b, i) => {
    b.x = s.b[i * 3];
    b.y = s.b[i * 3 + 1];
    b.potted = s.b[i * 3 + 2] === 1;
    still(b);
  });
  g.turn = s.turn;
  g.phase = s.phase;
  g.breakShot = s.brk;
  g.ballInHand = s.bih;
  g.winner = s.win;
  g.players.forEach((p, i) => (p.group = s.g[i] ?? null));
  // Our own table only disagrees if it rolled differently; then say whose turn it is plainly.
  if (!same) {
    const p = g.players[s.win ?? s.turn].name;
    g.message = s.win !== null ? `${p} won.` : p === 'You' ? 'Your shot.' : `${p} to shoot.`;
  }
  renderHud();
}

function startTable(seed: number, seats: [string, string], mySeat: 0 | 1 | -1, deal: Deal, tally: Tally): void {
  again = noAgain();
  counted = false;
  outcome = '';
  wordsIn.value = '';
  table = { seats, mySeat, seed, deal, tally: [...tally] };
  stopWaiting();
  watchOffer = null;
  mode = 'room';
  const names = seats.map(nameOf);
  game = new Game(
    [
      { name: names[0], group: null, computer: false },
      { name: names[1], group: null, computer: false },
    ],
    rng(seed),
  );
  if (mySeat !== 0) game.message = `${names[0]} breaks.`;
  if (deal.k !== 'fun') game.message = `${game.message} Playing ${forWhat(deal)}.`;
  shotNo = 0;
  awaitingRest = false;
  pendingRest = null;
  newTurn();
  aimSig = '';
  thinking = false;
  art.clear();
  wasPhase = game.phase;
  $('card').hidden = true;
  renderHud();
}

function stopWaiting(): void {
  hosting = null;
  confirming = null;
  if (joining) window.clearTimeout(joining.timer);
  joining = null;
  invitedBy = null;
  renderRoomButtons();
}

/** Gets up from the room table (or stops inviting), telling the others. */
function leaveTable(): void {
  if (link && ((table && table.mySeat !== -1) || hosting)) link.send({ t: 'leave' });
  table = null;
  again = noAgain();
  wantWatch = false;
  awaitingRest = false;
  pendingRest = null;
  stopWaiting();
  if (mode === 'room') mode = 'computer';
}

// ---------- What it is played for ----------
let pick: Stake['k'] = 'fun';
let pickCoins = 100;
const wordsIn = $<HTMLInputElement>('stake-words');
const theirWords = (s: Stake | null | undefined): string => (s?.k === 'dare' ? s.t : '');
/** What I put up myself. */
function myStake(): Stake {
  if (pick === 'coins') return { k: 'coins', n: Math.min(pickCoins, coins()) };
  return pick === 'fun' ? FUN : { k: pick, t: pick === 'dare' ? words(wordsIn.value) : '' };
}
/** Saying yes to what they offered: never more coins than I have, and my own words beside theirs. */
function yesTo(s: Stake): Stake {
  if (s.k === 'coins') return { k: 'coins', n: Math.min(s.n, coins()) };
  return s.k === 'fun' ? FUN : { k: s.k, t: s.k === 'dare' ? words(wordsIn.value) : '' };
}
for (const b of $('stake-kinds').querySelectorAll<HTMLButtonElement>('button'))
  b.addEventListener('click', () => {
    pick = b.dataset.kind as Stake['k'];
    renderRoomButtons();
    if (pick === 'dare') wordsIn.focus();
  });
for (const b of $('stake-coins').querySelectorAll<HTMLButtonElement>('button'))
  b.addEventListener('click', () => {
    pickCoins = Number(b.dataset.coins);
    renderRoomButtons();
  });

/** The person I just played, while they are still here. */
function lastOpponent(): string | null {
  const opp = table && table.mySeat !== -1 && game?.phase === 'over' ? table.seats[1 - table.mySeat] : null;
  return opp && link?.mates.some((m) => m.id === opp) ? opp : null;
}
/** An offer I have not answered: an invite, or the other person asking for a rematch. */
function offerNow(): { from: string; stake: Stake } | null {
  const opp = lastOpponent();
  if (opp && again.theirs && !again.mine) return { from: opp, stake: again.theirs };
  return invitedBy && !hosting && !joining && !again.mine ? invitedBy : null;
}
/** Their words I have to say yes to before it starts. */
function confirmNow(): { from: string; stake: Stake } | null {
  if (hosting && confirming) return confirming;
  const opp = lastOpponent();
  return opp && again.mine && again.mine.k !== 'fun' && theirWords(again.theirs) && !again.okTheirs ? { from: opp, stake: again.theirs! } : null;
}
/** "If Ben wins: make me chai". */
function sayWords(from: string, s: Stake): string {
  const t = theirWords(s);
  const name = nameOf(from);
  return t ? `If ${name} wins, your dare: "${t}"` : `If ${name} wins, ${name} names the dare after.`;
}

function renderRoomButtons(): void {
  const here = !!link && link.mates.length > 0;
  const opp = lastOpponent();
  const offer = offerNow();
  const confirm = confirmNow();
  const busy = !!hosting || !!joining || !!again.mine;
  const words = (k: string) => k === 'dare';
  if (here && topUp()) showTip('You ran out of coins, so here are 500 more.', 6000);
  $('levels').hidden = busy || !!offer || !!opp;

  // The offer on the table, in plain words
  const say = $('offer');
  say.hidden = !offer && !confirm;
  if (confirm) say.textContent = sayWords(confirm.from, confirm.stake);
  else if (offer) {
    const s = offer.stake;
    const ask = `${nameOf(offer.from)} wants ${offer.from === opp ? 'a rematch' : 'to play you'}${s.k === 'fun' ? '' : ` ${forWhat(s)}`}.`;
    const mine = yesTo(s);
    say.textContent = words(s.k) ? `${ask} ${sayWords(offer.from, s)}` : s.k === 'coins' && mine.k === 'coins' && mine.n < s.n ? `${ask} You have ${coinWord(mine.n)}, so it is for that.` : ask;
  }

  // Choosing what to play for: only the one who asks picks; the other adds their own words
  const choosing = here && !busy && !offer;
  const kind = choosing ? pick : offer ? offer.stake.k : 'fun';
  $('stake').hidden = !choosing && !(offer && words(offer.stake.k));
  $('stake-kinds').hidden = !choosing;
  $('stake-coins').hidden = !choosing || pick !== 'coins';
  const have = coins();
  while (pickCoins > have && pickCoins > COIN_STEPS[0]) pickCoins = COIN_STEPS[Math.max(0, COIN_STEPS.indexOf(pickCoins as 100) - 1)];
  for (const b of $('stake-kinds').querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.kind === pick));
  for (const b of $('stake-coins').querySelectorAll<HTMLButtonElement>('button')) {
    b.setAttribute('aria-pressed', String(Number(b.dataset.coins) === pickCoins));
    b.disabled = Number(b.dataset.coins) > have;
  }
  wordsIn.hidden = !words(kind);
  wordsIn.placeholder = 'Your dare for the loser';
  wordsIn.setAttribute('aria-label', wordsIn.placeholder);
  const note = $('stake-note');
  note.hidden = kind === 'fun' || (kind === 'coins' && !choosing);
  note.textContent =
    kind === 'coins'
      ? `Pretend coins, not real money. You have ${have.toLocaleString('en-IN')}.`
      : kind === 'wish'
        ? 'The loser owes the winner one wish. They add up here, nothing to write.'
        : 'Leave it empty to say it after you win. You both see it before you play.';

  const vsRoom = $('vs-room');
  vsRoom.hidden = !here || busy || (!!offer && offer.from !== opp);
  vsRoom.textContent = opp ? 'Rematch' : 'Play someone here';
  const join = $('join-room');
  join.hidden = !invitedBy || offer?.from !== invitedBy.from || offer.from === opp || busy;
  if (invitedBy) join.textContent = `Join ${nameOf(invitedBy.from)}`;
  $('deal-yes').hidden = !confirm;
  $('for-fun').hidden = !confirm && !(offer && offer.stake.k !== 'fun');
  const watch = $('watch-room');
  watch.hidden = !watchOffer || busy || !!table;
  if (watchOffer) watch.textContent = `Watch ${nameOf(watchOffer[0])} and ${nameOf(watchOffer[1])}`;
  $('cancel-room').hidden = !busy;
  $('vs-computer').hidden = busy;
  $('vs-friend').hidden = busy || !!opp;
  $('vs-computer').classList.toggle('go', !here && !invitedBy);
  renderScore();
  renderOwed();
}

/** The last thing said on the card while waiting. */
function sayCard(text: string, title = 'Eight Ball'): void {
  $('card-title').textContent = title;
  $('card-text').textContent = text;
  $('card').hidden = false;
  renderShotTools();
  renderRoomButtons();
}

function hostGame(): void {
  if (!link) return;
  if (lastOpponent()) return askAgain(false);
  const stake = myStake();
  table = null;
  stopWaiting();
  hosting = { seed: newSeed(), stake };
  link.send({ t: 'invite', seed: hosting.seed, stake });
  sayCard(stake.k === 'fun' ? 'Waiting for someone to join…' : `Waiting for someone to join, ${forWhat(stake)}…`);
}
const newSeed = () => (Math.random() * 2 ** 31) | 0;

function joinGame(from: string, stake: Stake, forFun = false): void {
  if (!link) return;
  const mine = forFun ? FUN : yesTo(stake);
  stopWaiting();
  const r = record(from);
  link.send({ t: 'join', stake: mine, tally: [r.me, r.them] }, from);
  joining = {
    from,
    mine,
    theirs: stake,
    timer: window.setTimeout(() => {
      joining = null;
      $('card-text').textContent = 'No answer. The game may have started without you.';
      renderRoomButtons();
    }, 8000),
  };
  sayCard(`Joining ${nameOf(from)}…`);
}

/** The one who invited starts it, once both have said yes to the same thing. */
function begin(from: string, deal: Deal, theirTally: Tally): void {
  if (!link || !hosting) return;
  const seats: [string, string] = [link.self.id, from];
  const seed = hosting.seed;
  // Both keep the score; if one of them lost theirs (cleared the browser), the longer memory wins.
  const r = record(from);
  const tally: Tally = theirTally[0] + theirTally[1] > r.me + r.them ? [theirTally[1], theirTally[0]] : [r.me, r.them];
  link.send({ t: 'start', seed, seats, deal, tally, look: look.id });
  startTable(seed, seats, 0, deal, tally);
}

// A rematch: each asks, and when both have, it starts by itself. The other person breaks this time and starts it.
interface Again {
  mine: Stake | null;
  theirs: Stake | null;
  /** They have seen my words and said yes. */
  okMine: boolean;
  /** I have seen their words and said yes. */
  okTheirs: boolean;
}
const noAgain = (): Again => ({ mine: null, theirs: null, okMine: false, okTheirs: false });
let again = noAgain();
function askAgain(forFun: boolean): void {
  const opp = lastOpponent();
  if (!link || !opp) return;
  const saw = !!again.theirs;
  again.mine = forFun ? FUN : again.theirs ? yesTo(again.theirs) : myStake();
  if (saw) again.okTheirs = true;
  link.send({ t: 'again', stake: again.mine, saw }, opp);
  tryAgain();
}
function tryAgain(): void {
  const opp = lastOpponent();
  if (!link || !table || !opp) return;
  const { mine, theirs } = again;
  if (mine && theirs) {
    const deal = agree(mine, theirs);
    const settled = deal.k === 'fun' || deal.k === 'coins' || ((again.okTheirs || !theirWords(theirs)) && (again.okMine || !theirWords(mine)));
    if (settled && table.mySeat === 1) {
      const seed = newSeed();
      const seats: [string, string] = [link.self.id, opp];
      const tally: Tally = [table.tally[1], table.tally[0]];
      link.send({ t: 'start', seed, seats, deal, tally, look: look.id });
      return startTable(seed, seats, 0, deal, tally);
    }
  }
  if (mine) $('card-text').textContent = theirs ? (confirmNow() ? `${nameOf(opp)} is in.` : `${nameOf(opp)} is reading your ${mine.k}…`) : `Asked ${nameOf(opp)} for a rematch${mine.k === 'fun' ? '' : ` ${forWhat(mine)}`}…`;
  renderRoomButtons();
}
function onAgain(m: Msg): void {
  if (m.stake === null) {
    again.theirs = null;
    again.okMine = again.okTheirs = false;
    return tryAgain();
  }
  const theirs = readStake(m.stake);
  if (again.mine && again.mine.k !== theirs.k && again.mine.k !== 'fun' && theirs.k !== 'fun') {
    // Both asked at once for different things: the one who breaks next keeps theirs, the other gets to answer it.
    if (table?.mySeat === 1) return;
    again = noAgain();
    $('card-text').textContent = '';
  }
  again.theirs = theirs;
  again.okMine = m.saw === true;
  tryAgain();
}

// ---------- After a game: the score, the coins, and what somebody owes ----------
const soloTally: Record<'computer' | 'friend', Tally> = { computer: scoreWith('pool.html', COMPUTER).slice(0, 2) as Tally, friend: [0, 0] };
/** This game is already in the score. */
let counted = false;
let outcome = '';
const tallyNow = (): Tally => (mode === 'room' ? (table?.tally ?? [0, 0]) : soloTally[mode]);
const debt = (o: Owed): string => {
  if (o.k === 'wish' && !o.t) {
    const n = wishes(o.who, o.mine);
    return o.mine ? `You owe ${o.name} ${n === 1 ? 'a wish' : `${n} wishes`}.` : `${o.name} owes you ${n === 1 ? 'a wish' : `${n} wishes`}.`;
  }
  const what = o.t ? `: "${o.t}"` : '';
  return o.mine ? `You owe ${o.name} a ${o.k}${what || `. ${o.name} says what it is.`}` : `${o.name} owes you a ${o.k}${what || '. Say what it is.'}`;
};
function settle(): void {
  if (!game || game.phase !== 'over' || game.winner === null || counted) return;
  counted = true;
  const won = game.winner;
  const t = tallyNow();
  t[won] = Math.min(9999, t[won] + 1);
  if (mode === 'computer') tallyUp('pool.html', COMPUTER, 'Computer', won === 0 ? 1 : -1);
  if (mode !== 'room' || !table || table.mySeat === -1) return;
  const me = table.mySeat;
  const opp = table.seats[1 - me];
  const mine = won === me;
  tallyUp('pool.html', opp, link?.nameOf(opp) ?? '', mine ? 1 : -1);
  saveRecord(opp, t[me], t[1 - me]); // this is the count both agreed on, so it has the last word
  const d = table.deal;
  if (d.k === 'coins') {
    const now = addCoins(mine ? d.n : -d.n);
    outcome = `You ${mine ? 'won' : 'lost'} ${coinWord(d.n)}. You have ${now.toLocaleString('en-IN')}.`;
  } else if (d.k !== 'fun') {
    const o: Owed = { id: `${table.seed}:${table.seats[0]}`, k: d.k, t: d.t[won], who: opp, name: link?.nameOf(opp) ?? 'Someone', mine: !mine, at: Date.now() };
    owe(o);
    outcome = debt(o);
  }
}
function renderScore(): void {
  const t = tallyNow();
  const show = !!game && (mode === 'room' ? !!table : t[0] + t[1] > 0);
  for (const i of [0, 1] as const) {
    const el = $(`seat-${i}`).querySelector<HTMLElement>('.seat-wins')!;
    el.hidden = !show;
    el.textContent = String(t[i]);
    el.title = 'Games won';
    el.setAttribute('aria-label', `${t[i]} won`);
  }
  const line = $('score-line');
  line.hidden = !show || game?.phase !== 'over' || t[0] + t[1] === 0;
  if (game) line.textContent = `${game.players[0].name} ${t[0]}, ${game.players[1].name} ${t[1]}`;
  const deal = $('deal');
  const d = mode === 'room' ? table?.deal : undefined;
  deal.hidden = !d || d.k === 'fun';
  if (d) deal.textContent = forWhat(d).replace(/^f/, 'F');
}
function renderOwed(): void {
  // Wishes are only counted: one line for each person, with the oldest wish behind its button.
  const lines = new Set<string>();
  const open = owed().filter((o) => {
    if (o.done) return false;
    const line = o.k === 'wish' && !o.t ? `${o.who} ${o.mine}` : o.id;
    return !lines.has(line) && !!lines.add(line);
  });
  $('owed').hidden = !open.length || !!hosting || !!joining || !!again.mine;
  const typing = document.activeElement instanceof HTMLInputElement && $('owed-list').contains(document.activeElement);
  if ($('owed').hidden || typing) return;
  $('owed-list').replaceChildren(
    ...open.reverse().map((o) => {
      const li = document.createElement('li');
      const text = document.createElement('span');
      text.textContent = debt(o);
      li.append(text);
      const button = (label: string, act: () => void) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.addEventListener('click', act);
        li.append(b);
      };
      if (o.k === 'dare' && !o.t && !o.mine) {
        const box = document.createElement('input');
        box.type = 'text';
        box.maxLength = WORDS_MAX;
        box.placeholder = `Your ${o.k} for ${o.name}`;
        box.setAttribute('aria-label', box.placeholder);
        li.append(box);
        const say = () => {
          const t = words(box.value);
          box.blur();
          if (t && changeOwed(o.id, o.who, { t })) tellOwed(o.who);
          renderOwed();
        };
        box.addEventListener('keydown', (e) => {
          e.stopPropagation(); // the game's own keys
          if (e.key === 'Enter') say();
        });
        button('Say it', say);
      } else
        button(o.k === 'wish' && !o.t ? (o.mine ? 'I did one' : 'Used one') : o.mine ? 'I did it' : 'Done', () => {
          if (changeOwed(o.id, o.who, { done: true })) tellOwed(o.who);
          renderOwed();
        });
      return li;
    }),
  );
}
/** Both devices keep the list. Whoever is here gets what changed, also when it changed while they were away. */
function tellOwed(who: string): void {
  const list = owed().filter((o) => o.who === who).slice(-40);
  if (link && list.length && link.mates.some((m) => m.id === who)) link.send({ t: 'owed', list: list.map((o) => ({ id: o.id, t: o.mine ? '' : o.t, done: !!o.done })) }, who);
}
function onOwed(list: unknown, from: string): void {
  if (!Array.isArray(list)) return;
  for (const raw of list.slice(0, 40) as { id?: unknown; t?: unknown; done?: unknown }[]) {
    if (typeof raw?.id !== 'string') continue;
    const o = owed().find((x) => x.id === raw.id && x.who === from);
    const t = o?.k === 'dare' ? words(raw.t) : ''; // wishes have no words
    // Only the winner says what it is, so words are taken for what I owe, never for what is owed to me.
    if (o?.mine && !o.t && t && changeOwed(o.id, from, { t })) showTip(`${nameOf(from)} says your ${o.k}: "${t}"`, 9000);
    if (o && raw.done === true && changeOwed(o.id, from, { done: true })) showTip(`${nameOf(from)} marked a ${o.k} as ${o.k === 'wish' && !o.mine ? 'granted' : 'done'}.`, 6000);
  }
  renderOwed();
}

/** Someone at the table left the room or got up: the game ends there. */
function seatLeft(id: string): void {
  if (!table || !game) return;
  const watching = table.mySeat === -1;
  const ended = game.phase === 'over';
  const name = game.players[table.seats.indexOf(id)]?.name ?? nameOf(id); // the room may have forgotten them already
  table = null;
  again = noAgain();
  awaitingRest = false;
  pendingRest = null;
  aim = null;
  game.phase = 'over';
  wasPhase = 'over';
  $('card-title').textContent = `${name} left`;
  $('card-text').textContent = watching ? 'That game is over.' : ended ? 'No rematch this time.' : 'The game ended there. Nobody won, and nothing is owed.';
  $('turn-line').hidden = true;
  $('card').hidden = false;
  renderShotTools();
  renderRoomButtons();
}

/** When the balls stop: the shooter sends where they are; the others copy it. */
function shotEnded(): void {
  newTurn();
  if (mode !== 'room' || !table || !game || !link) return settle();
  if (shooterSeat === table.mySeat) {
    link.send({ t: 'rest', n: shotNo, s: snap(game) });
    settle();
  } else if (pendingRest) {
    applySnap(game, pendingRest);
    pendingRest = null;
    awaitingRest = false;
    settle();
  }
}

/** While I aim, the others see my cue move (a few times a second). */
function shareAim(now: number): void {
  if (mode !== 'room' || !link || !game || !myTurn() || now - aimSent < 90) return;
  const sig = aim ? `${aim.angle.toFixed(3)},${aim.power.toFixed(2)},${game.cue.x.toFixed(1)},${game.cue.y.toFixed(1)}` : `-,${game.cue.x.toFixed(1)},${game.cue.y.toFixed(1)}`;
  if (sig === aimSig) return;
  aimSig = sig;
  aimSent = now;
  link.send({ t: 'aim', a: aim?.angle ?? 0, p: aim ? aim.power : -1, cx: game.cue.x, cy: game.cue.y });
}

function onRoom(raw: unknown, from: string): void {
  const m = raw as Msg;
  if (!m || typeof m !== 'object' || !link) return;
  const playing = !!table && table.mySeat !== -1 && game?.phase !== 'over';
  if (m.t === 'invite') {
    if (!num(m.seed) || playing) return;
    const stake = readStake(m.stake);
    if (hosting && !confirming) {
      // Both invited at once: one of us keeps the table, always the same one on both sides.
      if (link.self.id < from) return link.send({ t: 'invite', seed: hosting.seed, stake: hosting.stake }, from);
      const wanted = hosting.stake;
      leaveTable();
      if (same(wanted, stake) && !theirWords(stake)) return joinGame(from, stake);
      $('card-text').textContent = HOW;
    }
    invitedBy = { from, seed: m.seed, stake };
    renderRoomButtons();
  } else if (m.t === 'join') {
    if (hosting && !table) {
      if (confirming) return; // someone else was first, and is waiting for my yes
      const stake = readStake(m.stake);
      const tally = readTally(m.tally);
      const deal = agree(hosting.stake, stake);
      if (deal.k === 'fun' || deal.k === 'coins' || !deal.t[1]) return begin(from, deal, tally);
      confirming = { from, stake, tally };
      link.send({ t: 'hold' }, from);
      sayCard(`${nameOf(from)} is in.`);
    } else if (table && table.mySeat === 0 && game) {
      // Too late for a seat: they watch instead.
      link.send({ t: 'sync', seed: table.seed, seats: table.seats, deal: table.deal, tally: table.tally, n: shotNo, s: snap(game), look: look.id }, from);
    }
  } else if (m.t === 'hold') {
    if (joining?.from !== from) return;
    window.clearTimeout(joining.timer);
    $('card-text').textContent = `${nameOf(from)} is reading your ${joining.mine.k}…`;
  } else if (m.t === 'again') {
    // Also while this table still rolls: in a tab at the back it finishes later, and the question must not get lost
    if (table && table.mySeat !== -1 && from === table.seats[1 - table.mySeat]) onAgain(m);
  } else if (m.t === 'deal') {
    if (from !== lastOpponent()) return;
    again.okMine = true;
    tryAgain();
  } else if (m.t === 'owed') {
    onOwed(m.list, from);
  } else if (m.t === 'start') {
    if (!num(m.seed) || !isSeats(m.seats) || m.seats[0] !== from) return;
    const deal = readDeal(m.deal);
    const tally = readTally(m.tally);
    if (m.seats[1] === link.self.id) {
      if (playing) return;
      theirLook(m.look);
      const [mine, theirs] = joining?.from === from ? [joining.mine, joining.theirs] : from === lastOpponent() && again.mine && again.theirs ? [again.mine, again.theirs] : [FUN, FUN];
      return startTable(m.seed, m.seats, 1, honest(deal, 1, mine, theirs), tally);
    }
    // Whoever watched the last game of these two watches the next one as well.
    const seenThem = table?.mySeat === -1 && table.seats.every((id) => (m.seats as string[]).includes(id));
    if (joining?.from === from || seenThem) {
      theirLook(m.look);
      return startTable(m.seed, m.seats, -1, deal, tally);
    }
    if (invitedBy?.from === from) invitedBy = null;
    if (!table) watchOffer = m.seats;
    renderRoomButtons();
    watchIfIdle();
  } else if (m.t === 'look') {
    if (table?.seats.includes(from)) theirLook(m.id);
  } else if (m.t === 'aim') {
    if (!table || !game || game.phase !== 'aim' || from !== table.seats[game.turn] || table.mySeat === game.turn) return;
    if (!num(m.a) || !num(m.p) || !num(m.cx) || !num(m.cy)) return;
    aim = m.p < 0 ? null : { angle: m.a, power: Math.min(1, m.p) };
    if (game.ballInHand) {
      game.cue.x = Math.max(R, Math.min(W - R, m.cx));
      game.cue.y = Math.max(R, Math.min(H - R, m.cy));
    }
  } else if (m.t === 'shot') {
    if (!table || !game || game.phase !== 'aim' || from !== table.seats[game.turn] || table.mySeat === game.turn) return;
    if (!num(m.n) || !num(m.cx) || !num(m.cy) || !num(m.vx) || !num(m.vy)) return;
    const c = game.cue;
    c.x = m.cx;
    c.y = m.cy;
    c.potted = false;
    shooterSeat = game.turn;
    shotNo = m.n;
    const speed = Math.hypot(m.vx, m.vy);
    if (speed > MAX_SPEED * BREAK_BOOST * 1.01) return;
    game.strike(m.vx, m.vy, { x: num(m.sx) ? m.sx : 0, y: num(m.sy) ? m.sy : 0 });
    stroke = { x: c.x, y: c.y, angle: Math.atan2(m.vy, m.vx), power: speed / MAX_SPEED, at: performance.now() };
    aim = null;
    awaitingRest = true;
    click(speed / MAX_SPEED);
    renderHud();
  } else if (m.t === 'rest') {
    if (!table || !game || from !== table.seats[shooterSeat] || table.mySeat === shooterSeat || !validSnap(m.s)) return;
    if (game.phase === 'rolling') pendingRest = m.s;
    else {
      applySnap(game, m.s);
      awaitingRest = false;
      settle();
      // Our own table may have ended differently from theirs, and theirs is the one that counts.
      if (game.phase === 'over') showEnd();
      else $('card').hidden = true;
    }
  } else if (m.t === 'time') {
    // Their clock ran out. They keep the time for their own shot.
    if (!table || !game || game.phase !== 'aim' || from !== table.seats[game.turn] || table.mySeat === game.turn || !validSnap(m.s)) return;
    game.timeout();
    applySnap(game, m.s);
    newTurn();
    renderHud();
  } else if (m.t === 'leave') {
    if (invitedBy?.from === from) invitedBy = null;
    if (confirming?.from === from) {
      confirming = null;
      $('card-text').textContent = `${nameOf(from)} changed their mind. Waiting for someone to join…`;
    }
    if (joining?.from === from) {
      stopWaiting();
      $('card-text').textContent = `${nameOf(from)} stopped inviting.`;
    }
    if (watchOffer?.includes(from)) watchOffer = null;
    if (table?.seats.includes(from)) seatLeft(from);
    renderRoomButtons();
  } else if (m.t === 'hi') {
    if (table && table.mySeat === 0 && game && game.phase !== 'over') link.send({ t: 'playing', seats: table.seats }, from);
    if (hosting) link.send({ t: 'invite', seed: hosting.seed, stake: hosting.stake }, from);
    tellOwed(from);
  } else if (m.t === 'playing') {
    if (isSeats(m.seats) && m.seats[0] === from && !table) {
      watchOffer = m.seats;
      renderRoomButtons();
      watchIfIdle();
    }
  } else if (m.t === 'watch') {
    if (table && table.mySeat === 0 && game) link.send({ t: 'sync', seed: table.seed, seats: table.seats, deal: table.deal, tally: table.tally, n: shotNo, s: snap(game), look: look.id }, from);
  } else if (m.t === 'sync') {
    if (!(wantWatch || joining?.from === from) || !num(m.seed) || !num(m.n) || !isSeats(m.seats) || m.seats[0] !== from || !validSnap(m.s)) return;
    wantWatch = false;
    theirLook(m.look);
    const mine = m.seats[0] === link.self.id ? 0 : m.seats[1] === link.self.id ? 1 : -1;
    startTable(m.seed, m.seats, mine, readDeal(m.deal), readTally(m.tally));
    applySnap(game!, m.s);
    counted = game!.phase === 'over'; // that one is in their score already
    renderScore();
    shotNo = m.n;
    wasPhase = game!.phase;
    if (game!.phase === 'over') showEnd();
  }
}

function onMates(): void {
  if (!link) return;
  const here = new Set(link.mates.map((x) => x.id));
  if (table) for (const id of table.seats) if (id !== link.self.id && !here.has(id)) seatLeft(id);
  if (invitedBy && !here.has(invitedBy.from)) invitedBy = null;
  if (confirming && !here.has(confirming.from)) {
    confirming = null;
    $('card-text').textContent = 'They left the room. Waiting for someone to join…';
  }
  if (joining && !here.has(joining.from)) {
    stopWaiting();
    $('card-text').textContent = 'They left the room.';
  }
  if (watchOffer && !watchOffer.every((id) => here.has(id))) watchOffer = null;
  renderRoomButtons();
}

/** The game is on the room's big screen, so anyone not playing something else sees the match by itself. */
function watchIfIdle(): void {
  if (!link || !watchOffer || game || hosting || joining) return;
  wantWatch = true;
  link.send({ t: 'watch' }, watchOffer[0]);
}
$('vs-room').addEventListener('click', hostGame);
$('join-room').addEventListener('click', () => invitedBy && joinGame(invitedBy.from, invitedBy.stake));
$('for-fun').addEventListener('click', () => {
  if (confirming) return begin(confirming.from, FUN, confirming.tally);
  if (lastOpponent() && (again.theirs || again.mine)) return askAgain(true);
  if (invitedBy) joinGame(invitedBy.from, invitedBy.stake, true);
});
$('deal-yes').addEventListener('click', () => {
  if (hosting && confirming) return begin(confirming.from, agree(hosting.stake, confirming.stake), confirming.tally);
  const opp = lastOpponent();
  if (!link || !opp) return;
  again.okTheirs = true;
  link.send({ t: 'deal' }, opp);
  tryAgain();
});
wordsIn.addEventListener('keydown', (e) => {
  e.stopPropagation(); // the game's own keys (R starts over)
  if (e.key !== 'Enter') return;
  const go = [$('join-room'), $('vs-room')].find((b) => !b.hidden);
  go?.click();
});
$('watch-room').addEventListener('click', () => {
  if (!watchOffer || !link) return;
  wantWatch = true;
  link.send({ t: 'watch' }, watchOffer[0]);
});
$('cancel-room').addEventListener('click', () => {
  const opp = lastOpponent();
  if (again.mine && opp && link) {
    // Only the rematch is off; both stay at the end of the last game.
    link.send({ t: 'again', stake: null }, opp);
    again.mine = null;
    again.okMine = again.okTheirs = false;
    return showEnd();
  }
  leaveTable();
  $('card-text').textContent = HOW;
  renderRoomButtons();
});
addEventListener('pagehide', () => leaveTable());

void connect('pool.html').then((l) => {
  link = l;
  if (!l) return;
  l.onMessage(onRoom);
  l.onMates(onMates);
  l.send({ t: 'hi' });
  const d = l.invite?.d as Msg | undefined;
  for (const m of l.mates) tellOwed(m.id);
  if (l.invite && d?.t === 'invite') {
    // Join was pressed on the invite already; what it is played for still needs a yes here.
    const stake = readStake(d.stake);
    if (stake.k === 'fun') joinGame(l.invite.from, stake);
    else invitedBy = { from: l.invite.from, seed: num(d.seed) ? d.seed : 0, stake };
  }
  renderRoomButtons();
});

// A rack to look at behind the start card.
const demoBalls = new Game([
  { name: '', group: null, computer: false },
  { name: '', group: null, computer: false },
]).balls;

addEventListener('resize', layout);
// ---------- Playing with your hand on the camera ----------
// Point at the table to aim, pinch thumb and first finger to take the cue, pull back for power, open to shoot.
const PINCH_ON = 0.33;
const PINCH_OFF = 0.5;
/** The middle of the camera picture reaches the whole screen, so you need not stretch to the edges. */
const REACH = 0.15;
const handDot = $('hand-dot');
const camPreview = $<HTMLVideoElement>('cam-preview');
const handEuro = new OneEuro();
const handGlide = new Glide();
let handAt: { x: number; y: number } | null = null;
let handPinched = false;
let handLast = 0;
let camStream: MediaStream | null = null;
let camWatch: HandWatch | null = null;

function handToScreen(p: { x: number; y: number }): { x: number; y: number } {
  const fit = (v: number) => Math.max(0, Math.min(1, (v - REACH) / (1 - REACH * 2)));
  // The camera is shown like a mirror, so left on the picture is right on the screen.
  return { x: fit(1 - p.x) * innerWidth, y: fit(p.y) * innerHeight };
}

function onHands(hands: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>, now = performance.now()): void {
  const h = hands[0];
  if (!h || h.length < 21) {
    if (handPinched) {
      drag = null; // hand gone mid-pull: no shot
      if (aim) aim.power = 0;
    }
    handPinched = false;
    handAt = null;
    handEuro.reset();
    return;
  }
  const size = Math.hypot(h[0].x - h[9].x, h[0].y - h[9].y) || 0.1;
  const gap = Math.hypot(h[4].x - h[8].x, h[4].y - h[8].y) / size;
  const raw = handToScreen({ x: (h[4].x + h[8].x) / 2, y: (h[4].y + h[8].y) / 2 });
  // Steadied in screen pixels (handfilter.ts tunes for 0 to 1, so filter in those units).
  const f = handEuro.filter({ x: raw.x / innerWidth, y: raw.y / innerHeight }, now);
  handAt = { x: f.x * innerWidth, y: f.y * innerHeight };
  if (!handPinched && gap < PINCH_ON) {
    handPinched = true;
    handTake(now);
  } else if (handPinched && gap > PINCH_OFF) {
    handPinched = false;
    dragTo(raw.x, raw.y); // the shot goes by where the hand really was
    releaseAt();
  } else if (handPinched) dragTo(handAt.x, handAt.y);
  else if (!aimLocked && !drag && myTurn() && !nearCue(handAt.x, handAt.y, R * 3)) {
    // Pointing shows where a shot would go.
    aim = { angle: angleTo(handAt.x, handAt.y), power: 0 };
    handAims = handAims.filter((a) => now - a.at < 500);
    handAims.push({ at: now, angle: aim.angle });
  }
}
/** Closing the fingers drags the hand a little, so the cue keeps the aim from just before they began to close. */
function handTake(now: number): void {
  if (!handAt || !myTurn() || drag) return;
  if (game!.ballInHand && nearCue(handAt.x, handAt.y, R * 2.6)) {
    drag = { kind: 'place' };
    return;
  }
  const steady = handAims.filter((a) => now - a.at >= 180).pop() ?? handAims[0];
  aim = { angle: aimLocked ? (aim ?? firstAim()).angle : (steady?.angle ?? angleTo(handAt.x, handAt.y)), power: 0 };
  drag = pullFrom({ ...handAt });
}

/** Moves the hand marker smoothly every drawn frame. */
function drawHand(now: number): void {
  const p = handGlide.step(handAt, handLast ? now - handLast : 16);
  handLast = now;
  handDot.hidden = !p;
  if (!p) return;
  handDot.style.transform = `translate(${p.x}px, ${p.y}px)`;
  handDot.classList.toggle('pinched', handPinched);
}

async function cameraOn(): Promise<void> {
  if (camStream) return;
  const btn = $('camera');
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 30 } }, audio: false });
  } catch (err) {
    camStream = null;
    showTip(err instanceof DOMException && err.name === 'NotAllowedError' ? 'Camera blocked. Allow it in the address bar, or play with the mouse.' : 'No camera found. Play with the mouse.');
    return;
  }
  camPreview.srcObject = camStream;
  camPreview.hidden = false;
  void camPreview.play().catch(() => undefined);
  btn.setAttribute('aria-pressed', 'true');
  showTip('Loading the hand model...');
  try {
    const { HandWatch } = await import('./fx');
    const watch = await HandWatch.create(camStream.getVideoTracks()[0], null, () => undefined);
    if (!camStream) {
      watch.stop();
      return;
    }
    camWatch = watch;
    watch.onHands = (hands) => onHands(hands);
    showTip('Point where the white should go. Pinch, pull back, open your fingers to shoot.', 6000);
  } catch (err) {
    console.error('hand model failed', err);
    showTip('The hand model did not load. You can still play with the mouse.');
  }
}

function cameraOff(): void {
  camWatch?.stop();
  camWatch = null;
  camStream?.getTracks().forEach((t) => t.stop());
  camStream = null;
  camPreview.srcObject = null;
  camPreview.hidden = true;
  onHands([]);
  $('camera').setAttribute('aria-pressed', 'false');
}
$('camera').addEventListener('click', () => (camStream ? cameraOff() : void cameraOn()));

let tipTimer = 0;
function showTip(text: string, ms = 4000): void {
  const el = $('cam-tip');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(tipTimer);
  tipTimer = window.setTimeout(() => (el.hidden = true), ms);
}

layout();
requestAnimationFrame(frame);
renderSound();

// For tests: a look at the game, and a way to play a shot without dragging.
(window as unknown as { opiPool: unknown }).opiPool = {
  state: () =>
    game && {
      phase: game.phase,
      turn: game.turn,
      winner: game.winner,
      message: game.message,
      ballInHand: game.ballInHand,
      groups: game.players.map((p) => p.group),
      onTable: game.balls.filter((b) => !b.potted).length,
      cue: { x: game.cue.x, y: game.cue.y },
      table: look.id,
      rot: view.rot,
      mode,
      seat: table?.mySeat ?? null,
      waiting: !!hosting || !!joining,
      balls: game.balls.map((b) => [b.x, b.y, b.potted ? 1 : 0]),
    },
  room: () => ({ linked: !!link, mates: link?.mates.length ?? 0, offer: !$('join-room').hidden, watch: !$('watch-room').hidden }),
  shoot: (angle: number, power: number) => (myTurn() ? (takeShot(angle, power), true) : false),
  aim: () => aim && { ...aim, spin: { ...spin }, locked: aimLocked, drag: drag?.kind ?? null },
  ticks: () => ticks,
  score: () => ({ tally: [...tallyNow()], deal: table?.deal ?? null, coins: coins(), owed: owed(), again: { ...again } }),
  /** Ends the game with this seat as the winner, as if the last shot had just stopped. */
  finish: (seat: 0 | 1) => {
    if (!game || location.hostname !== 'localhost') return;
    shooterSeat = game.turn;
    game.phase = 'over';
    game.winner = seat;
    game.message = `${game.players[seat].name} won.`;
    shotEnded();
    wasPhase = 'over';
    renderHud();
    showEnd();
  },
  /** Balls on their way down: where, how deep, and how fast. */
  drops: () => drops.map(({ id, x, y, z, vz, p }) => ({ id, x, y, z, vz, r: p.r, out: Math.hypot(x - p.x, y - p.y) })),
  /** Puts balls somewhere: id, x, y, and speed. */
  lay: (list: [number, number, number, number, number][]) => {
    if (!game || location.hostname !== 'localhost') return;
    for (const [id, x, y, vx, vy] of list) {
      const b = game.balls.find((q) => q.id === id);
      if (b) Object.assign(b, { x, y, vx, vy, potted: false });
    }
    game.phase = 'rolling';
  },
  lines: () => pv && { ball: pv.ball?.id ?? null, object: pv.object.length, white: pv.white },
  /** Lets the clock run down to this many milliseconds. */
  clock: (left: number) => (turnAt = performance.now() - SHOT_MS + left),
  hands: (h: Array<Array<{ x: number; y: number }>>, t?: number) => onHands(h, t),
  toScreen: (x: number, y: number) => (view.rot ? { x: view.ox + (H - y) * view.s, y: view.oy + x * view.s } : { x: view.ox + x * view.s, y: view.oy + y * view.s }),
  groupOf,
};
