// Eight Ball: table physics and the rules of the game, with no drawing, so tests can run it in Node.
// Units: the playing area is 1000 by 500, the same 2:1 shape as a real table. Time is in seconds.

export const W = 1000;
export const H = 500;
export const R = 11.5;
export const HEAD_X = 250;
export const HEAD_SPOT = { x: 250, y: 250 };
export const FOOT_SPOT = { x: 750, y: 250 };
export const MAX_SPEED = 1900;
export const STEP = 1 / 240;

const FRICTION = 190; // units per second lost each second while rolling
const STOP = 5; // below this speed a ball stops
const RAIL_E = 0.78; // bounce kept off a cushion
const BALL_E = 0.95; // bounce kept between balls
const CORNER_MOUTH = 34;
const SIDE_MOUTH = 23;

export interface Pocket {
  x: number;
  y: number;
  r: number;
}
export const POCKETS: Pocket[] = [
  { x: 0, y: 0, r: 26 },
  { x: W / 2, y: -4, r: 22 },
  { x: W, y: 0, r: 26 },
  { x: 0, y: H, r: 26 },
  { x: W / 2, y: H + 4, r: 22 },
  { x: W, y: H, r: 26 },
];

export interface Ball {
  id: number; // 0 is the cue ball, 1 to 7 solids, 8 the eight, 9 to 15 stripes
  x: number;
  y: number;
  vx: number;
  vy: number;
  potted: boolean;
}

export type Group = 'solids' | 'stripes';
export const groupOf = (id: number): Group | null => (id >= 1 && id <= 7 ? 'solids' : id >= 9 && id <= 15 ? 'stripes' : null);

/** What happened during one shot, for the rules and for sounds. */
export interface ShotEvents {
  firstHit: number | null;
  potted: number[];
  hits: number; // ball on ball contacts
  rails: number;
}

export function newEvents(): ShotEvents {
  return { firstHit: null, potted: [], hits: 0, rails: 0 };
}

/** A small seeded random source, so a rack can be repeated in tests. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** The 15 balls in a triangle on the foot spot: the 8 in the middle, a solid and a stripe in the back corners. */
export function rack(random: () => number = Math.random): Ball[] {
  const others = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15];
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [others[i], others[j]] = [others[j], others[i]];
  }
  // 15 spots, row by row from the apex. Index 4 is the middle of the third row; 10 and 14 are the back corners.
  const order: number[] = new Array(15);
  order[4] = 8;
  const solid = others.findIndex((n) => n <= 7);
  const back1 = others.splice(solid, 1)[0];
  const stripe = others.findIndex((n) => n >= 9);
  const back2 = others.splice(stripe, 1)[0];
  if (random() < 0.5) [order[10], order[14]] = [back1, back2];
  else [order[10], order[14]] = [back2, back1];
  let k = 0;
  for (let i = 0; i < 15; i++) if (order[i] === undefined) order[i] = others[k++];
  const balls: Ball[] = [{ id: 0, x: HEAD_SPOT.x, y: HEAD_SPOT.y, vx: 0, vy: 0, potted: false }];
  const gap = 0.15;
  let n = 0;
  for (let row = 0; row < 5; row++) {
    for (let j = 0; j <= row; j++) {
      balls.push({
        id: order[n++],
        x: FOOT_SPOT.x + row * Math.sqrt(3) * (R + gap),
        y: FOOT_SPOT.y + (j - row / 2) * 2 * (R + gap),
        vx: 0,
        vy: 0,
        potted: false,
      });
    }
  }
  return balls;
}

const inCornerMouth = (along: number, length: number) => along < CORNER_MOUTH || along > length - CORNER_MOUTH;

/** True while any ball on the table still rolls. */
export function moving(balls: Ball[]): boolean {
  return balls.some((b) => !b.potted && (b.vx !== 0 || b.vy !== 0));
}

/** Moves the table on by one fixed step and records what happened. */
export function step(balls: Ball[], ev: ShotEvents, dt = STEP): void {
  for (const b of balls) {
    if (b.potted || (b.vx === 0 && b.vy === 0)) continue;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const s = Math.hypot(b.vx, b.vy);
    const ns = s - FRICTION * dt;
    if (ns <= STOP) {
      b.vx = 0;
      b.vy = 0;
    } else {
      b.vx *= ns / s;
      b.vy *= ns / s;
    }
    // Cushions, except across a pocket's mouth.
    const sideMouth = Math.abs(b.x - W / 2) < SIDE_MOUTH;
    if (b.y < R && b.vy < 0 && !inCornerMouth(b.x, W) && !sideMouth) {
      b.y = R + (R - b.y);
      b.vy = -b.vy * RAIL_E;
      b.vx *= 0.97;
      ev.rails++;
    } else if (b.y > H - R && b.vy > 0 && !inCornerMouth(b.x, W) && !sideMouth) {
      b.y = H - R - (b.y - (H - R));
      b.vy = -b.vy * RAIL_E;
      b.vx *= 0.97;
      ev.rails++;
    }
    if (b.x < R && b.vx < 0 && !inCornerMouth(b.y, H)) {
      b.x = R + (R - b.x);
      b.vx = -b.vx * RAIL_E;
      b.vy *= 0.97;
      ev.rails++;
    } else if (b.x > W - R && b.vx > 0 && !inCornerMouth(b.y, H)) {
      b.x = W - R - (b.x - (W - R));
      b.vx = -b.vx * RAIL_E;
      b.vy *= 0.97;
      ev.rails++;
    }
    // Into a pocket: near its centre, or out past the edge through a mouth.
    const out = b.x < 0 || b.x > W || b.y < 0 || b.y > H;
    if (out || POCKETS.some((p) => Math.hypot(b.x - p.x, b.y - p.y) < p.r)) {
      b.potted = true;
      b.vx = 0;
      b.vy = 0;
      ev.potted.push(b.id);
    }
  }
  // Ball on ball.
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (a.potted) continue;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      if (b.potted) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 4 * R * R || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const overlap = 2 * R - d;
      a.x -= (nx * overlap) / 2;
      a.y -= (ny * overlap) / 2;
      b.x += (nx * overlap) / 2;
      b.y += (ny * overlap) / 2;
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (vn >= 0) continue; // already parting
      const jn = (-(1 + BALL_E) * vn) / 2;
      a.vx -= jn * nx;
      a.vy -= jn * ny;
      b.vx += jn * nx;
      b.vy += jn * ny;
      ev.hits++;
      if (ev.firstHit === null) {
        if (a.id === 0) ev.firstHit = b.id;
        else if (b.id === 0) ev.firstHit = a.id;
      }
    }
  }
}

/** Runs a shot to the end (or a time limit) and returns what happened. */
export function runOut(balls: Ball[], limit = 20): ShotEvents {
  const ev = newEvents();
  for (let t = 0; t < limit && moving(balls); t += STEP) step(balls, ev);
  for (const b of balls) {
    b.vx = 0;
    b.vy = 0;
  }
  return ev;
}

export const clone = (balls: Ball[]): Ball[] => balls.map((b) => ({ ...b }));

/** A free spot for a ball near (x, y), keeping clear of the others and on the table. */
export function freeSpot(balls: Ball[], x: number, y: number, skip = -1, maxX = W - R): { x: number; y: number } {
  const ok = (px: number, py: number) =>
    px >= R && px <= maxX && py >= R && py <= H - R && balls.every((b) => b.potted || b.id === skip || Math.hypot(b.x - px, b.y - py) >= 2 * R + 0.5);
  if (ok(x, y)) return { x, y };
  for (let r = 4; r < 400; r += 4) {
    for (let a = 0; a < 24; a++) {
      const px = x + Math.cos((a / 24) * Math.PI * 2) * r;
      const py = y + Math.sin((a / 24) * Math.PI * 2) * r;
      if (ok(px, py)) return { x: px, y: py };
    }
  }
  return { x, y };
}

// ---------- The game: turns, groups, fouls and the eight ----------

export interface Player {
  name: string;
  group: Group | null;
  computer: boolean;
}

/** "You break" but "Ann breaks": the verb that fits the name. */
const verb = (name: string, one: string, you: string) => `${name} ${name === 'You' ? you : one}`;

export type Phase = 'aim' | 'rolling' | 'over';

export class Game {
  balls: Ball[];
  players: [Player, Player];
  turn: 0 | 1 = 0;
  phase: Phase = 'aim';
  breakShot = true;
  /** The cue ball may be moved before the shot: behind the head string on the break, anywhere after a foul. */
  ballInHand: 'kitchen' | 'anywhere' | null = 'kitchen';
  winner: 0 | 1 | null = null;
  message = '';
  events: ShotEvents = newEvents();

  constructor(players: [Player, Player], random: () => number = Math.random) {
    this.players = players;
    this.balls = rack(random);
    this.message = `${verb(players[0].name, 'breaks', 'break')}. Move the white ball if you like, then pull back and let go.`;
  }

  get cue(): Ball {
    return this.balls[0];
  }
  get shooter(): Player {
    return this.players[this.turn];
  }

  /** Balls of a group still on the table. */
  left(group: Group): number[] {
    return this.balls.filter((b) => !b.potted && groupOf(b.id) === group).map((b) => b.id);
  }

  /** The balls the shooter may hit first right now. */
  legalTargets(): number[] {
    const g = this.shooter.group;
    if (this.breakShot) return this.balls.filter((b) => b.id !== 0 && !b.potted).map((b) => b.id);
    if (!g) return this.balls.filter((b) => !b.potted && groupOf(b.id)).map((b) => b.id);
    const own = this.left(g);
    return own.length ? own : [8];
  }

  /** Moves the cue ball while it is in hand. Returns false when the spot is not allowed. */
  placeCue(x: number, y: number): boolean {
    if (!this.ballInHand || this.phase !== 'aim') return false;
    const maxX = this.ballInHand === 'kitchen' ? HEAD_X : W - R;
    if (x < R || x > maxX || y < R || y > H - R) return false;
    if (this.balls.some((b) => b.id !== 0 && !b.potted && Math.hypot(b.x - x, b.y - y) < 2 * R + 0.5)) return false;
    this.cue.x = x;
    this.cue.y = y;
    this.cue.potted = false;
    return true;
  }

  /** Strikes the cue ball: angle in radians, power from 0 to 1. */
  shoot(angle: number, power: number): boolean {
    if (this.phase !== 'aim' || this.winner !== null) return false;
    const p = Math.max(0.02, Math.min(1, power));
    this.cue.vx = Math.cos(angle) * p * MAX_SPEED;
    this.cue.vy = Math.sin(angle) * p * MAX_SPEED;
    this.events = newEvents();
    this.phase = 'rolling';
    return true;
  }

  /** Moves the table on; call often while rolling. Ends the shot when everything stops. */
  advance(dt: number): void {
    if (this.phase !== 'rolling') return;
    let t = 0;
    while (t < dt && moving(this.balls)) {
      step(this.balls, this.events);
      t += STEP;
    }
    if (!moving(this.balls)) this.endShot();
  }

  /** Plays the whole shot at once (tests and the computer player use this). */
  finish(): void {
    while (this.phase === 'rolling') this.advance(1);
  }

  private endShot(): void {
    const ev = this.events;
    const me = this.turn;
    const them = (1 - me) as 0 | 1;
    const player = this.players[me];
    const wasBreak = this.breakShot;
    this.breakShot = false;
    const groupBefore = player.group;
    const ownLeftBefore = groupBefore ? this.left(groupBefore).filter((id) => !ev.potted.includes(id)).length + ev.potted.filter((id) => groupOf(id) === groupBefore).length : -1;
    const scratch = ev.potted.includes(0);
    let foul = '';
    if (scratch) foul = 'The white ball went in.';
    else if (ev.firstHit === null) foul = 'No ball was hit.';
    else if (!wasBreak) {
      const legal = groupBefore ? (ownLeftBefore > 0 ? groupOf(ev.firstHit) === groupBefore : ev.firstHit === 8) : ev.firstHit !== 8;
      if (!legal) foul = groupBefore ? `The first ball hit was not one of your ${ownLeftBefore > 0 ? groupBefore : 'eight'}.` : 'The eight cannot be hit first while the table is open.';
    }

    // The eight.
    if (ev.potted.includes(8)) {
      if (wasBreak) {
        const spot = freeSpot(this.balls, FOOT_SPOT.x, FOOT_SPOT.y, 8);
        const eight = this.balls.find((b) => b.id === 8)!;
        Object.assign(eight, { potted: false, x: spot.x, y: spot.y });
      } else {
        const legalWin = !foul && groupBefore !== null && ownLeftBefore === 0;
        this.winner = legalWin ? me : them;
        this.phase = 'over';
        this.message = legalWin ? `${verb(player.name, 'sinks', 'sink')} the eight and ${player.name === 'You' ? 'win' : 'wins'}!` : `${player.name} sank the eight too early. ${verb(this.players[them].name, 'wins', 'win')}!`;
        return;
      }
    }

    const objects = ev.potted.filter((id) => groupOf(id));
    // Groups are set by the first ball sunk after the break, on a shot with no foul.
    if (!wasBreak && !foul && !player.group && objects.length) {
      player.group = groupOf(objects[0]);
      this.players[them].group = player.group === 'solids' ? 'stripes' : 'solids';
    }
    if (scratch) {
      const spot = freeSpot(this.balls, HEAD_SPOT.x, HEAD_SPOT.y, 0);
      Object.assign(this.cue, { potted: false, x: spot.x, y: spot.y, vx: 0, vy: 0 });
    }
    const sankOwn = player.group ? objects.some((id) => groupOf(id) === player.group) : objects.length > 0;
    this.phase = 'aim';
    if (foul) {
      this.turn = them;
      this.ballInHand = 'anywhere';
      this.message = `Foul: ${foul} ${verb(this.players[them].name, 'has', 'have')} the white ball in hand.`;
    } else if (sankOwn || (wasBreak && objects.length)) {
      this.ballInHand = null;
      const what = player.group ? `${verb(player.name, 'is', 'are')} ${player.group}` : 'The table is still open';
      this.message = `${what}. ${player.name === 'You' ? 'Shoot again' : `${player.name} shoots again`}.`;
    } else {
      this.turn = them;
      this.ballInHand = null;
      this.message = this.players[them].name === 'You' ? 'Your shot.' : `${this.players[them].name} to shoot.`;
    }
  }
}

// ---------- The computer player ----------

export interface Plan {
  angle: number;
  power: number;
  place?: { x: number; y: number };
}

/** Scores how a shot turned out for the shooter. */
function judge(before: Game, after: Game): number {
  const me = before.turn;
  if (after.winner !== null) return after.winner === me ? 1000 : -1000;
  let s = 0;
  if (after.turn === me) s += 30;
  if (after.ballInHand && after.turn !== me) s -= 60;
  const g = after.players[me].group;
  if (g) s += 10 * (7 - after.left(g).length) - 4 * (7 - after.left(g === 'solids' ? 'stripes' : 'solids').length);
  return s;
}

function copyGame(g: Game): Game {
  const c = Object.create(Game.prototype) as Game;
  Object.assign(c, g, { balls: clone(g.balls), players: g.players.map((p) => ({ ...p })), events: newEvents() });
  return c;
}

/** Picks a shot by trying the likely ones on a copy of the table. aimError adds a little human wobble (radians). */
export function choosePlan(game: Game, random: () => number = Math.random, aimError = 0.0025): Plan {
  const places: Array<{ x: number; y: number } | undefined> = [undefined];
  if (game.ballInHand) {
    const maxX = game.ballInHand === 'kitchen' ? HEAD_X - 20 : W - 60;
    for (let i = 0; i < 8; i++) places.push(freeSpot(game.balls, 60 + random() * (maxX - 60), 60 + random() * (H - 120), 0, maxX));
  }
  let best: Plan | null = null;
  let bestScore = -Infinity;
  const targets = game.legalTargets();
  for (const place of places) {
    const base = copyGame(game);
    if (place && !base.placeCue(place.x, place.y)) continue;
    const cue = base.cue;
    const tries: Array<{ angle: number; power: number }> = [];
    for (const id of targets) {
      const t = base.balls.find((b) => b.id === id)!;
      for (const p of POCKETS) {
        const dx = p.x - t.x;
        const dy = p.y - t.y;
        const d = Math.hypot(dx, dy);
        const gx = t.x - (dx / d) * 2 * R;
        const gy = t.y - (dy / d) * 2 * R;
        const ax = gx - cue.x;
        const ay = gy - cue.y;
        const cut = Math.abs(Math.atan2(ay, ax) - Math.atan2(dy, dx));
        const cutAngle = Math.min(cut, Math.PI * 2 - cut);
        if (cutAngle > 1.3) continue; // too thin to make
        const angle = Math.atan2(ay, ax);
        for (const power of [0.35, 0.55, 0.8]) tries.push({ angle, power });
      }
    }
    if (game.breakShot) tries.push({ angle: Math.atan2(FOOT_SPOT.y - cue.y, FOOT_SPOT.x - cue.x), power: 1 });
    // Nothing lines up: just hit a legal ball softly.
    if (!tries.length) {
      for (const id of targets) {
        const t = base.balls.find((b) => b.id === id)!;
        tries.push({ angle: Math.atan2(t.y - cue.y, t.x - cue.x), power: 0.4 });
      }
    }
    for (const tr of tries) {
      const sim = copyGame(base);
      sim.shoot(tr.angle, tr.power);
      sim.finish();
      const score = judge(base, sim) + random();
      if (score > bestScore) {
        bestScore = score;
        best = { angle: tr.angle, power: tr.power, place };
      }
    }
  }
  const plan = best ?? { angle: random() * Math.PI * 2, power: 0.5 };
  return { ...plan, angle: plan.angle + (random() - 0.5) * 2 * aimError };
}

/** Where the cue ball first meets another ball along an aim line, for the aiming guide. */
export function firstContact(balls: Ball[], angle: number): { x: number; y: number; ball: Ball | null } {
  const cue = balls[0];
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let best = Infinity;
  let hit: Ball | null = null;
  for (const b of balls) {
    if (b.id === 0 || b.potted) continue;
    const fx = b.x - cue.x;
    const fy = b.y - cue.y;
    const along = fx * dx + fy * dy;
    if (along <= 0) continue;
    const perp2 = fx * fx + fy * fy - along * along;
    if (perp2 > 4 * R * R) continue;
    const t = along - Math.sqrt(4 * R * R - perp2);
    if (t < best) {
      best = t;
      hit = b;
    }
  }
  if (!hit) {
    // Run to the cushion.
    const tx = dx > 0 ? (W - R - cue.x) / dx : dx < 0 ? (R - cue.x) / dx : Infinity;
    const ty = dy > 0 ? (H - R - cue.y) / dy : dy < 0 ? (R - cue.y) / dy : Infinity;
    best = Math.min(tx, ty);
  }
  return { x: cue.x + dx * best, y: cue.y + dy * best, ball: hit };
}
