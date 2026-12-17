// Eight Ball: draws the table, turns pointer drags into shots, runs the computer player and plays soft table sounds.
import { Game, W, H, R, HEAD_X, POCKETS, firstContact, choosePlan, groupOf, type Ball, type Player } from './pool-engine';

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
let mode: 'computer' | 'friend' = 'computer';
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
function showStart(): void {
  game = null;
  $('card-title').textContent = 'Eight Ball';
  $('card').hidden = false;
  $('turn-line').hidden = true;
}
function showEnd(): void {
  if (!game) return;
  $('card-title').textContent = game.winner !== null ? `${game.players[game.winner].name} won` : 'Game over';
  $('card-text').textContent = game.message;
  $('vs-computer').textContent = mode === 'computer' ? 'Play the computer again' : 'Play the computer';
  $('vs-friend').textContent = mode === 'friend' ? 'Two players again' : 'Two players here';
  $('card').hidden = false;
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

const myTurn = () => !!game && game.phase === 'aim' && game.winner === null && !game.shooter.computer;

function aimFrom(px: number, py: number): { angle: number; pull: number } {
  const w = toWorld(px, py);
  const cue = game!.cue;
  return { angle: Math.atan2(cue.y - w.y, cue.x - w.x), pull: Math.hypot(cue.x - w.x, cue.y - w.y) };
}

canvas.addEventListener('pointerdown', (e) => {
  if (!myTurn()) return;
  canvas.setPointerCapture(e.pointerId);
  const w = toWorld(e.clientX, e.clientY);
  const cue = game!.cue;
  if (game!.ballInHand && Math.hypot(w.x - cue.x, w.y - cue.y) < R * 2.6) {
    drag = { kind: 'place' };
    return;
  }
  const a = aimFrom(e.clientX, e.clientY);
  drag = { kind: 'aim', startPull: a.pull };
  aim = { angle: a.angle, power: 0 };
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag || !game) {
    // Hovering shows where a shot would go.
    if (myTurn() && e.pointerType === 'mouse') {
      const a = aimFrom(e.clientX, e.clientY);
      aim = { angle: a.angle, power: 0 };
    }
    return;
  }
  if (drag.kind === 'place') {
    const w = toWorld(e.clientX, e.clientY);
    const maxX = game.ballInHand === 'kitchen' ? HEAD_X : W - R;
    game.placeCue(Math.max(R, Math.min(maxX, w.x)), Math.max(R, Math.min(H - R, w.y)));
    return;
  }
  const a = aimFrom(e.clientX, e.clientY);
  // Power is how far you pulled back past where you pressed.
  aim = { angle: a.angle, power: Math.max(0, Math.min(1, (a.pull - drag.startPull) / 300)) };
});
canvas.addEventListener('pointerup', () => {
  if (drag?.kind === 'aim' && aim && aim.power > 0.03 && game) {
    game.shoot(aim.angle, aim.power);
    click(aim.power, false);
    aim = null;
    renderHud();
  }
  drag = null;
});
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
  else if (e.key === ' ' || e.key === 'Enter') {
    game!.shoot(aim.angle, keyPower);
    click(keyPower);
    aim = null;
    renderHud();
  } else return;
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
      wasPhase = game.phase;
      renderHud();
      if (game.phase === 'over') showEnd();
    }
    computerTurn();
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

// A rack to look at behind the start card.
const demoBalls = new Game([
  { name: '', group: null, computer: false },
  { name: '', group: null, computer: false },
]).balls;

addEventListener('resize', layout);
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
    },
  toScreen: (x: number, y: number) => (view.rot ? { x: view.ox + (H - y) * view.s, y: view.oy + x * view.s } : { x: view.ox + x * view.s, y: view.oy + y * view.s }),
  groupOf,
};
