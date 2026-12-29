// Car racing seen from above: tracks, how a car drives, laps and places, and the computer's drivers. No drawing here.
// Everyone in a room drives their own car on their own screen; cars pass through each other, so nobody can be pushed off.

export type Point = [number, number];
export interface TrackLook {
  id: string;
  name: string;
  about: string;
  /** Corner points of the middle line, in order. The line runs smoothly through them. */
  points: Point[];
  width: number;
  /** How well the tyres hold here. */
  grip: number;
  ground: string;
  patch: string;
  road: string;
  kerb: string;
  kind: 'coast' | 'desert' | 'snow' | 'city';
}
export const TRACKS: TrackLook[] = [
  { id: 'bay', name: 'Harbour Loop', about: 'Wide and quick. A good first track.', width: 170, grip: 1, ground: '#3f8f5f', patch: '#4a9d69', road: '#4a5058', kerb: '#e9574a', kind: 'coast',
    points: [[500, 1500], [500, 800], [800, 420], [1400, 420], [1800, 700], [2300, 620], [2800, 420], [3300, 720], [3300, 1300], [2900, 1650], [2200, 1500], [1700, 1750], [1100, 1950], [650, 1900]] },
  { id: 'dune', name: 'Dune Run', about: 'Long bends over soft sand.', width: 155, grip: 0.92, ground: '#d8a863', patch: '#e2b674', road: '#6b5a4a', kerb: '#f4ead8', kind: 'desert',
    points: [[600, 1300], [420, 800], [750, 400], [1300, 560], [1500, 1000], [1950, 1150], [2300, 800], [2250, 420], [2750, 300], [3350, 560], [3400, 1150], [2950, 1450], [2900, 1900], [2300, 2050], [1700, 1750], [1100, 1950], [700, 1750]] },
  { id: 'ice', name: 'Frost Pass', about: 'Slippery. Slow in, early on the gas.', width: 165, grip: 0.7, ground: '#dfeaf2', patch: '#cfdfeb', road: '#8296a8', kerb: '#3f86c4', kind: 'snow',
    points: [[500, 1200], [600, 600], [1100, 380], [1700, 560], [2000, 950], [2500, 950], [2800, 500], [3300, 560], [3450, 1100], [3200, 1700], [2600, 1900], [2000, 1600], [1500, 1850], [900, 1900]] },
  { id: 'city', name: 'Night City', about: 'Tight corners between the lights.', width: 140, grip: 1.05, ground: '#1b2236', patch: '#232c45', road: '#3a4157', kerb: '#ffd15c', kind: 'city',
    points: [[500, 1600], [500, 900], [560, 480], [1000, 420], [1250, 760], [1250, 1150], [1600, 1350], [1950, 1100], [1950, 600], [2300, 380], [2900, 420], [3050, 800], [2750, 1120], [2800, 1450], [3250, 1600], [3200, 2000], [2600, 2050], [1900, 1950], [1200, 2050], [650, 2000]] },
];
export const LAPS = 3;
/** Steps a second the driving is worked out at, whatever the screen does. */
export const STEP = 1 / 120;

/** The middle line as many short pieces of equal length. */
export class Track {
  readonly line: Point[] = [];
  /** Direction of the road at each point. */
  readonly dir: number[] = [];
  /** How fast each point can be taken. */
  readonly pace: number[] = [];
  readonly length: number;
  readonly look: TrackLook;
  static readonly PIECE = 12;

  constructor(look: TrackLook) {
    this.look = look;
    const p = look.points;
    const n = p.length;
    const rough: Point[] = [];
    for (let i = 0; i < n; i++) {
      const [a, b, c, d] = [p[(i + n - 1) % n], p[i], p[(i + 1) % n], p[(i + 2) % n]];
      for (let k = 0; k < 60; k++) {
        const t = k / 60;
        const mix = (q: 0 | 1) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3);
        rough.push([mix(0), mix(1)]);
      }
    }
    let all = 0;
    for (let i = 0; i < rough.length; i++) all += dist(rough[i], rough[(i + 1) % rough.length]);
    const count = Math.round(all / Track.PIECE);
    const step = all / count;
    let gone = 0;
    for (let i = 0; i < rough.length && this.line.length < count; i++) {
      const a = rough[i];
      const b = rough[(i + 1) % rough.length];
      const d = dist(a, b);
      while (this.line.length < count && this.line.length * step <= gone + d) {
        const t = (this.line.length * step - gone) / d;
        this.line.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      gone += d;
    }
    this.length = this.line.length;
    for (let i = 0; i < this.length; i++) {
      const a = this.at(i - 1);
      const b = this.at(i + 1);
      this.dir.push(Math.atan2(b[1] - a[1], b[0] - a[0]));
    }
    // The bend over the next stretch sets the pace; braking points follow backwards from it
    const bend = this.dir.map((_, i) => Math.abs(turn(this.dir[(i + 7) % this.length] - this.dir[(i + this.length - 7) % this.length])) / (14 * step));
    for (const b of bend) this.pace.push(Math.min(CAR.top, Math.sqrt((CAR.hold * look.grip * 0.82) / Math.max(b, 1e-5))));
    for (let round = 0; round < 2; round++)
      for (let i = this.length - 1; i >= 0; i--) this.pace[i] = Math.min(this.pace[i], Math.sqrt(this.pace[(i + 1) % this.length] ** 2 + 2 * 420 * look.grip * step));
  }
  at(i: number): Point {
    const n = this.line.length;
    return this.line[((Math.round(i) % n) + n) % n];
  }
  /** The nearest point of the middle line, looking around where the car last was. */
  near(x: number, y: number, last: number, reach = 30): { i: number; off: number } {
    let best = Infinity;
    let i = last;
    for (let k = -reach; k <= reach; k++) {
      const j = (last + k + this.length) % this.length;
      const d = (this.line[j][0] - x) ** 2 + (this.line[j][1] - y) ** 2;
      if (d < best) {
        best = d;
        i = j;
      }
    }
    return { i, off: Math.sqrt(best) };
  }
}
const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** An angle between minus half a turn and half a turn. */
export const turn = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

const CAR = { top: 620, gas: 330, brake: 640, back: 150, hold: 900, steer: 2.9 };

export interface Pedals {
  /** -1 full brake to 1 full gas. */
  gas: number;
  /** -1 left to 1 right. */
  steer: number;
}
export class Car {
  x = 0;
  y = 0;
  /** Where the nose points. */
  a = 0;
  vx = 0;
  vy = 0;
  /** Nearest piece of the middle line, and how far from it. */
  spot = 0;
  off = 0;
  /** Pieces driven since the start line, backwards counts down. */
  way = 0;
  lap = 0;
  time = 0;
  lapStart = 0;
  best = 0;
  /** The time it finished in, or 0. */
  done = 0;
  slide = 0;
  private wheel = 0;
  readonly track: Track;

  constructor(track: Track, place = 0) {
    this.track = track;
    const back = 5 + place * 5;
    this.spot = (track.length - back) % track.length;
    this.way = -back;
    const [x, y] = track.at(this.spot);
    this.a = track.dir[this.spot];
    const side = (place % 2 ? 1 : -1) * track.look.width * 0.2;
    this.x = x - Math.sin(this.a) * side;
    this.y = y + Math.cos(this.a) * side;
    this.off = Math.abs(side);
  }
  get speed(): number {
    return Math.hypot(this.vx, this.vy);
  }
  get onGrass(): boolean {
    return this.off > this.track.look.width / 2 + 6;
  }
  /** One small step. Returns true when a lap was finished. */
  step(p: Pedals, dt = STEP): boolean {
    this.time += dt;
    const gas = Math.max(-1, Math.min(1, p.gas || 0));
    const want = Math.max(-1, Math.min(1, p.steer || 0));
    this.wheel += (want - this.wheel) * Math.min(1, dt * 11);
    const grip = this.track.look.grip * (this.onGrass ? 0.62 : 1);
    const rolling = this.vx * Math.cos(this.a) + this.vy * Math.sin(this.a);
    // Steering needs speed, and gets calmer the faster it goes
    const bite = Math.min(1, Math.abs(rolling) / 110) * (1 - 0.42 * Math.min(1, Math.abs(rolling) / CAR.top));
    this.a += this.wheel * CAR.steer * bite * Math.sign(rolling || 1) * dt;
    // The nose has turned, the car still goes where it went: that difference is what the tyres have to hold
    const c = Math.cos(this.a);
    const s = Math.sin(this.a);
    let ahead = this.vx * c + this.vy * s;
    let across = -this.vx * s + this.vy * c;
    if (gas > 0) ahead += CAR.gas * gas * (1 - Math.max(0, ahead) / (CAR.top * (this.onGrass ? 0.42 : 1.06))) * (0.55 + 0.45 * grip) * dt * (ahead < 200 ? 1.5 : 1);
    else if (gas < 0) ahead = ahead > 4 ? Math.max(0, ahead + CAR.brake * gas * grip * dt) : Math.max(-CAR.back, ahead - CAR.back * -gas * dt * 2);
    ahead -= ahead * (this.onGrass ? 0.95 : 0.12) * dt + Math.sign(ahead) * Math.min(Math.abs(ahead), 12 * dt);
    // The tyres pull the car straight again; what is too much for them becomes a slide
    const pull = CAR.hold * grip * dt;
    const fix = Math.max(-pull, Math.min(pull, across * Math.min(1, 9 * dt)));
    across -= fix;
    this.slide = Math.abs(across);
    this.vx = ahead * c - across * s;
    this.vy = ahead * s + across * c;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const { i, off } = this.track.near(this.x, this.y, this.spot);
    this.way += turn(((i - this.spot) / this.track.length) * Math.PI * 2) * (this.track.length / (Math.PI * 2));
    this.way = Math.round(this.way);
    this.spot = i;
    this.off = off;
    // Too far out: put back on the road, standing
    if (off > this.track.look.width * 1.9) this.rescue();
    const laps = Math.floor(this.way / this.track.length);
    if (laps <= this.lap) return false;
    this.lap = laps;
    const took = this.time - this.lapStart;
    this.lapStart = this.time;
    if (!this.best || took < this.best) this.best = took;
    if (laps >= LAPS && !this.done) this.done = this.time;
    return true;
  }
  rescue(): void {
    const [x, y] = this.track.at(this.spot);
    this.x = x;
    this.y = y;
    this.a = this.track.dir[this.spot];
    this.vx = this.vy = 0;
    this.off = 0;
  }
}

export type Level = 'easy' | 'normal' | 'hard';
const PACE: Record<Level, number> = { easy: 0.72, normal: 0.86, hard: 0.98 };
/** A computer driver: looks ahead on the middle line and slows for the bends. */
export class Driver {
  private readonly lane: number;
  private readonly pace: number;
  constructor(level: Level, n: number) {
    this.pace = PACE[level] - n * 0.018;
    this.lane = [0.12, -0.2, 0.24, -0.08][n % 4];
  }
  drive(c: Car): Pedals {
    const t = c.track;
    const v = c.speed;
    const ahead = c.spot + 7 + Math.round(v / 34);
    const [x, y] = t.at(ahead);
    const dir = t.dir[((ahead % t.length) + t.length) % t.length];
    const side = t.look.width * this.lane;
    const to = Math.atan2(y + Math.cos(dir) * side - c.y, x - Math.sin(dir) * side - c.x);
    const steer = Math.max(-1, Math.min(1, turn(to - c.a) * 3.4));
    const pace = t.pace[(c.spot + Math.round(v / 60)) % t.length] * this.pace;
    return { steer, gas: v < pace ? 1 : v > pace * 1.08 ? -0.8 : 0.1 };
  }
}
/** Whoever is done comes first, by time; then whoever got further. */
export function places<T extends { done: number; way: number }>(list: T[]): T[] {
  return [...list].sort((a, b) => (a.done && b.done ? a.done - b.done : a.done ? -1 : b.done ? 1 : b.way - a.way));
}
export const clock = (s: number): string => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
