// Glow Worms, the rules: a round dark field scattered with glowing dots, worms that grow by eating them, and a worm
// that runs its head into another one's body is out and turns into dots. Runs on one screen in a room; the others get
// where every head is and what was eaten. No page parts in here.

/** How far from the middle the field goes. */
export const R = 120;
export const STEP = 1 / 60;
export const SPEED = 7.5;
export const FAST = 15;
const TURN = 4.4;
/** How far apart the points along a body are. */
export const SPACE = 0.4;
export const START = 12;
/** Too short to go fast. */
const LEAN = 16;
/** Length used up by a second of going fast. */
const BURN = 2.4;
export const BACK_IN = 2.5;
const FOOD = 650;
export type Level = 'easy' | 'normal' | 'hard';
export type Dot = [number, number];

export interface Pellet {
  id: number;
  x: number;
  y: number;
  /** How much longer it makes you. */
  v: number;
  /** Which colour, for the picture only. */
  c: number;
}
export interface Worm {
  x: number;
  y: number;
  a: number;
  want: number;
  fast: boolean;
  /** Wants to go fast; it only does while long enough. */
  rush: boolean;
  alive: boolean;
  len: number;
  best: number;
  /** Behind the head, tail first, SPACE apart. */
  path: Dot[];
  /** Distance gone since the last point was put down. */
  gone: number;
  burnt: number;
  outs: number;
  wait: number;
  bot: Bot | null;
}
interface Bot {
  level: Level;
  think: number;
  /** Seconds until it feels like chasing someone again. */
  calm: number;
}
export type News =
  | { t: 'eat'; ids: number[] }
  /** New dots: id, x times 10, y times 10, value, colour, id, ... */
  | { t: 'add'; p: number[] }
  /** Someone is out. by: whose body they hit, or -1 for the edge. */
  | { t: 'out'; who: number; by: number }
  | { t: 'in'; who: number };

/** How thick a worm is, from its length. */
export const thick = (len: number): number => 0.62 + Math.sqrt(len) * 0.085;
export const turnTo = (d: number): number => Math.atan2(Math.sin(d), Math.cos(d));

/** Moves a head on by `d`, putting down body points as it goes. Shared with the screens that only show it. */
export function crawl(w: { x: number; y: number; a: number; path: Dot[]; gone: number; len: number }, d: number): void {
  const [cx, cy] = [Math.cos(w.a), Math.sin(w.a)];
  let left = d;
  while (w.gone + left >= SPACE) {
    const go = SPACE - w.gone;
    w.x += cx * go;
    w.y += cy * go;
    w.path.push([w.x, w.y]);
    left -= go;
    w.gone = 0;
  }
  w.x += cx * left;
  w.y += cy * left;
  w.gone += left;
  // Keep a little more than the body needs, and cut in big pieces so it stays quick
  const keep = Math.ceil(w.len / SPACE) + 6;
  if (w.path.length > keep + 60) w.path.splice(0, w.path.length - keep);
}

export class Field {
  readonly worms: Worm[] = [];
  readonly food = new Map<number, Pellet>();
  left: number;
  over = false;
  news: News[] = [];
  private nextId = 1;
  private eaten: number[] = [];
  private added: number[] = [];
  private readonly random: () => number;

  constructor(worms: (Level | null)[], seconds: number, random: () => number = Math.random) {
    this.random = random;
    this.left = seconds;
    worms.forEach((bot) => this.worms.push({ x: 0, y: 0, a: 0, want: 0, fast: false, rush: false, alive: false, len: START, best: START, path: [], gone: 0, burnt: 0, outs: 0, wait: 0, bot: bot && { level: bot, think: 0, calm: 6 } }));
    for (let i = 0; i < FOOD; i++) this.drop(...this.spot(R - 3), 1 + Math.floor(random() * 2));
    this.flush();
    this.news = [];
    this.worms.forEach((_, i) => this.enter(i, worms.length));
    this.news = [];
  }

  /** Who steers it from now on: a computer of this level, or a person. */
  crew(who: number, level: Level | null): void {
    const w = this.worms[who];
    w.bot = level && { level, think: 0, calm: 5 };
    w.want = w.a;
    w.rush = false;
  }
  private spot(r: number): Dot {
    const a = this.random() * Math.PI * 2;
    const d = Math.sqrt(this.random()) * r;
    return [Math.cos(a) * d, Math.sin(a) * d];
  }
  private drop(x: number, y: number, v: number, c = Math.floor(this.random() * 8)): void {
    const id = this.nextId++;
    this.food.set(id, { id, x, y, v, c });
    this.added.push(id, Math.round(x * 10), Math.round(y * 10), v, c);
  }
  private flush(): void {
    if (this.eaten.length) this.news.push({ t: 'eat', ids: this.eaten });
    if (this.added.length) this.news.push({ t: 'add', p: this.added });
    this.eaten = [];
    this.added = [];
  }
  /** Puts a worm on the field, as far from the others as it can find. */
  private enter(who: number, ring = 0): void {
    const w = this.worms[who];
    let best: Dot = [0, 0];
    let most = -Infinity;
    for (let i = 0; i < (ring ? 1 : 30); i++) {
      const turn = ((who + 0.5) / Math.max(1, ring)) * Math.PI * 2;
      const p: Dot = ring ? [Math.cos(turn) * R * 0.55, Math.sin(turn) * R * 0.55] : this.spot(R - 25);
      let room = 80;
      for (const [j, o] of this.worms.entries()) {
        if (j === who || !o.alive) continue;
        room = Math.min(room, Math.hypot(o.x - p[0], o.y - p[1]));
        for (let k = 0; k < o.path.length; k += 8) room = Math.min(room, Math.hypot(o.path[k][0] - p[0], o.path[k][1] - p[1]));
      }
      if (room > most) {
        most = room;
        best = p;
      }
    }
    const a = Math.atan2(-best[1], -best[0]) + (this.random() - 0.5);
    const path: Dot[] = [];
    for (let d = START + 1; d > 0; d -= SPACE) path.push([best[0] - Math.cos(a) * d, best[1] - Math.sin(a) * d]);
    Object.assign(w, { x: best[0], y: best[1], a, want: a, fast: false, rush: false, alive: true, len: START, path, gone: 0, burnt: 0, wait: 0 });
    w.best = Math.max(w.best, START);
    this.news.push({ t: 'in', who });
  }
  /** Out: the body turns into dots where it lay. */
  private out(who: number, by: number): void {
    const w = this.worms[who];
    if (!w.alive) return;
    const pts = this.body(w, 1.1);
    let worth = w.len * 0.62;
    const r = thick(w.len);
    for (let i = 0; i < pts.length && worth > 0; i += 1 + Math.floor(pts.length / 90)) {
      const v = Math.min(worth, 2 + Math.floor(this.random() * 3));
      worth -= v;
      const [x, y] = pts[i];
      this.drop(x + (this.random() - 0.5) * r * 1.6, y + (this.random() - 0.5) * r * 1.6, Math.max(1, Math.round(v)), who % 8);
    }
    Object.assign(w, { alive: false, fast: false, rush: false, path: [], wait: BACK_IN });
    if (by >= 0 && by !== who) this.worms[by].outs++;
    this.news.push({ t: 'out', who, by });
  }
  /** Points along a body from the head back, `step` apart, as long as the worm is. */
  body(w: Worm, step: number): Dot[] {
    const out: Dot[] = [];
    let [px, py] = [w.x, w.y];
    let have = 0;
    let next = 0;
    for (let i = w.path.length - 1; i >= 0 && have < w.len; i--) {
      const [qx, qy] = w.path[i];
      const seg = Math.hypot(qx - px, qy - py);
      while (next <= have + seg && next <= w.len) {
        const f = seg ? (next - have) / seg : 0;
        out.push([px + (qx - px) * f, py + (qy - py) * f]);
        next += step;
      }
      have += seg;
      [px, py] = [qx, qy];
    }
    return out;
  }

  step(): void {
    if (this.over) return;
    const dt = STEP;
    this.left = Math.max(0, this.left - dt);
    for (const [i, w] of this.worms.entries()) {
      if (!w.alive) {
        w.wait -= dt;
        if (w.wait <= 0 && this.left > 0.5) this.enter(i);
        continue;
      }
      if (w.bot) this.steer(i, w, dt);
      const big = 1 + w.len / 260;
      w.a += Math.max(-(TURN / big) * dt, Math.min((TURN / big) * dt, turnTo(w.want - w.a)));
      w.a = turnTo(w.a);
      w.fast = w.rush && w.len > LEAN;
      if (w.fast) {
        w.len -= BURN * dt;
        w.burnt += BURN * dt;
        // What is burnt falls behind as dots, most of it
        if (w.burnt >= 1.6 && w.path.length > 4) {
          w.burnt -= 1.6;
          const [x, y] = w.path[Math.max(0, w.path.length - Math.ceil(w.len / SPACE))] ?? [w.x, w.y];
          this.drop(x, y, 1, i % 8);
        }
      }
      crawl(w, (w.fast ? FAST : SPEED) * dt);
    }
    // Eating: anything near a head, a little ahead of it too
    for (const w of this.worms) {
      if (!w.alive) continue;
      const reach = thick(w.len) + 1.3;
      const hx = w.x + Math.cos(w.a) * 0.6;
      const hy = w.y + Math.sin(w.a) * 0.6;
      for (const p of this.food.values()) {
        if (Math.abs(p.x - hx) > reach || Math.abs(p.y - hy) > reach || (p.x - hx) ** 2 + (p.y - hy) ** 2 > reach * reach) continue;
        this.food.delete(p.id);
        this.eaten.push(p.id);
        w.len += p.v * 0.7;
        w.best = Math.max(w.best, w.len);
      }
    }
    // Running into the edge, or into someone else's body
    const bodies = this.worms.map((w) => (w.alive ? this.body(w, 0.7) : []));
    const boxes = bodies.map((b) => box(b));
    for (const [i, w] of this.worms.entries()) {
      if (!w.alive) continue;
      const r = thick(w.len);
      if (Math.hypot(w.x, w.y) + r * 0.5 > R) {
        this.out(i, -1);
        continue;
      }
      for (const [j, o] of this.worms.entries()) {
        if (j === i || !bodies[j].length) continue;
        const ro = thick(o.len);
        const [x0, y0, x1, y1] = boxes[j];
        if (w.x < x0 - ro - r || w.x > x1 + ro + r || w.y < y0 - ro - r || w.y > y1 + ro + r) continue;
        const hit = (r * 0.55 + ro) ** 2;
        if (bodies[j].some(([x, y]) => (x - w.x) ** 2 + (y - w.y) ** 2 < hit)) {
          this.out(i, j);
          break;
        }
      }
    }
    // The field fills up again slowly
    if (this.food.size < FOOD && this.random() < 0.5) this.drop(...this.spot(R - 3), 1 + Math.floor(this.random() * 2));
    this.flush();
    if (this.left <= 0) this.over = true;
  }

  /** The computer at the wheel: food it can see, away from bodies, and now and then a cut in front of someone. */
  private steer(i: number, w: Worm, dt: number): void {
    const b = w.bot!;
    b.calm -= dt;
    b.think -= dt;
    if (b.think > 0) return;
    const hard = b.level === 'hard';
    b.think = b.level === 'easy' ? 0.32 : hard ? 0.09 : 0.17;
    const r = thick(w.len);
    const look = (b.level === 'easy' ? 5 : hard ? 11 : 8) + r * 2;
    // Where it wants to go
    let goal = w.a;
    let bestFood = 0;
    for (const p of this.food.values()) {
      const d = Math.hypot(p.x - w.x, p.y - w.y);
      if (d > 34) continue;
      const turn = Math.abs(turnTo(Math.atan2(p.y - w.y, p.x - w.x) - w.a));
      const worth = (p.v + 0.4) / (d + 3 + turn * 6);
      if (worth > bestFood) {
        bestFood = worth;
        goal = Math.atan2(p.y - w.y, p.x - w.x);
      }
    }
    w.rush = false;
    if (b.level !== 'easy' && b.calm <= 0 && w.len > 40) {
      // Cut in front of a smaller worm close by
      for (const [j, o] of this.worms.entries()) {
        if (j === i || !o.alive || o.len > w.len * (hard ? 1.4 : 0.9)) continue;
        const d = Math.hypot(o.x - w.x, o.y - w.y);
        if (d > (hard ? 24 : 16)) continue;
        const ax = o.x + Math.cos(o.a) * (6 + d * 0.4);
        const ay = o.y + Math.sin(o.a) * (6 + d * 0.4);
        goal = Math.atan2(ay - w.y, ax - w.x);
        w.rush = hard || d < 9;
        if (this.random() < 0.02) b.calm = 4 + this.random() * 6;
        break;
      }
    }
    // Away from walls and bodies: try the goal first, then turns either side
    const danger = (a: number): number => {
      let worst = 0;
      for (const d of [look * 0.35, look * 0.7, look]) {
        const x = w.x + Math.cos(a) * d;
        const y = w.y + Math.sin(a) * d;
        if (Math.hypot(x, y) > R - r - 1.5) worst = Math.max(worst, look - d + 1);
        for (const [j, o] of this.worms.entries()) {
          if (j === i || !o.alive) continue;
          const room = thick(o.len) + r + 0.8;
          if (Math.abs(o.x - x) > o.len + room || Math.abs(o.y - y) > o.len + room) continue;
          for (let k = o.path.length - 1, gone = 0; k >= 0 && gone < o.len; k -= 3, gone += SPACE * 3) {
            const [px, py] = o.path[k];
            if ((px - x) ** 2 + (py - y) ** 2 < room * room) {
              worst = Math.max(worst, look - d + 1);
              break;
            }
          }
        }
      }
      return worst;
    };
    const tries = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2.1, -2.1, 2.9];
    let pick = goal;
    let least = Infinity;
    for (const t of tries) {
      const a = goal + t;
      const d = danger(a) * 10 + Math.abs(t);
      if (d < least) {
        least = d;
        pick = a;
      }
      if (d === Math.abs(t)) break;
    }
    if (least >= 10) w.rush = false;
    if (b.level === 'easy') pick += (this.random() - 0.5) * 0.5;
    w.want = turnTo(pick);
  }
}

function box(pts: Dot[]): [number, number, number, number] {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}
