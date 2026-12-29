// Eight Ball: table physics and the rules of the game, with no drawing, so tests can run it in Node.
// Units: the playing area is 1000 by 500, the same 2:1 shape as a real table. Time is in seconds.

export const W = 1000;
export const H = 500;
export const R = 11.5;
export const HEAD_X = 250;
export const HEAD_SPOT = { x: 250, y: 250 };
export const FOOT_SPOT = { x: 750, y: 250 };
export const MAX_SPEED = 2500;
/** A break is hit harder than any other shot. */
export const BREAK_BOOST = 1.3;
export const STEP = 1 / 240;

const ROLL = 150; // units per second lost each second while rolling
const SLIDE = 900; // the same while the ball still slides over the cloth, before it rolls
const SPIN_LOSS = 260; // side spin lost each second
const STOP = 5; // below this speed a ball stops
const RAIL_E = 0.78; // bounce kept off a cushion
const RAIL_GRIP = 0.22; // how much the cushion grabs a ball, which is what side spin works against
const BALL_E = 0.95; // bounce kept between balls
const TOP = 1.25; // most follow or draw a cue tip can give, as a share of the shot's speed
const SIDE = 0.9; // the same for side spin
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
  /** How the ball turns, as the speed its roll alone would give. Equal to vx, vy when it rolls cleanly. */
  rx: number;
  ry: number;
  /** Side spin: the speed of its edge, turning around the upright axis. */
  side: number;
  potted: boolean;
}

export type Group = 'solids' | 'stripes';
export const groupOf = (id: number): Group | null => (id >= 1 && id <= 7 ? 'solids' : id >= 9 && id <= 15 ? 'stripes' : null);

/** The points where a cushion ends at a pocket. A ball that clips one rattles instead of dropping. */
const JAWS: Array<[number, number]> = [
  [CORNER_MOUTH, 0],
  [0, CORNER_MOUTH],
  [W - CORNER_MOUTH, 0],
  [W, CORNER_MOUTH],
  [CORNER_MOUTH, H],
  [0, H - CORNER_MOUTH],
  [W - CORNER_MOUTH, H],
  [W, H - CORNER_MOUTH],
  [W / 2 - SIDE_MOUTH, 0],
  [W / 2 + SIDE_MOUTH, 0],
  [W / 2 - SIDE_MOUTH, H],
  [W / 2 + SIDE_MOUTH, H],
];

/** Where the cue tip meets the white: x from left (-1) to right (1), y from the bottom (-1, draws back) to the top (1, follows). */
export interface Spin {
  x: number;
  y: number;
}
export const NO_SPIN: Spin = { x: 0, y: 0 };

/** What happened during one shot, for the rules and for sounds. */
export interface ShotEvents {
  firstHit: number | null;
  potted: number[];
  hits: number; // ball on ball contacts
  rails: number;
  railAfterHit: boolean; // some ball reached a cushion after the first contact
  loudest: number; // the hardest contact since this was last read, for the sound
}

export function newEvents(): ShotEvents {
  return { firstHit: null, potted: [], hits: 0, rails: 0, railAfterHit: false, loudest: 0 };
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
  const balls: Ball[] = [{ id: 0, x: HEAD_SPOT.x, y: HEAD_SPOT.y, vx: 0, vy: 0, rx: 0, ry: 0, side: 0, potted: false }];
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
        rx: 0,
        ry: 0,
        side: 0,
        potted: false,
      });
    }
  }
  return balls;
}

const inCornerMouth = (along: number, length: number) => along < CORNER_MOUTH || along > length - CORNER_MOUTH;

const isMoving = (b: Ball) => b.vx !== 0 || b.vy !== 0 || b.rx !== 0 || b.ry !== 0;
/** Stops a ball dead. */
export function still(b: Ball): void {
  b.vx = b.vy = b.rx = b.ry = b.side = 0;
}
/** True while any ball on the table still rolls. */
export function moving(balls: Ball[]): boolean {
  return balls.some((b) => !b.potted && isMoving(b));
}

/** Cloth: a struck ball slides first, and the rubbing turns the slide into roll. That is what makes follow and draw work. */
function cloth(b: Ball, dt: number): void {
  const ux = b.vx - b.rx;
  const uy = b.vy - b.ry;
  const u = Math.sqrt(ux * ux + uy * uy);
  if (u > 3.5 * SLIDE * dt) {
    const k = (SLIDE * dt) / u;
    b.vx -= k * ux;
    b.vy -= k * uy;
    b.rx += 2.5 * k * ux;
    b.ry += 2.5 * k * uy;
  } else {
    b.vx -= (2 / 7) * ux;
    b.vy -= (2 / 7) * uy;
    const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    const nv = v - ROLL * dt;
    if (nv <= STOP) return still(b);
    b.vx *= nv / v;
    b.vy *= nv / v;
    b.rx = b.vx;
    b.ry = b.vy;
  }
  const lost = SPIN_LOSS * dt;
  b.side = Math.abs(b.side) <= lost ? 0 : b.side - Math.sign(b.side) * lost;
}

/** Bounces a ball off something fixed. nx, ny points away from it. Side spin and roll change the way it leaves. */
function bounce(b: Ball, nx: number, ny: number, ev: ShotEvents): void {
  const vn = b.vx * nx + b.vy * ny;
  if (vn >= 0) return;
  const tx = ny;
  const ty = -nx;
  const slip = b.vx * tx + b.vy * ty + b.side;
  const most = RAIL_GRIP * (1 + RAIL_E) * -vn;
  const grip = Math.max(-most, Math.min(most, (-2 / 7) * slip));
  b.vx += -(1 + RAIL_E) * vn * nx + grip * tx;
  b.vy += -(1 + RAIL_E) * vn * ny + grip * ty;
  b.side += 2.5 * grip;
  // The cushion turns most of the roll around with the ball.
  const rn = b.rx * nx + b.ry * ny;
  const turn = -0.5 * RAIL_E * vn - rn;
  b.rx += turn * nx;
  b.ry += turn * ny;
  ev.rails++;
  if (ev.firstHit !== null) ev.railAfterHit = true;
}

/** Where each ball was when this step began, and whether it went straight since then. */
const fromX = new Float64Array(16);
const fromY = new Float64Array(16);
const straight = new Uint8Array(16);

/** Moves the table on by one fixed step and records what happened. */
export function step(balls: Ball[], ev: ShotEvents, dt = STEP): void {
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    fromX[i] = b.x;
    fromY[i] = b.y;
    straight[i] = 1;
    if (b.potted || !isMoving(b)) continue;
    const rails = ev.rails;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    cloth(b, dt);
    // Cushions, except across a pocket's mouth.
    const sideMouth = Math.abs(b.x - W / 2) < SIDE_MOUTH;
    if (b.y < R && b.vy < 0 && !inCornerMouth(b.x, W) && !sideMouth) {
      b.y = R + (R - b.y);
      bounce(b, 0, 1, ev);
    } else if (b.y > H - R && b.vy > 0 && !inCornerMouth(b.x, W) && !sideMouth) {
      b.y = H - R - (b.y - (H - R));
      bounce(b, 0, -1, ev);
    }
    if (b.x < R && b.vx < 0 && !inCornerMouth(b.y, H)) {
      b.x = R + (R - b.x);
      bounce(b, 1, 0, ev);
    } else if (b.x > W - R && b.vx > 0 && !inCornerMouth(b.y, H)) {
      b.x = W - R - (b.x - (W - R));
      bounce(b, -1, 0, ev);
    }
    // Into a pocket: near its centre, or out past the edge through a mouth.
    const out = b.x < 0 || b.x > W || b.y < 0 || b.y > H;
    if (out || POCKETS.some((p) => (b.x - p.x) ** 2 + (b.y - p.y) ** 2 < p.r * p.r)) {
      b.potted = true;
      still(b);
      ev.potted.push(b.id);
      continue;
    }
    for (const [jx, jy] of JAWS) {
      const dx = b.x - jx;
      const dy = b.y - jy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= R * R || d2 === 0) continue;
      const d = Math.sqrt(d2);
      b.x = jx + (dx / d) * R;
      b.y = jy + (dy / d) * R;
      bounce(b, dx / d, dy / d, ev);
    }
    if (ev.rails !== rails) straight[i] = 0;
  }
  // Ball on ball.
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (a.potted) continue;
    const aMoves = isMoving(a);
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      if (b.potted || (!aMoves && !isMoving(b))) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 === 0) continue;
      if (d2 >= NEAR * NEAR) continue;
      if (!(straight[i] && straight[j] && met(a, b, i, j, dx, dy, dt, ev))) {
        if (d2 >= 4 * R * R) continue;
        touch(a, b, dx, dy, d2, dt, ev);
      }
      straight[i] = straight[j] = 0;
    }
  }
}

/** Two balls further apart than this cannot have met within one step, however fast they are. */
const NEAR = 2 * R + 2 * MAX_SPEED * BREAK_BOOST * STEP;

/**
 * A fast ball that clips another one thinly is already past it when the step ends, moving away again or with no overlap
 * left to see. This looks at the whole way both went and finds the point where they touched, so a thin hit counts at any
 * speed instead of going straight through.
 */
function met(a: Ball, b: Ball, i: number, j: number, dx: number, dy: number, dt: number, ev: ShotEvents): boolean {
  const sx = fromX[j] - fromX[i];
  const sy = fromY[j] - fromY[i];
  const mx = dx - sx;
  const my = dy - sy;
  const m2 = mx * mx + my * my;
  const closing = -(sx * mx + sy * my);
  if (closing <= 0) return false; // moving apart
  const root = closing * closing - m2 * (sx * sx + sy * sy - 4 * R * R);
  if (root <= 0) return false; // they pass without touching
  const at = (closing - Math.sqrt(root)) / m2;
  if (at < 0 || at > 1) return false;
  a.x = fromX[i] + (a.x - fromX[i]) * at;
  a.y = fromY[i] + (a.y - fromY[i]) * at;
  b.x = fromX[j] + (b.x - fromX[j]) * at;
  b.y = fromY[j] + (b.y - fromY[j]) * at;
  collide(a, b, dt * (1 - at), ev);
  return true;
}

/**
 * The same for two that already hit something else in this step, or lay touching. Fast balls overlap by then, and the angle they really met at decides where they go,
 * so both are taken back to the moment they touched. This is what makes the aim line true.
 */
function touch(a: Ball, b: Ball, dx: number, dy: number, d2: number, dt: number, ev: ShotEvents): void {
  const wx = b.vx - a.vx;
  const wy = b.vy - a.vy;
  const w2 = wx * wx + wy * wy;
  const along = dx * wx + dy * wy;
  let back = 0;
  if (along < 0 && w2 > 0) {
    const root = along * along - w2 * (d2 - 4 * R * R);
    back = Math.min(dt, (along + Math.sqrt(root)) / w2);
  }
  a.x -= a.vx * back;
  a.y -= a.vy * back;
  b.x -= b.vx * back;
  b.y -= b.vy * back;
  collide(a, b, back, ev);
}

/** The hit itself, with both balls where they touched; back is the time that was left of the step. */
function collide(a: Ball, b: Ball, back: number, ev: ShotEvents): void {
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const d = Math.sqrt(ex * ex + ey * ey) || 1;
  const nx = ex / d;
  const ny = ey / d;
  const overlap = 2 * R - d;
  if (overlap > 0) {
    a.x -= (nx * overlap) / 2;
    a.y -= (ny * overlap) / 2;
    b.x += (nx * overlap) / 2;
    b.y += (ny * overlap) / 2;
  }
  const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (vn < 0) {
    const jn = (-(1 + BALL_E) * vn) / 2;
    a.vx -= jn * nx;
    a.vy -= jn * ny;
    b.vx += jn * nx;
    b.vy += jn * ny;
    ev.hits++;
    ev.loudest = Math.max(ev.loudest, -vn);
    if (ev.firstHit === null) {
      if (a.id === 0) ev.firstHit = b.id;
      else if (b.id === 0) ev.firstHit = a.id;
    }
  }
  a.x += a.vx * back;
  a.y += a.vy * back;
  b.x += b.vx * back;
  b.y += b.vy * back;
}

/** Runs a shot to the end (or a time limit) and returns what happened. */
export function runOut(balls: Ball[], limit = 20): ShotEvents {
  const ev = newEvents();
  for (let t = 0; t < limit && moving(balls); t += STEP) step(balls, ev);
  balls.forEach(still);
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

/** Gives the white its speed and spin from a cue hitting it. */
function struck(cue: Ball, vx: number, vy: number, spin: Spin): void {
  const x = Math.max(-1, Math.min(1, spin.x));
  const y = Math.max(-1, Math.min(1, spin.y));
  cue.vx = vx;
  cue.vy = vy;
  cue.rx = vx * TOP * y;
  cue.ry = vy * TOP * y;
  cue.side = -SIDE * x * Math.sqrt(vx * vx + vy * vy);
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
  /** Time already shown on screen but not yet played: less than one step. */
  lag = 0;
  /** While a break runs: its power (0 to 1), a seed taken from the shot, and the steps since it reached the rack. */
  private burst: { power: number; seed: number; steps: number } | null = null;

  constructor(players: [Player, Player], random: () => number = Math.random) {
    this.players = players;
    this.balls = rack(random);
    this.message = `${verb(players[0].name, 'breaks', 'break')}. Click to aim, pull the cue back, let go.`;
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

  /** Strikes the cue ball: angle in radians, power from 0 to 1, and where the tip meets the ball. */
  shoot(angle: number, power: number, spin: Spin = NO_SPIN): boolean {
    const p = Math.max(0.02, Math.min(1, power)) * (this.breakShot ? BREAK_BOOST : 1);
    return this.strike(Math.cos(angle) * p * MAX_SPEED, Math.sin(angle) * p * MAX_SPEED, spin);
  }

  /** The same with the exact speed, so another browser can repeat a shot to the last digit. */
  strike(vx: number, vy: number, spin: Spin): boolean {
    if (this.phase !== 'aim' || this.winner !== null) return false;
    struck(this.cue, vx, vy, spin);
    this.burst = this.breakShot ? { power: Math.min(1, Math.hypot(vx, vy) / (MAX_SPEED * BREAK_BOOST)), seed: Math.round(Math.abs(vy) * 1000 + Math.abs(vx)) + 1, steps: 0 } : null;
    this.events = newEvents();
    this.lag = 0;
    this.phase = 'rolling';
    return true;
  }

  /** The shooter ran out of time: a foul, and the other player gets the white. */
  timeout(): void {
    if (this.phase !== 'aim' || this.winner !== null) return;
    const slow = this.shooter.name;
    this.turn = (1 - this.turn) as 0 | 1;
    this.ballInHand = this.breakShot ? 'kitchen' : 'anywhere';
    this.message = `${verb(slow, 'ran', 'ran')} out of time. ${verb(this.shooter.name, 'has', 'have')} the white ball in hand.`;
  }

  /** Moves the table on; call often while rolling. Ends the shot when everything stops. */
  advance(dt: number): void {
    if (this.phase !== 'rolling') return;
    // What is left over waits for the next frame, so the balls run at the same pace on every screen.
    this.lag += dt;
    while (this.lag >= STEP && moving(this.balls)) {
      step(this.balls, this.events);
      if (this.burst && this.events.hits && ++this.burst.steps === 6) this.scatter();
      this.lag -= STEP;
    }
    if (!moving(this.balls)) {
      this.lag = 0;
      this.endShot();
    }
  }

  /**
   * A perfect rack passes the hit straight through to its outer balls and leaves the middle sitting there. Real racks
   * are never perfect, so the balls left behind get a push outwards. It comes from the shot itself, so every browser
   * that repeats the shot gets the same break.
   */
  private scatter(): void {
    const { power, seed } = this.burst!;
    this.burst = null;
    const random = rng(seed);
    const cx = FOOT_SPOT.x + 2 * Math.sqrt(3) * R;
    for (const b of this.balls) {
      const way = random();
      const push = (260 + 560 * random()) * power * power;
      if (b.id === 0 || b.potted || Math.hypot(b.vx, b.vy) > push) continue;
      const angle = Math.atan2(b.y - FOOT_SPOT.y, b.x - cx) + (way - 0.5) * 1.6;
      // Rounded, because browsers differ in the last digit and a break would grow that into another table.
      b.vx = Math.round(Math.cos(angle) * push * 1000) / 1000;
      b.vy = Math.round(Math.sin(angle) * push * 1000) / 1000;
    }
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
      if (legal && !ev.railAfterHit && !ev.potted.length) foul = 'Nothing reached a cushion after the hit.';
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
        const onEight = groupBefore !== null && ownLeftBefore === 0;
        const how = !onEight ? 'sank the eight too early' : scratch ? 'scratched on the eight' : 'fouled on the eight';
        this.message = legalWin ? `${verb(player.name, 'sinks', 'sink')} the eight and ${player.name === 'You' ? 'win' : 'wins'}!` : `${player.name} ${how}. ${verb(this.players[them].name, 'wins', 'win')}!`;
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
      Object.assign(this.cue, { potted: false, x: spot.x, y: spot.y });
      still(this.cue);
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
  const work = planning(game, random, aimError);
  for (;;) {
    const r = work.next();
    if (r.done) return r.value;
  }
}

/** The same thinking in small pieces, so the page can draw and play video in between. */
export function* planning(game: Game, random: () => number = Math.random, aimError = 0.0025): Generator<void, Plan> {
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
      yield;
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

export interface Preview {
  /** Where the white first touches a ball or a cushion. */
  x: number;
  y: number;
  ball: Ball | null;
  /** The start of the struck ball's way, and of the white's way after the hit (it bends with follow and draw). */
  object: Array<{ x: number; y: number }>;
  white: Array<{ x: number; y: number }>;
}

/** What the aim lines show: the same physics as the shot itself, played ahead a little. */
export function preview(balls: Ball[], angle: number, power: number, spin: Spin = NO_SPIN): Preview {
  const to = firstContact(balls, angle);
  const out: Preview = { ...to, object: [], white: [] };
  const speed = Math.max(0.05, power) * MAX_SPEED;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const cue: Ball = { ...balls[0] };
  struck(cue, dx * speed, dy * speed, spin);
  // Along the straight part only the speed and the roll change.
  let left = Math.hypot(to.x - cue.x, to.y - cue.y);
  while (left > 0 && isMoving(cue)) {
    left -= Math.sqrt(cue.vx * cue.vx + cue.vy * cue.vy) * STEP;
    cloth(cue, STEP);
  }
  if (!isMoving(cue)) return out; // too soft to get there
  cue.x = to.x;
  cue.y = to.y;
  const ev = newEvents();
  const free = (b: Ball, most: number): Array<{ x: number; y: number }> => {
    const line = [{ x: b.x, y: b.y }];
    let gone = 0;
    for (let i = 0; i < 480 && gone < most && isMoving(b); i++) {
      const x = b.x;
      const y = b.y;
      step([b], ev);
      if (b.potted || ev.rails) break;
      gone += Math.hypot(b.x - x, b.y - y);
      if (i % 4 === 3) line.push({ x: b.x, y: b.y });
    }
    line.push({ x: b.x, y: b.y });
    return line;
  };
  if (to.ball) {
    const ball: Ball = { ...to.ball };
    const nx = (ball.x - cue.x) / (2 * R);
    const ny = (ball.y - cue.y) / (2 * R);
    const vn = cue.vx * nx + cue.vy * ny;
    const jn = ((1 + BALL_E) * vn) / 2;
    const full = Math.min(1, Math.max(0, vn / (Math.hypot(cue.vx, cue.vy) || 1)));
    cue.vx -= jn * nx;
    cue.vy -= jn * ny;
    ball.vx = jn * nx;
    ball.vy = jn * ny;
    out.object = free(ball, 26 + 48 * full);
    ev.rails = 0;
    out.white = free(cue, 38);
  } else {
    // Off the cushion.
    const nx = to.x <= R + 0.5 ? 1 : to.x >= W - R - 0.5 ? -1 : 0;
    const ny = nx ? 0 : to.y <= R + 0.5 ? 1 : -1;
    bounce(cue, nx, ny, ev);
    ev.rails = 0;
    out.white = free(cue, 60);
  }
  return out;
}
