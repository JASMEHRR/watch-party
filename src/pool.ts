// Eight Ball: draws the table, turns pointer drags into shots, runs the computer player and plays soft table sounds.
// In a room it also plays someone else there: each side runs the same table from the same rack, the shooter sends
// the exact strike, and when the balls stop the shooter's table is the one everyone keeps.
import { Game, W, H, R, HEAD_X, POCKETS, firstContact, choosePlan, groupOf, rng, MAX_SPEED, type Ball, type Player, type Phase, type Group } from './pool-engine';
import { connect, type GameLink } from './gamelink';
import { Glide, OneEuro } from './handfilter.ts';
import type { HandWatch } from './fx';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('stage');
const ctx = canvas.getContext('2d')!;
const RAIL = 42; // cushion and wood drawn around the playing area, in table units

const COLORS: Record<number, string> = {
  1: '#f2c230',
  2: '#2459d6',
  3: '#d63c2f',
  4: '#6b3fa8',
  5: '#f07a22',
  6: '#1f8a4c',
  7: '#8a2430',
  8: '#141414',
};
const colorOf = (id: number) => COLORS[id > 8 ? id - 8 : id] ?? '#f6f4ee';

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
  const top = 64;
  const bottom = 56;
  view.rot = h > w * 1.15;
  const tw = (view.rot ? H : W) + RAIL * 2;
  const th = (view.rot ? W : H) + RAIL * 2;
  view.s = Math.min((w - 16) / tw, (h - top - bottom) / th);
  const drawnW = (view.rot ? H : W) * view.s;
  const drawnH = (view.rot ? W : H) * view.s;
  view.ox = (w - drawnW) / 2;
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
  aim = null;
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
  renderRoomButtons();
}

// ---------- The bar on top ----------
function renderHud(): void {
  if (!game) return;
  game.players.forEach((p, i) => {
    const seat = $(`seat-${i}`);
    seat.classList.toggle('now', game!.turn === i && game!.phase !== 'over');
    seat.querySelector('.seat-name')!.textContent = p.name;
    const g = seat.querySelector('.seat-group')!;
    g.replaceChildren();
    if (p.group) {
      for (const id of game!.left(p.group)) {
        const dot = document.createElement('i');
        dot.className = id > 8 ? 'stripe' : '';
        dot.style.setProperty('--c', colorOf(id));
        g.append(dot);
      }
      if (!game!.left(p.group).length) {
        const dot = document.createElement('i');
        dot.style.setProperty('--c', colorOf(8));
        g.append(dot);
      }
    } else g.textContent = 'open';
  });
  const line = $('turn-line');
  line.textContent = game.message;
  line.hidden = !game.message || game.phase === 'over';
}

// ---------- Aiming with the pointer ----------
interface Aim {
  angle: number;
  power: number;
}
let aim: Aim | null = null;
let drag: { kind: 'aim'; startPull: number } | { kind: 'place' } | null = null;

const myTurn = () =>
  !!game &&
  game.phase === 'aim' &&
  game.winner === null &&
  (mode === 'room' ? !!table && table.mySeat === game.turn && !awaitingRest : !game.shooter.computer);

function aimFrom(px: number, py: number): { angle: number; pull: number } {
  const w = toWorld(px, py);
  const cue = game!.cue;
  return { angle: Math.atan2(cue.y - w.y, cue.x - w.x), pull: Math.hypot(cue.x - w.x, cue.y - w.y) };
}

/** Press, move and let go, in screen pixels: the mouse, a finger and the camera hand all come through these. */
function pressAt(px: number, py: number): void {
  if (!myTurn()) return;
  const w = toWorld(px, py);
  const cue = game!.cue;
  if (game!.ballInHand && Math.hypot(w.x - cue.x, w.y - cue.y) < R * 2.6) {
    drag = { kind: 'place' };
    return;
  }
  const a = aimFrom(px, py);
  drag = { kind: 'aim', startPull: a.pull };
  aim = { angle: a.angle, power: 0 };
}
function moveTo(px: number, py: number, hover: boolean): void {
  if (!drag || !game) {
    // Hovering shows where a shot would go.
    if (myTurn() && hover) {
      const a = aimFrom(px, py);
      aim = { angle: a.angle, power: 0 };
    }
    return;
  }
  if (drag.kind === 'place') {
    const w = toWorld(px, py);
    const maxX = game.ballInHand === 'kitchen' ? HEAD_X : W - R;
    game.placeCue(Math.max(R, Math.min(maxX, w.x)), Math.max(R, Math.min(H - R, w.y)));
    return;
  }
  const a = aimFrom(px, py);
  // Power is how far you pulled back past where you pressed.
  aim = { angle: a.angle, power: Math.max(0, Math.min(1, (a.pull - drag.startPull) / 300)) };
}
function releaseAt(): void {
  if (drag?.kind === 'aim' && aim && aim.power > 0.03 && game) takeShot(aim.angle, aim.power);
  drag = null;
}
canvas.addEventListener('pointerdown', (e) => {
  if (!myTurn()) return;
  canvas.setPointerCapture(e.pointerId);
  pressAt(e.clientX, e.clientY);
});
canvas.addEventListener('pointermove', (e) => moveTo(e.clientX, e.clientY, e.pointerType === 'mouse'));
canvas.addEventListener('pointerup', releaseAt);

/** Strikes the cue ball, and in a room tells the others exactly how. */
function takeShot(angle: number, power: number): void {
  if (!game || !game.shoot(angle, power)) return;
  click(power);
  aim = null;
  if (mode === 'room' && table && link) {
    shooterSeat = game.turn;
    const c = game.cue;
    link.send({ t: 'shot', n: ++shotNo, cx: c.x, cy: c.y, vx: c.vx, vy: c.vy });
  }
  renderHud();
}
canvas.addEventListener('pointercancel', () => {
  drag = null;
});

// Keys: arrows aim and set power, Space shoots, R starts over.
let keyPower = 0.5;
addEventListener('keydown', (e) => {
  if (e.key === 'r' || e.key === 'R') return showStart();
  if (!myTurn()) return;
  const step = e.shiftKey ? 0.002 : 0.012;
  aim ??= { angle: 0, power: 0 };
  if (e.key === 'ArrowLeft') aim.angle -= step;
  else if (e.key === 'ArrowRight') aim.angle += step;
  else if (e.key === 'ArrowUp') keyPower = Math.min(1, keyPower + 0.05);
  else if (e.key === 'ArrowDown') keyPower = Math.max(0.05, keyPower - 0.05);
  else if (e.key === ' ' || e.key === 'Enter') takeShot(aim.angle, keyPower);
  else return;
  e.preventDefault();
});

// ---------- The computer's turn ----------
function computerTurn(): void {
  if (!game || thinking || game.phase !== 'aim' || game.winner !== null || !game.shooter.computer) return;
  thinking = true;
  const g = game;
  window.setTimeout(() => {
    if (game !== g) return;
    const plan = choosePlan(g);
    if (plan.place) g.placeCue(plan.place.x, plan.place.y);
    aim = { angle: plan.angle, power: 0 };
    // Show the aim for a moment, pull back, then shoot.
    const t0 = performance.now();
    const pull = () => {
      if (game !== g) return;
      const t = (performance.now() - t0) / 700;
      aim = { angle: plan.angle, power: Math.min(plan.power, plan.power * t) };
      if (t < 1) requestAnimationFrame(pull);
      else {
        g.shoot(plan.angle, plan.power);
        click(plan.power);
        aim = null;
        thinking = false;
        renderHud();
      }
    };
    window.setTimeout(() => requestAnimationFrame(pull), 500);
  }, 600);
}

// ---------- Drawing ----------
function roundRect(x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function drawTable(): void {
  // Wood
  const wood = ctx.createLinearGradient(0, -RAIL, 0, H + RAIL);
  wood.addColorStop(0, '#6b4226');
  wood.addColorStop(0.5, '#4f2f1b');
  wood.addColorStop(1, '#6b4226');
  roundRect(-RAIL, -RAIL, W + RAIL * 2, H + RAIL * 2, 30);
  ctx.fillStyle = wood;
  ctx.fill();
  // Cushions
  roundRect(-16, -16, W + 32, H + 32, 10);
  ctx.fillStyle = '#0d4d5c';
  ctx.fill();
  // Cloth: a deep sea blue, lighter in the middle
  const cloth = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.62);
  cloth.addColorStop(0, '#1b7f8f');
  cloth.addColorStop(1, '#0f5868');
  ctx.fillStyle = cloth;
  ctx.fillRect(0, 0, W, H);
  // Head string and spots
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(HEAD_X, 0);
  ctx.lineTo(HEAD_X, H);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  for (const x of [250, 750]) {
    ctx.beginPath();
    ctx.arc(x, H / 2, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Sights on the wood
  ctx.fillStyle = 'rgba(255, 236, 200, 0.55)';
  for (let i = 1; i < 8; i++) {
    if (i === 4) continue;
    for (const y of [-RAIL / 2 - 6, H + RAIL / 2 + 6]) {
      ctx.beginPath();
      ctx.arc((W / 8) * i, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (let i = 1; i < 4; i++) {
    for (const x of [-RAIL / 2 - 6, W + RAIL / 2 + 6]) {
      ctx.beginPath();
      ctx.arc(x, (H / 4) * i, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Pockets
  for (const p of POCKETS) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = '#05070a';
    ctx.fill();
  }
}
function drawBall(b: Ball): void {
  ctx.save();
  ctx.translate(b.x, b.y);
  // Shadow
  ctx.beginPath();
  ctx.ellipse(2.5, 3.5, R, R * 0.9, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, Math.PI * 2);
  ctx.save();
  ctx.clip();
  if (b.id > 8) {
    ctx.fillStyle = '#f6f4ee';
    ctx.fillRect(-R, -R, R * 2, R * 2);
    ctx.fillStyle = colorOf(b.id);
    ctx.fillRect(-R, -R * 0.55, R * 2, R * 1.1);
  } else {
    ctx.fillStyle = colorOf(b.id);
    ctx.fillRect(-R, -R, R * 2, R * 2);
  }
  // Light from above
  const shine = ctx.createRadialGradient(-R * 0.4, -R * 0.45, 1, 0, 0, R * 1.1);
  shine.addColorStop(0, 'rgba(255,255,255,0.55)');
  shine.addColorStop(0.35, 'rgba(255,255,255,0.05)');
  shine.addColorStop(1, 'rgba(0,0,0,0.3)');
  ctx.fillStyle = shine;
  ctx.fillRect(-R, -R, R * 2, R * 2);
  ctx.restore();
  if (b.id) {
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.48, 0, Math.PI * 2);
    ctx.fillStyle = '#fbfaf6';
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.font = `700 ${b.id > 9 ? 8 : 9.5}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (view.rot) ctx.rotate(-Math.PI / 2);
    ctx.fillText(String(b.id), 0, 0.5);
  }
  ctx.restore();
}
function drawAim(): void {
  if (!game || !aim || game.phase !== 'aim') return;
  const cue = game.cue;
  const hit = firstContact(game.balls, aim.angle);
  const legal = !hit.ball || game.legalTargets().includes(hit.ball.id);
  ctx.save();
  ctx.setLineDash([6, 7]);
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cue.x, cue.y);
  ctx.lineTo(hit.x, hit.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(hit.x, hit.y, R, 0, Math.PI * 2);
  ctx.strokeStyle = legal ? 'rgba(255,255,255,0.8)' : 'rgba(255,120,110,0.9)';
  ctx.stroke();
  if (hit.ball) {
    // Where the struck ball heads.
    const dx = hit.ball.x - hit.x;
    const dy = hit.ball.y - hit.y;
    const d = Math.hypot(dx, dy) || 1;
    ctx.beginPath();
    ctx.moveTo(hit.ball.x, hit.ball.y);
    ctx.lineTo(hit.ball.x + (dx / d) * 90, hit.ball.y + (dy / d) * 90);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.stroke();
  }
  // The cue stick, pulled back with the power.
  const back = R + 8 + aim.power * 90;
  const len = 420;
  const ax = Math.cos(aim.angle);
  const ay = Math.sin(aim.angle);
  const sx = cue.x - ax * back;
  const sy = cue.y - ay * back;
  const grad = ctx.createLinearGradient(sx, sy, sx - ax * len, sy - ay * len);
  grad.addColorStop(0, '#f3efe6');
  grad.addColorStop(0.04, '#3a6f8f');
  grad.addColorStop(0.06, '#d9b98a');
  grad.addColorStop(0.7, '#a87a4d');
  grad.addColorStop(1, '#3b2414');
  ctx.strokeStyle = grad;
  ctx.lineCap = 'round';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx - ax * len, sy - ay * len);
  ctx.stroke();
  ctx.restore();
}
function drawPower(): void {
  if (!aim || aim.power <= 0) return;
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  const w = Math.min(220, innerWidth - 80);
  const x = (innerWidth - w) / 2;
  const y = 58;
  ctx.fillStyle = 'rgba(16,18,26,0.6)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, 8, 4);
  ctx.fill();
  ctx.fillStyle = aim.power > 0.85 ? '#ff9b6b' : '#ffd98a';
  ctx.beginPath();
  ctx.roundRect(x, y, w * aim.power, 8, 4);
  ctx.fill();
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
      const speed = Math.max(...game.balls.map((b) => Math.hypot(b.vx, b.vy))) / 1900;
      if (ev.hits > lastHits) click(0.15 + speed);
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
    computerTurn();
    shareAim(now);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
  bg.addColorStop(0, '#0d1626');
  bg.addColorStop(1, '#070b13');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  setWorldTransform();
  drawTable();
  const balls = game?.balls ?? demoBalls;
  if (game?.ballInHand && game.phase === 'aim' && !game.shooter.computer) {
    if (game.ballInHand === 'kitchen') {
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(0, 0, HEAD_X, H);
    }
    ctx.beginPath();
    ctx.arc(game.cue.x, game.cue.y, R + 7, 0, Math.PI * 2);
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const b of balls) if (!b.potted) drawBall(b);
  drawAim();
  drawPower();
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
    b.vx = 0;
    b.vy = 0;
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
  aim = null;
  aimSig = '';
  thinking = false;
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
  renderRoomButtons();
}

/** When the balls stop: the shooter sends where they are; the others copy it. */
function shotEnded(): void {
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
    game.shoot(Math.atan2(m.vy, m.vx), speed / MAX_SPEED);
    c.vx = m.vx;
    c.vy = m.vy;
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
    if (handPinched) drag = null; // hand gone mid-pull: no shot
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
    showTip('Point at the table to aim. Pinch to take the cue, pull back, open your fingers to shoot.', 6000);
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
  hands: (h: Array<Array<{ x: number; y: number }>>, t?: number) => onHands(h, t),
  toScreen: (x: number, y: number) => (view.rot ? { x: view.ox + (H - y) * view.s, y: view.oy + x * view.s } : { x: view.ox + x * view.s, y: view.oy + y * view.s }),
  groupOf,
};
