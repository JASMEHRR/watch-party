// Land Grab, the rules: a round sheet of small squares, boats that leave a trail outside their own land, and land that
// grows by closing a loop. Runs on one screen in a room; the others get what changed. No page parts in here.

/** Squares across the whole sheet. */
export const SIZE = 180;
/** How far from the middle a boat can go. */
export const REACH = SIZE / 2 - 3;
export const STEP = 1 / 60;
export const SPEED = 13;
export const TURN = 5;
/** How close a boat has to come to a trail to cut it. */
const CUT = 0.95;
const TRAIL = 0.85;
const HOME = 4.2;
export const BACK_IN = 2.5;
export type Level = 'easy' | 'normal' | 'hard';
export type Dot = [number, number];

export interface Boat {
  x: number;
  y: number;
  /** Where it heads, and where its captain wants it to head. */
  a: number;
  want: number;
  alive: boolean;
  /** Outside its own land, with a trail behind it. */
  out: boolean;
  trail: Dot[];
  /** Squares it owns. */
  land: number;
  best: number;
  cuts: number;
  /** Seconds until it is back. */
  wait: number;
  bot: Bot | null;
}
interface Bot {
  level: Level;
  way: Dot[];
  next: number;
  look: number;
  /** Seconds until it feels like going after someone again. */
  calm: number;
}
export type News =
  /** Squares that now belong to someone: start, how many, start, how many, ... */
  | { t: 'land'; who: number; runs: number[]; got: number }
  /** Someone is out. Their squares go to boat `to`, or to nobody when it is -1. */
  | { t: 'out'; who: number; by: number; to: number; runs: number[] }
  | { t: 'in'; who: number; runs: number[] };

const at = (x: number, y: number) => Math.floor(y) * SIZE + Math.floor(x);
export const inside = (x: number, y: number): boolean => Math.hypot(x - SIZE / 2, y - SIZE / 2) < REACH + 1.5;
/** Squares on the sheet, for shares in percent. */
export const ALL = (() => {
  let n = 0;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (inside(x + 0.5, y + 0.5)) n++;
  return n;
})();
export const turnTo = (d: number): number => Math.atan2(Math.sin(d), Math.cos(d));
/** Sorted squares as start and length pairs. */
export function runsOf(cells: number[]): number[] {
  const out: number[] = [];
  for (const c of cells) {
    const n = out.length;
    if (n && out[n - 2] + out[n - 1] === c) out[n - 1]++;
    else out.push(c, 1);
  }
  return out;
}
export function eachRun(runs: number[], fn: (cell: number) => void): void {
  for (let i = 0; i + 1 < runs.length; i += 2) for (let c = runs[i]; c < runs[i] + runs[i + 1]; c++) fn(c);
}
/** How far a point is from a piece of a line. */
function off(px: number, py: number, a: Dot, b: Dot): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - a[0] - dx * t, py - a[1] - dy * t);
}

export class Land {
  /** Who owns each square: 0 nobody, else the boat's number plus one. */
  readonly grid = new Uint8Array(SIZE * SIZE);
  readonly boats: Boat[] = [];
  left: number;
  over = false;
  news: News[] = [];
  private readonly random: () => number;

  constructor(boats: (Level | null)[], seconds: number, random: () => number = Math.random) {
    this.random = random;
    this.left = seconds;
    boats.forEach((bot) => {
      this.boats.push({ x: SIZE / 2, y: SIZE / 2, a: 0, want: 0, alive: false, out: false, trail: [], land: 0, best: 0, cuts: 0, wait: 0, bot: bot && { level: bot, way: [], next: 0, look: 0, calm: 6 + random() * 10 } });
    });
    this.boats.forEach((_, i) => this.enter(i, boats.length));
  }

  /** Who steers it from now on: a computer of this level, or a person. */
  crew(who: number, level: Level | null): void {
    const b = this.boats[who];
    b.bot = level && { level, way: [], next: 0, look: 0, calm: 5 };
    b.want = b.a;
  }
  /** Puts a boat on the sheet with a bit of land, as far from the others as it can. */
  private enter(who: number, ring = 0): void {
    const b = this.boats[who];
    let best: Dot = [SIZE / 2, SIZE / 2];
    let most = -Infinity;
    for (let i = 0; i < 40; i++) {
      // Everyone starts in a ring, and comes back wherever there is room
      const turn = ring ? ((who + 0.5) / ring) * Math.PI * 2 : this.random() * Math.PI * 2;
      const r = ring ? REACH * 0.62 : Math.sqrt(this.random()) * (REACH - 8);
      const p: Dot = [SIZE / 2 + Math.cos(turn) * r, SIZE / 2 + Math.sin(turn) * r];
      let room = 60;
      for (const [j, o] of this.boats.entries()) {
        if (j === who || !o.alive) continue;
        room = Math.min(room, Math.hypot(o.x - p[0], o.y - p[1]));
        for (let k = 0; k < o.trail.length; k += 4) room = Math.min(room, Math.hypot(o.trail[k][0] - p[0], o.trail[k][1] - p[1]));
      }
      if (this.grid[at(p[0], p[1])]) room -= 25;
      if (room > most) {
        most = room;
        best = p;
      }
      if (ring) break;
    }
    const cells: number[] = [];
    for (let y = Math.floor(best[1] - HOME); y <= best[1] + HOME; y++)
      for (let x = Math.floor(best[0] - HOME); x <= best[0] + HOME; x++) if (Math.hypot(x + 0.5 - best[0], y + 0.5 - best[1]) < HOME && inside(x + 0.5, y + 0.5)) cells.push(y * SIZE + x);
    const a = Math.atan2(SIZE / 2 - best[1], SIZE / 2 - best[0]);
    Object.assign(b, { x: best[0], y: best[1], a, want: a, alive: true, out: false, trail: [], wait: 0 });
    if (b.bot) Object.assign(b.bot, { way: [], next: 0.2 + this.random(), look: 0 });
    this.take(who, cells);
    this.news.push({ t: 'in', who, runs: runsOf(cells) });
    this.swallowed(who);
  }
  private take(who: number, cells: number[]): void {
    for (const c of cells) {
      const was = this.grid[c];
      if (was) this.boats[was - 1].land--;
      this.grid[c] = who + 1;
    }
    const b = this.boats[who];
    b.land += cells.length;
    b.best = Math.max(b.best, b.land);
  }
  /** Someone took the last of another one's land. */
  private swallowed(by: number): void {
    this.boats.forEach((o, i) => i !== by && o.alive && o.land <= 0 && this.sink(i, by));
  }
  /** Whoever knocks a boat out gets all of its land. */
  private sink(who: number, by: number, gets = true): void {
    const b = this.boats[who];
    if (!b.alive) return;
    const to = gets && by !== who && this.boats[by]?.alive ? by : -1;
    const cells: number[] = [];
    for (let c = 0; c < this.grid.length; c++) if (this.grid[c] === who + 1) cells.push(c);
    if (to >= 0) this.take(to, cells);
    else for (const c of cells) this.grid[c] = 0;
    Object.assign(b, { alive: false, out: false, trail: [], land: 0, wait: BACK_IN });
    if (by !== who && by >= 0) this.boats[by].cuts++;
    this.news.push({ t: 'out', who, by, to, runs: runsOf(cells) });
  }
  /** The loop is closed: the trail and everything it goes round is theirs. */
  private close(who: number): void {
    const b = this.boats[who];
    const mine = who + 1;
    const now = new Uint8Array(SIZE * SIZE);
    for (let c = 0; c < now.length; c++) if (this.grid[c] === mine) now[c] = 1;
    const dots: Dot[] = [...b.trail, [b.x, b.y]];
    for (let i = 1; i < dots.length; i++) {
      const [p, q] = [dots[i - 1], dots[i]];
      const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.4) || 1;
      for (let k = 0; k <= n; k++) {
        const x = p[0] + ((q[0] - p[0]) * k) / n;
        const y = p[1] + ((q[1] - p[1]) * k) / n;
        for (const [dx, dy] of [[0, 0], [TRAIL, 0], [-TRAIL, 0], [0, TRAIL], [0, -TRAIL]]) if (inside(x + dx, y + dy)) now[at(x + dx, y + dy)] = 1;
      }
    }
    // Water comes in from the edge of the sheet; what it cannot reach is inside
    const stack = [0];
    now[0] = 2;
    while (stack.length) {
      const c = stack.pop()!;
      const x = c % SIZE;
      if (x > 0 && !now[c - 1]) (now[c - 1] = 2), stack.push(c - 1);
      if (x < SIZE - 1 && !now[c + 1]) (now[c + 1] = 2), stack.push(c + 1);
      if (c >= SIZE && !now[c - SIZE]) (now[c - SIZE] = 2), stack.push(c - SIZE);
      if (c < SIZE * (SIZE - 1) && !now[c + SIZE]) (now[c + SIZE] = 2), stack.push(c + SIZE);
    }
    const cells: number[] = [];
    for (let c = 0; c < now.length; c++) if (now[c] !== 2 && this.grid[c] !== mine && inside((c % SIZE) + 0.5, Math.floor(c / SIZE) + 0.5)) cells.push(c);
    b.out = false;
    b.trail = [];
    if (!cells.length) return;
    this.take(who, cells);
    this.news.push({ t: 'land', who, runs: runsOf(cells), got: cells.length });
    this.swallowed(who);
  }

  step(dt = STEP): void {
    if (this.over) return;
    this.left -= dt;
    if (this.left <= 0) {
      this.left = 0;
      this.over = true;
      return;
    }
    this.boats.forEach((b, i) => {
      if (!b.alive) {
        b.wait -= dt;
        if (b.wait <= 0) this.enter(i);
        return;
      }
      if (b.bot) this.steer(i, dt);
      const d = turnTo(b.want - b.a);
      b.a = turnTo(b.a + Math.max(-TURN * dt, Math.min(TURN * dt, d)));
      b.x += Math.cos(b.a) * SPEED * dt;
      b.y += Math.sin(b.a) * SPEED * dt;
      // Along the edge of the sheet it slides
      const r = Math.hypot(b.x - SIZE / 2, b.y - SIZE / 2);
      if (r > REACH) {
        b.x = SIZE / 2 + ((b.x - SIZE / 2) * REACH) / r;
        b.y = SIZE / 2 + ((b.y - SIZE / 2) * REACH) / r;
      }
      if (this.grid[at(b.x, b.y)] === i + 1) {
        if (b.out) this.close(i);
      } else {
        const last = b.trail[b.trail.length - 1];
        if (!b.out || Math.hypot(b.x - last[0], b.y - last[1]) > 0.7) b.trail.push([b.x, b.y]);
        b.out = true;
      }
    });
    // Who runs over whose trail. Both can happen in the same moment.
    const cut: [number, number][] = [];
    this.boats.forEach((b, i) => {
      if (!b.alive) return;
      this.boats.forEach((o, j) => {
        if (!o.out || !o.alive) return;
        // Not the bit right behind yourself
        const end = i === j ? o.trail.length - 5 : o.trail.length;
        for (let k = 1; k < end; k++)
          if (Math.abs(o.trail[k][0] - b.x) < 3 && Math.abs(o.trail[k][1] - b.y) < 3 && off(b.x, b.y, o.trail[k - 1], o.trail[k]) < CUT) {
            cut.push([j, i]);
            break;
          }
      });
    });
    // Two that cut each other at once both lose their land
    for (const [who, by] of cut) this.sink(who, by, !cut.some((c) => c[0] === by));
  }

  // ---------- The computer's boats ----------
  private steer(who: number, dt: number): void {
    const b = this.boats[who];
    const bot = b.bot!;
    const { reach, nerve, hunt, every, rest } = { easy: { reach: 12, nerve: 8, hunt: 0, every: 0.2, rest: 99 }, normal: { reach: 19, nerve: 15, hunt: 14, every: 0.12, rest: 22 }, hard: { reach: 27, nerve: 21, hunt: 24, every: 0.07, rest: 11 } }[bot.level];
    bot.next -= dt;
    bot.look -= dt;
    bot.calm -= dt;
    if (bot.look <= 0) {
      bot.look = every;
      // It goes after someone for three seconds at most, then minds its own land for a while
      const target = bot.calm < 0 ? this.prey(who, hunt) : null;
      if (bot.calm < -3) bot.calm = rest * (0.7 + this.random() * 0.8);
      if (target) bot.way = [target];
      else if (b.out && bot.way.length && this.danger(who) < nerve) bot.way = [];
    }
    while (bot.way.length && Math.hypot(bot.way[0][0] - b.x, bot.way[0][1] - b.y) < 2) bot.way.shift();
    if (!bot.way.length) {
      if (b.out) bot.way = [this.home(who)];
      else if (bot.next <= 0) {
        // Out, along, and home again
        const out = b.a + (this.random() - 0.5) * 2.4;
        const side = this.random() < 0.5 ? 1 : -1;
        const long = reach * (0.5 + this.random() * 0.8);
        const wide = reach * (0.4 + this.random() * 0.7);
        const start = this.edge(who, out);
        const p: Dot = [start[0] + Math.cos(out) * long, start[1] + Math.sin(out) * long];
        bot.way = [p, [p[0] + Math.cos(out + (side * Math.PI) / 2) * wide, p[1] + Math.sin(out + (side * Math.PI) / 2) * wide]].map((q) => this.keep(q as Dot));
        bot.next = 0.1 + this.random() * 0.5;
      }
    }
    const to = bot.way[0];
    const wish = to ? Math.atan2(to[1] - b.y, to[0] - b.x) : b.want;
    // The nearest direction that does not run into its own trail
    let pick = wish;
    if (b.out) {
      let free = -1;
      for (const d of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.8, -1.8, 2.2, -2.2, 2.7, -2.7]) {
        const far = this.clear(b, wish + d);
        if (far > free) {
          free = far;
          pick = wish + d;
        }
        if (far >= 7) break;
      }
    }
    b.want = pick;
  }
  private keep(p: Dot): Dot {
    const r = Math.hypot(p[0] - SIZE / 2, p[1] - SIZE / 2);
    const most = REACH - 2;
    return r > most ? [SIZE / 2 + ((p[0] - SIZE / 2) * most) / r, SIZE / 2 + ((p[1] - SIZE / 2) * most) / r] : p;
  }
  /** Where its land ends that way. */
  private edge(who: number, a: number): Dot {
    const b = this.boats[who];
    let [x, y] = [b.x, b.y];
    while (inside(x, y) && this.grid[at(x, y)] === who + 1) {
      x += Math.cos(a);
      y += Math.sin(a);
    }
    return [x, y];
  }
  /** Its nearest own square, a little further in so it really gets there. */
  private home(who: number): Dot {
    const b = this.boats[who];
    let best: Dot = [b.x, b.y];
    let near = Infinity;
    for (let c = 0; c < this.grid.length; c += 3) {
      if (this.grid[c] !== who + 1) continue;
      const x = (c % SIZE) + 0.5;
      const y = Math.floor(c / SIZE) + 0.5;
      const d = Math.hypot(x - b.x, y - b.y);
      if (d < near) {
        near = d;
        best = [x, y];
      }
    }
    return [best[0] + ((best[0] - b.x) / (near || 1)) * 2.5, best[1] + ((best[1] - b.y) / (near || 1)) * 2.5];
  }
  /** How far it can go that way before its own trail. */
  private clear(b: Boat, a: number): number {
    for (let s = 1.2; s <= 7; s += 0.8) {
      const x = b.x + Math.cos(a) * s;
      const y = b.y + Math.sin(a) * s;
      for (let k = 1; k < b.trail.length - 5; k++) if (Math.abs(b.trail[k][0] - x) < 1.5 && Math.abs(b.trail[k][1] - y) < 1.5) return s;
    }
    return 7;
  }
  /** How near someone else is to its trail. */
  private danger(who: number): number {
    const b = this.boats[who];
    let near = Infinity;
    this.boats.forEach((o, j) => {
      if (j === who || !o.alive) return;
      for (let k = 0; k < b.trail.length; k += 3) near = Math.min(near, Math.hypot(b.trail[k][0] - o.x, b.trail[k][1] - o.y));
    });
    return near;
  }
  /** A bit of someone's trail it can reach. */
  private prey(who: number, hunt: number): Dot | null {
    const b = this.boats[who];
    let best: Dot | null = null;
    let near = hunt;
    this.boats.forEach((o, j) => {
      if (j === who || !o.out) return;
      for (let k = 1; k < o.trail.length - 3; k += 3) {
        const d = Math.hypot(o.trail[k][0] - b.x, o.trail[k][1] - b.y);
        if (d < near) {
          near = d;
          best = o.trail[k];
        }
      }
    });
    return best;
  }
}
