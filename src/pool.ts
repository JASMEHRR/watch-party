// Eight Ball: draws the table, turns pointer drags into shots, runs the computer player and plays soft table sounds.
// In a room it also plays someone else there: each side runs the same table from the same rack, the shooter sends
// the exact strike, and when the balls stop the shooter's table is the one everyone keeps.
import { Game, W, H, R, HEAD_X, POCKETS, BREAK_BOOST, preview, planning, groupOf, rng, still, MAX_SPEED, type Ball, type Player, type Phase, type Group, type Plan, type Preview, type Spin } from './pool-engine';
import { RAIL, BallArt, colorOf, drawAimLines, drawCue, drawShadow, drawTable } from './pool-draw';
import { connect, type GameLink } from './gamelink';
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
  const top = 66;
  const bottom = 46;
  const left = w < 520 ? 50 : 74; // the power bar and the spin ball stand here
  view.rot = h > w * 1.15;
  const tw = (view.rot ? H : W) + RAIL * 2;
  const th = (view.rot ? W : H) + RAIL * 2;
  view.s = Math.max(0.1, Math.min((w - left - 10) / tw, (h - top - bottom) / th));
  const drawnW = (view.rot ? H : W) * view.s;
  const drawnH = (view.rot ? W : H) * view.s;
  view.ox = left + (w - left - 10 - drawnW) / 2;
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
function renderSound(): void {
  $('sound').setAttribute('aria-pressed', String(soundOn));
}
$('sound').addEventListener('click', () => {
  soundOn = !soundOn;
  localStorage.setItem('pool-sound', soundOn ? 'on' : 'off');
  renderSound();
});
renderSound();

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
  $('card-text').textContent = game.message;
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
  const line = $('turn-line');
  line.textContent = g.message;
  line.hidden = !g.message || g.phase === 'over';
  renderShotTools();
}

// ---------- The clock: playing another person, each shot has 30 seconds ----------
const SHOT_MS = 30000;
let turnAt = 0;
let lastTick = 0;
const timed = () => !!game && mode !== 'computer' && game.phase === 'aim' && game.winner === null;
/** A new shot is up: the clock starts again, and the cue points at the nearest ball that may be hit. */
function newTurn(): void {
  turnAt = performance.now();
  lastTick = 0;
  aim = null;
  drag = null;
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
  const secs = Math.ceil((left * SHOT_MS) / 1000);
  if (secs <= 5 && secs > 0 && secs !== lastTick && myTurn()) {
    lastTick = secs;
    click(0.18);
  }
  if (left > 0 || !myTurn()) return;
  game!.timeout();
  if (mode === 'room' && link) link.send({ t: 'time', s: snap(game!) });
  newTurn();
  renderHud();
}, 250);

// ---------- Aiming ----------
// Mouse: point where the white should go, press and pull back, let go. A plain click holds the aim still, so the
// power bar and the spin can be used. Finger: drag anywhere to turn the cue, then pull the power bar down.
interface Aim {
  angle: number;
  power: number;
}
let aim: Aim | null = null;
let aimLocked = false;
let spin: Spin = { x: 0, y: 0 };
const PULL = 230; // screen pixels of pull for full power
let drag: { kind: 'pull'; x: number; y: number } | { kind: 'turn'; at: number; moved: number; x: number; y: number } | { kind: 'place' } | { kind: 'bar'; y: number } | null = null;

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

/** Press, move and let go, in screen pixels: the mouse and the camera hand come through these. */
function pressAt(px: number, py: number): void {
  if (!myTurn()) return;
  if (game!.ballInHand && nearCue(px, py, R * 2.6)) {
    drag = { kind: 'place' };
    return;
  }
  aim = { angle: angleTo(px, py), power: 0 };
  drag = { kind: 'pull', x: px, y: py };
}
function moveTo(px: number, py: number, hover: boolean): void {
  if (!game) return;
  if (!drag) {
    // Pointing shows where a shot would go.
    if (hover && !aimLocked && myTurn() && !nearCue(px, py, R)) aim = { angle: angleTo(px, py), power: 0 };
    return;
  }
  if (drag.kind === 'place') {
    const w = toWorld(px, py);
    const maxX = game.ballInHand === 'kitchen' ? HEAD_X : W - R;
    game.placeCue(Math.max(R, Math.min(maxX, w.x)), Math.max(R, Math.min(H - R, w.y)));
  } else if (drag.kind === 'pull' && aim) {
    // Power is how far you pull back along the cue.
    const dx = Math.cos(aim.angle);
    const dy = Math.sin(aim.angle);
    const [sx, sy] = view.rot ? [-dy, dx] : [dx, dy];
    const pulled = -((px - drag.x) * sx + (py - drag.y) * sy);
    aim.power = Math.max(0, Math.min(1, (pulled - 6) / PULL));
  } else if (drag.kind === 'turn' && aim) {
    const at = angleTo(px, py);
    drag.moved = Math.max(drag.moved, Math.hypot(px - drag.x, py - drag.y));
    aim.angle += Math.atan2(Math.sin(at - drag.at), Math.cos(at - drag.at));
    drag.at = at;
  }
}
function releaseAt(): void {
  const d = drag;
  drag = null;
  if (!d || !aim || !game) return;
  if (d.kind === 'pull' || d.kind === 'bar') {
    if (aim.power > 0.03) return takeShot(aim.angle, aim.power);
    aim.power = 0;
    if (d.kind === 'pull') aimLocked = true;
  } else if (d.kind === 'turn' && d.moved < 8) aim.angle = angleTo(d.x, d.y); // a tap points the cue there
}
canvas.addEventListener('pointerdown', (e) => {
  $('spin-pop').hidden = true;
  if (!myTurn()) return;
  canvas.setPointerCapture(e.pointerId);
  if (e.pointerType === 'mouse' || (game!.ballInHand && nearCue(e.clientX, e.clientY, R * 3.4))) return pressAt(e.clientX, e.clientY);
  aim ??= firstAim();
  drag = { kind: 'turn', at: angleTo(e.clientX, e.clientY), moved: 0, x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointermove', (e) => moveTo(e.clientX, e.clientY, e.pointerType === 'mouse'));
canvas.addEventListener('pointerup', releaseAt);
canvas.addEventListener(
  'wheel',
  (e) => {
    if (!myTurn() || drag) return;
    e.preventDefault();
    aim ??= firstAim();
    aim.angle += Math.sign(e.deltaY) * 0.0025; // a hair at a time
    aimLocked = true;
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
let drops: Array<{ id: number; x: number; y: number; px: number; py: number; at: number }> = [];
const seen = new Map<number, { x: number; y: number }>();

/** Turns each ball by how far it really moved, and notices the ones that just went down. */
function followBalls(balls: Ball[], dt: number, now: number): void {
  for (const b of balls) {
    const was = seen.get(b.id);
    if (b.potted) {
      if (was) {
        const p = POCKETS.reduce((a, c) => (Math.hypot(c.x - was.x, c.y - was.y) < Math.hypot(a.x - was.x, a.y - was.y) ? c : a));
        if (Math.hypot(p.x - was.x, p.y - was.y) < 110) drops.push({ id: b.id, x: was.x, y: was.y, px: p.x, py: p.y, at: now });
        seen.delete(b.id);
      }
      continue;
    }
    if (b.rx || b.ry || b.side) artOf(b.id).roll(b.rx * dt, b.ry * dt, b.side * dt);
    seen.set(b.id, { x: b.x, y: b.y });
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
  drawAimLines(ctx, cue, pv, !pv.ball || game.legalTargets().includes(pv.ball.id));
  drawCue(ctx, cue.x, cue.y, aim.angle, aim.power * 110);
}

let lastHits = 0;
let lastPotted = 0;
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
      if (ev.potted.length > lastPotted) click(0.5, true);
      if (ev.rails > lastRails) click(0.08 + speed * 0.4, true);
      lastHits = ev.hits;
      lastPotted = ev.potted.length;
      lastRails = ev.rails;
    } else {
      lastHits = lastPotted = lastRails = 0;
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
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
  bg.addColorStop(0, '#12273a');
  bg.addColorStop(1, '#070d17');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  setWorldTransform();
  drawTable(ctx, view.s * view.dpr);
  const balls = game?.balls ?? demoBalls;
  followBalls(balls, dt, now);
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
  drops = drops.filter((d) => now - d.at < 260);
  for (const d of drops) {
    const t = (now - d.at) / 260;
    ctx.globalAlpha = 1 - t * t;
    drawBallAt(d.id, d.x + (d.px - d.x) * Math.min(1, t * 1.6), d.y + (d.py - d.y) * Math.min(1, t * 1.6), 1 - 0.35 * t);
    ctx.globalAlpha = 1;
  }
  for (const b of balls) if (!b.potted) drawShadow(ctx, b.x, b.y);
  for (const b of balls) if (!b.potted) drawBallAt(b.id, b.x, b.y);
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
let table: { seats: [string, string]; mySeat: 0 | 1 | -1; seed: number } | null = null;
let hosting: { seed: number } | null = null;
let joining: { from: string; timer: number } | null = null;
let invitedBy: { from: string; seed: number } | null = null;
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

function startTable(seed: number, seats: [string, string], mySeat: 0 | 1 | -1): void {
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
  table = { seats, mySeat, seed };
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
  if (joining) window.clearTimeout(joining.timer);
  joining = null;
  invitedBy = null;
  renderRoomButtons();
}

/** Gets up from the room table (or stops inviting), telling the others. */
function leaveTable(): void {
  if (link && ((table && table.mySeat !== -1) || hosting)) link.send({ t: 'leave' });
  table = null;
  wantWatch = false;
  awaitingRest = false;
  pendingRest = null;
  stopWaiting();
  if (mode === 'room') mode = 'computer';
}

function renderRoomButtons(): void {
  $('levels').hidden = !!hosting || !!joining;
  const here = !!link && link.mates.length > 0;
  const busy = !!hosting || !!joining;
  const over = mode === 'room' && !!table && table.mySeat !== -1 && game?.phase === 'over';
  const vsRoom = $('vs-room');
  vsRoom.hidden = !here || busy;
  vsRoom.textContent = over ? 'Rematch' : 'Play someone here';
  const join = $('join-room');
  join.hidden = !invitedBy || busy;
  if (invitedBy) join.textContent = `Join ${nameOf(invitedBy.from)}`;
  const watch = $('watch-room');
  watch.hidden = !watchOffer || busy || !!table;
  if (watchOffer) watch.textContent = `Watch ${nameOf(watchOffer[0])} and ${nameOf(watchOffer[1])}`;
  $('cancel-room').hidden = !busy;
  $('vs-computer').hidden = busy;
  $('vs-friend').hidden = busy;
  $('vs-computer').classList.toggle('go', !here && !invitedBy);
}

function hostGame(): void {
  if (!link) return;
  const opp = table && table.mySeat !== -1 && game?.phase === 'over' ? table.seats[1 - table.mySeat] : null;
  const to = opp && link.mates.some((m) => m.id === opp) ? opp : undefined;
  table = null;
  stopWaiting();
  hosting = { seed: (Math.random() * 2 ** 31) | 0 };
  link.send({ t: 'invite', seed: hosting.seed }, to);
  $('card-title').textContent = 'Eight Ball';
  $('card-text').textContent = to ? `Asked ${nameOf(to)} for a rematch…` : 'Waiting for someone to join…';
  $('card').hidden = false;
  renderShotTools();
  renderRoomButtons();
}

function joinGame(from: string): void {
  if (!link) return;
  stopWaiting();
  link.send({ t: 'join' }, from);
  joining = {
    from,
    timer: window.setTimeout(() => {
      joining = null;
      $('card-text').textContent = 'No answer. The game may have started without you.';
      renderRoomButtons();
    }, 8000),
  };
  $('card-title').textContent = 'Eight Ball';
  $('card-text').textContent = `Joining ${nameOf(from)}…`;
  $('card').hidden = false;
  renderShotTools();
  renderRoomButtons();
}

/** Someone at the table left the room or got up: the game ends there. */
function seatLeft(id: string): void {
  if (!table || !game) return;
  const watching = table.mySeat === -1;
  table = null;
  awaitingRest = false;
  pendingRest = null;
  aim = null;
  game.phase = 'over';
  wasPhase = 'over';
  $('card-title').textContent = `${nameOf(id)} left`;
  $('card-text').textContent = watching ? 'That game is over.' : 'The game ended there.';
  $('turn-line').hidden = true;
  $('card').hidden = false;
  renderShotTools();
  renderRoomButtons();
}

/** When the balls stop: the shooter sends where they are; the others copy it. */
function shotEnded(): void {
  newTurn();
  if (mode !== 'room' || !table || !game || !link) return;
  if (shooterSeat === table.mySeat) link.send({ t: 'rest', n: shotNo, s: snap(game) });
  else if (pendingRest) {
    applySnap(game, pendingRest);
    pendingRest = null;
    awaitingRest = false;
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
    invitedBy = { from, seed: m.seed };
    renderRoomButtons();
  } else if (m.t === 'join') {
    if (hosting && !table) {
      const seats: [string, string] = [link.self.id, from];
      const seed = hosting.seed;
      link.send({ t: 'start', seed, seats });
      startTable(seed, seats, 0);
    } else if (table && table.mySeat === 0 && game) {
      // Too late for a seat: they watch instead.
      link.send({ t: 'sync', seed: table.seed, seats: table.seats, n: shotNo, s: snap(game) }, from);
    }
  } else if (m.t === 'start') {
    if (!num(m.seed) || !isSeats(m.seats) || m.seats[0] !== from) return;
    if (m.seats[1] === link.self.id) return startTable(m.seed, m.seats, 1);
    if (joining?.from === from) return startTable(m.seed, m.seats, -1);
    if (invitedBy?.from === from) invitedBy = null;
    if (!table) watchOffer = m.seats;
    renderRoomButtons();
    watchIfIdle();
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
    if (joining?.from === from) {
      stopWaiting();
      $('card-text').textContent = `${nameOf(from)} stopped inviting.`;
    }
    if (watchOffer?.includes(from)) watchOffer = null;
    if (table?.seats.includes(from)) seatLeft(from);
    renderRoomButtons();
  } else if (m.t === 'hi') {
    if (table && table.mySeat === 0 && game && game.phase !== 'over') link.send({ t: 'playing', seats: table.seats }, from);
    if (hosting) link.send({ t: 'invite', seed: hosting.seed }, from);
  } else if (m.t === 'playing') {
    if (isSeats(m.seats) && m.seats[0] === from && !table) {
      watchOffer = m.seats;
      renderRoomButtons();
      watchIfIdle();
    }
  } else if (m.t === 'watch') {
    if (table && table.mySeat === 0 && game) link.send({ t: 'sync', seed: table.seed, seats: table.seats, n: shotNo, s: snap(game) }, from);
  } else if (m.t === 'sync') {
    if (!(wantWatch || joining?.from === from) || !num(m.seed) || !num(m.n) || !isSeats(m.seats) || m.seats[0] !== from || !validSnap(m.s)) return;
    wantWatch = false;
    const mine = m.seats[0] === link.self.id ? 0 : m.seats[1] === link.self.id ? 1 : -1;
    startTable(m.seed, m.seats, mine);
    applySnap(game!, m.s);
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
$('join-room').addEventListener('click', () => invitedBy && joinGame(invitedBy.from));
$('watch-room').addEventListener('click', () => {
  if (!watchOffer || !link) return;
  wantWatch = true;
  link.send({ t: 'watch' }, watchOffer[0]);
});
$('cancel-room').addEventListener('click', () => {
  leaveTable();
  $('card-text').textContent = HOW;
});
addEventListener('pagehide', () => leaveTable());

void connect('pool.html').then((l) => {
  link = l;
  if (!l) return;
  l.onMessage(onRoom);
  l.onMates(onMates);
  l.send({ t: 'hi' });
  const d = l.invite?.d as Msg | undefined;
  if (l.invite && d?.t === 'invite') joinGame(l.invite.from);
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
    pressAt(handAt.x, handAt.y);
  } else if (handPinched && gap > PINCH_OFF) {
    handPinched = false;
    moveTo(raw.x, raw.y, false); // the shot goes by where the hand really was
    releaseAt();
  } else moveTo(handAt.x, handAt.y, true);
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
      rot: view.rot,
      mode,
      seat: table?.mySeat ?? null,
      waiting: !!hosting || !!joining,
      balls: game.balls.map((b) => [b.x, b.y, b.potted ? 1 : 0]),
    },
  room: () => ({ linked: !!link, mates: link?.mates.length ?? 0, offer: !$('join-room').hidden, watch: !$('watch-room').hidden }),
  shoot: (angle: number, power: number) => (myTurn() ? (takeShot(angle, power), true) : false),
  aim: () => aim && { ...aim, spin: { ...spin }, locked: aimLocked },
  lines: () => pv && { ball: pv.ball?.id ?? null, object: pv.object.length, white: pv.white },
  /** Lets the clock run down to this many milliseconds. */
  clock: (left: number) => (turnAt = performance.now() - SHOT_MS + left),
  hands: (h: Array<Array<{ x: number; y: number }>>, t?: number) => onHands(h, t),
  toScreen: (x: number, y: number) => (view.rot ? { x: view.ox + (H - y) * view.s, y: view.oy + x * view.s } : { x: view.ox + x * view.s, y: view.oy + y * view.s }),
  groupOf,
};
