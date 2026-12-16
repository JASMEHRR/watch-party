// Hand figure: a glowing gold wire shape floats above your hand. How many fingers the first hand holds up picks the
// shape; the second hand resizes, spins and rolls it. Moving or spinning it leaves a dense trail of fine gold lines.
// Built from the description of the "Hand Figure" idea (github.com/Ramazanm1nd3R/hands-detect-figer-motion) and the
// look of its demo reel; that project has no licence, so no code is taken from it. Drawn with plain canvas lines.

export type Pt3 = { x: number; y: number; z?: number };
type V3 = [number, number, number];
interface Shape {
  v: V3[];
  e: Array<[number, number]>;
}

export const FIGURE_SHAPES = ['cylinder', 'line', 'frame', 'triangle prism', 'cube', 'pentagon prism'] as const;

/** What the figure does, for whoever plays sounds for it. */
export interface FigureSounds {
  appear(): void;
  shape(n: number): void;
  flick(speed: number): void;
  /** Called every frame: spin speed (radians a second), current size, and +1 growing, -1 shrinking, 0 still. */
  motion(spin: number, scale: number, grow: number): void;
  leave(): void;
}

/** A ring of n points at height y, radius r. */
const ring = (n: number, y: number, r = 1, turn = -Math.PI / 2): V3[] =>
  Array.from({ length: n }, (_, i) => [Math.cos(turn + (i / n) * Math.PI * 2) * r, y, Math.sin(turn + (i / n) * Math.PI * 2) * r] as V3);

/** A prism: two rings joined edge to edge and top to bottom (`sides` side lines). */
function prism(n: number, sides = n): Shape {
  const v = [...ring(n, -0.8), ...ring(n, 0.8)];
  const e: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    e.push([i, (i + 1) % n], [n + i, n + ((i + 1) % n)]);
    if (i % Math.max(1, Math.round(n / sides)) === 0) e.push([i, n + i]);
  }
  return { v, e };
}

const SHAPES: Shape[] = [
  prism(28, 7),
  { v: [[0, -1.1, 0], [0, 1.1, 0]], e: [[0, 1]] },
  { v: [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]], e: [[0, 1], [1, 2], [2, 3], [3, 0]] },
  prism(3),
  (() => {
    const v: V3[] = [];
    for (const x of [-0.85, 0.85]) for (const y of [-0.85, 0.85]) for (const z of [-0.85, 0.85]) v.push([x, y, z]);
    const e: Array<[number, number]> = [];
    for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) if ([0, 1, 2].filter((k) => v[a][k] !== v[b][k]).length === 1) e.push([a, b]);
    return { v, e };
  })(),
  prism(5),
];

/** A shade of gold for each shape (red, green, blue), from pale champagne to rose gold. */
const GOLDS: V3[] = [
  [255, 236, 190],
  [255, 214, 102],
  [255, 196, 64],
  [255, 225, 90],
  [255, 170, 60],
  [255, 160, 120],
];

/** The bones of a hand, as pairs of landmark numbers. */
const BONES: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

const dist = (a: Pt3, b: Pt3): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Fingers held up: each finger whose tip reaches well past its middle joint, and the thumb when it sticks out. */
export function fingersUp(h: Pt3[]): number {
  let n = 0;
  for (const [pip, tip] of [[6, 8], [10, 12], [14, 16], [18, 20]]) if (dist(h[0], h[tip]) > dist(h[0], h[pip]) * 1.18) n++;
  // Thumb: its tip far from the index knuckle compared with the hand's size.
  if (dist(h[4], h[5]) > dist(h[0], h[9]) * 0.62 && dist(h[4], h[17]) > dist(h[3], h[17]) * 1.05) n++;
  return n;
}

/** How open a hand is, 0 (fist or pinch) to 1 (wide open). */
function openness(h: Pt3[]): number {
  const size = dist(h[0], h[9]) || 1e-3;
  const spread = [8, 12, 16, 20].reduce((s, t) => s + dist(h[0], h[t]), 0) / 4 / size;
  const pinch = dist(h[4], h[8]) / size;
  return Math.max(0, Math.min(1, Math.min((spread - 1.05) / 0.75, pinch / 0.6)));
}

export interface FigureState {
  shape: number;
  x: number;
  y: number;
  scale: number;
  spin: number;
  roll: number;
  seen: boolean;
}

/** Tunable feel, all in plain units. */
const CFG = {
  /** Follow spring: stiffness and damping (springy, a little overshoot). */
  stiffness: 70,
  damping: 11,
  /** How far above the palm it floats, in hand sizes. */
  hover: 1.9,
  /** Size range and how fast an open or closed second hand changes it, per second. */
  minScale: 0.35,
  maxScale: 4,
  scaleRate: 1.4,
  /** A fingertip moving faster than this (screen widths per second) counts as a flick. */
  flick: 1.1,
  /** Spin left after a flick keeps going, losing this share every second. */
  friction: 0.55,
  idleSpin: 0.5,
  /** A new finger count has to hold this long before the shape changes. */
  settleMs: 180,
  /** The trail: this many earlier poses, kept this long. */
  trail: 16,
  trailMs: 420,
};

interface Pose {
  t: number;
  x: number;
  y: number;
  scale: number;
  angle: number;
  roll: number;
  shape: number;
}
interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  life: number;
}

export class HandFigure {
  /** Sounds to play, if any (the page sets this). */
  sound: FigureSounds | null = null;
  private x = 0.5;
  private y = 0.4;
  private vx = 0;
  private vy = 0;
  private tx = 0.5;
  private ty = 0.4;
  private size = 0.12;
  private scale = 1;
  private angle = 0;
  private spinV = 0;
  private roll = 0;
  private rollTarget = 0;
  private shape = 4;
  private pending = 4;
  private pendingSince = 0;
  private prevShape = -1;
  private morphAt = 0;
  private lastSeen = 0;
  private gone = true;
  private lastTip: { x: number; t: number } | null = null;
  private last = 0;
  private open = -1;
  private colour: V3 = [...GOLDS[4]];
  private poses: Pose[] = [];
  private sparks: Spark[] = [];
  /** The hands last seen, 0 to 1 across the picture, for the faint gold bones. */
  private seenHands: Pt3[][] = [];

  /** The hands seen in one look: points 0 to 1 across the picture, first hand leads. */
  hands(hands: ReadonlyArray<ReadonlyArray<Pt3>>, aspect: number, now: number): void {
    const raw = hands.filter((h) => h.length >= 21);
    this.seenHands = raw.map((h) => h.map((p) => ({ x: p.x, y: p.y })));
    const hs = raw.map((h) => h.map((p) => ({ x: p.x * aspect, y: p.y, z: p.z })));
    if (!hs.length) return;
    const lead = hs[0];
    if (this.gone) {
      this.gone = false;
      this.sound?.appear();
    }
    this.lastSeen = now;
    const size = dist(lead[0], lead[9]);
    this.size += (size - this.size) * 0.3;
    const palm = lead[9];
    const upx = lead[9].x - lead[0].x;
    const upy = lead[9].y - lead[0].y;
    const len = Math.hypot(upx, upy) || 1;
    this.tx = (palm.x + (upx / len) * size * CFG.hover) / aspect;
    this.ty = palm.y + (upy / len) * size * CFG.hover;
    const count = fingersUp(lead);
    if (count !== this.pending) {
      this.pending = count;
      this.pendingSince = now;
    } else if (count !== this.shape && now - this.pendingSince >= CFG.settleMs) {
      this.prevShape = this.shape;
      this.shape = count;
      this.morphAt = now;
      this.burst(now);
      this.sound?.shape(count);
    }
    const tool = hs[1];
    if (!tool) {
      this.open = -1;
      this.lastTip = null;
      return;
    }
    this.open = openness(tool);
    // Flick: the tool hand's index tip moving fast sideways adds spin in that direction.
    const tip = { x: tool[8].x / aspect, t: now };
    if (this.lastTip && now > this.lastTip.t) {
      const speed = (tip.x - this.lastTip.x) / ((now - this.lastTip.t) / 1000);
      if (Math.abs(speed) > CFG.flick) {
        this.spinV += speed * 2.2;
        this.sound?.flick(Math.abs(speed));
      }
      this.spinV = Math.max(-18, Math.min(18, this.spinV));
    }
    this.lastTip = tip;
    // Twist: the line across the tool hand's knuckles sets the roll.
    this.rollTarget = Math.atan2(tool[17].y - tool[5].y, tool[17].x - tool[5].x);
    if (this.rollTarget > Math.PI / 2) this.rollTarget -= Math.PI;
    if (this.rollTarget < -Math.PI / 2) this.rollTarget += Math.PI;
  }

  /** Moves everything on to `now`. */
  step(now: number): void {
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
    this.last = now;
    if (!dt) return;
    const ax = CFG.stiffness * (this.tx - this.x) - CFG.damping * this.vx;
    const ay = CFG.stiffness * (this.ty - this.y) - CFG.damping * this.vy;
    this.vx += ax * dt;
    this.vy += ay * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    let push = 0;
    if (this.open >= 0) {
      // Open hand grows it, a closed hand or a pinch shrinks it, in between holds.
      push = this.open > 0.65 ? 1 : this.open < 0.3 ? -1 : 0;
      const next = Math.max(CFG.minScale, Math.min(CFG.maxScale, this.scale * Math.exp(push * CFG.scaleRate * dt)));
      if (next === this.scale) push = 0;
      this.scale = next;
    }
    this.spinV *= Math.exp(-CFG.friction * dt * 3);
    if (this.lastSeen && !this.gone) this.sound?.motion(CFG.idleSpin + this.spinV, this.scale, push);
    this.angle += (CFG.idleSpin + this.spinV) * dt;
    this.roll += (this.rollTarget - this.roll) * Math.min(1, dt * 8);
    // The colour slides to the new shape's shade of gold.
    const goal = GOLDS[this.shape];
    const k = 1 - Math.exp(-8 * dt);
    for (let i = 0; i < 3; i++) this.colour[i] += (goal[i] - this.colour[i]) * k;
    // Remember this pose for the trail.
    this.poses.push({ t: now, x: this.x, y: this.y, scale: this.scale, angle: this.angle, roll: this.roll, shape: this.shape });
    while (this.poses.length > CFG.trail || (this.poses.length && now - this.poses[0].t > CFG.trailMs)) this.poses.shift();
  }

  get state(): FigureState {
    return { shape: this.shape, x: this.x, y: this.y, scale: this.scale, spin: this.spinV, roll: this.roll, seen: this.lastSeen > 0 };
  }

  /** Draws the figure (only once a hand has been seen, and fading out a second after the hand leaves). */
  draw(ctx: CanvasRenderingContext2D, W: number, H: number, now: number): void {
    this.step(now);
    if (!this.lastSeen) return;
    const away = now - this.lastSeen;
    if (away > 600 && !this.gone) {
      this.gone = true;
      this.sound?.leave();
    }
    const alpha = away < 600 ? 1 : Math.max(0, 1 - (away - 600) / 600);
    if (alpha <= 0 && !this.sparks.length) return;
    const [r, g, b] = this.colour.map(Math.round);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (alpha > 0) {
      this.drawBones(ctx, W, H, alpha, r, g, b);
      // The trail: earlier poses as fine lines, oldest faintest. Spinning fast spreads them into string art.
      const n = this.poses.length;
      for (let i = 0; i < n - 1; i++) {
        const p = this.poses[i];
        const age = (now - p.t) / CFG.trailMs;
        const a = alpha * 0.32 * (1 - age) * ((i + 1) / n);
        if (a <= 0.01) continue;
        ctx.beginPath();
        this.trace(ctx, SHAPES[p.shape], p, W, H, 1);
        ctx.strokeStyle = `rgba(${r},${g},${b},${a})`;
        ctx.lineWidth = Math.max(1, this.radius(H, p.scale) * 0.012);
        ctx.stroke();
      }
      const pose: Pose = { t: now, x: this.x, y: this.y, scale: this.scale, angle: this.angle, roll: this.roll, shape: this.shape };
      const morph = Math.min(1, (now - this.morphAt) / 260);
      if (this.prevShape >= 0 && morph < 1) this.glowShape(ctx, SHAPES[this.prevShape], pose, W, H, alpha * (1 - morph), 1 + morph * 0.4, r, g, b);
      this.glowShape(ctx, SHAPES[this.shape], pose, W, H, alpha * morph, 0.6 + morph * 0.4, r, g, b);
    }
    this.drawSparks(ctx, W, H, now, r, g, b);
    ctx.restore();
  }

  private radius(H: number, scale: number): number {
    return this.size * H * 1.5 * scale;
  }

  /** Adds the shape's lines at a pose to the current path. */
  private trace(ctx: CanvasRenderingContext2D, s: Shape, p: Pose, W: number, H: number, grow: number): void {
    const pts = this.project(s, p, W, H, grow);
    for (const [a, b] of s.e) {
      ctx.moveTo(pts[a][0], pts[a][1]);
      ctx.lineTo(pts[b][0], pts[b][1]);
    }
  }

  private project(s: Shape, p: Pose, W: number, H: number, grow: number): V3[] {
    const r = this.radius(H, p.scale) * grow;
    const cx = p.x * W;
    const cy = p.y * H;
    const [sa, ca] = [Math.sin(p.angle), Math.cos(p.angle)];
    const [st, ct] = [Math.sin(0.42), Math.cos(0.42)];
    const [sr, cr] = [Math.sin(p.roll), Math.cos(p.roll)];
    return s.v.map(([x, y, z]) => {
      // Spin round the upright axis, tilt towards the camera, then roll in the picture.
      const x1 = x * ca + z * sa;
      const z1 = -x * sa + z * ca;
      const y2 = y * ct - z1 * st;
      const z2 = y * st + z1 * ct;
      const k = 3.2 / (3.2 + z2);
      const px = x1 * k;
      const py = y2 * k;
      return [cx + (px * cr - py * sr) * r, cy + (px * sr + py * cr) * r, z2] as V3;
    });
  }

  /** The figure itself: a wide soft glow, a brighter band, then a hot white-gold core, drawn adding light. */
  private glowShape(ctx: CanvasRenderingContext2D, s: Shape, p: Pose, W: number, H: number, alpha: number, grow: number, r: number, g: number, b: number): void {
    if (alpha <= 0.01) return;
    const rad = this.radius(H, p.scale) * grow;
    const pts = this.project(s, p, W, H, grow);
    // A soft halo behind it, so the gold seems to light the air.
    const halo = ctx.createRadialGradient(p.x * W, p.y * H, 0, p.x * W, p.y * H, rad * 1.7);
    halo.addColorStop(0, `rgba(${r},${Math.round(g * 0.8)},${Math.round(b * 0.5)},${0.16 * alpha})`);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(p.x * W - rad * 1.7, p.y * H - rad * 1.7, rad * 3.4, rad * 3.4);
    const passes: Array<[number, string]> = [
      [rad * 0.16, `rgba(${r},${Math.round(g * 0.75)},${Math.round(b * 0.4)},${0.1 * alpha})`],
      [rad * 0.075, `rgba(${r},${g},${b},${0.38 * alpha})`],
      [Math.max(1.6, rad * 0.026), `rgba(255,${Math.min(255, g + 40)},${Math.min(255, b + 120)},${0.95 * alpha})`],
    ];
    for (const [width, style] of passes) {
      ctx.beginPath();
      for (const [a, b2] of s.e) {
        ctx.moveTo(pts[a][0], pts[a][1]);
        ctx.lineTo(pts[b2][0], pts[b2][1]);
      }
      ctx.lineWidth = Math.max(1, width);
      ctx.strokeStyle = style;
      ctx.stroke();
    }
    // Bright corners.
    ctx.fillStyle = `rgba(255,248,225,${0.9 * alpha})`;
    for (const [x, y] of pts) {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.5, rad * 0.035), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Faint gold bones over the hands, so you can see what the camera reads. */
  private drawBones(ctx: CanvasRenderingContext2D, W: number, H: number, alpha: number, r: number, g: number, b: number): void {
    if (!this.seenHands.length) return;
    ctx.beginPath();
    for (const h of this.seenHands) {
      for (const [a, b2] of BONES) {
        ctx.moveTo(h[a].x * W, h[a].y * H);
        ctx.lineTo(h[b2].x * W, h[b2].y * H);
      }
    }
    ctx.lineWidth = Math.max(1, H / 360);
    ctx.strokeStyle = `rgba(${r},${g},${b},${0.35 * alpha})`;
    ctx.stroke();
    ctx.fillStyle = `rgba(255,240,200,${0.6 * alpha})`;
    for (const h of this.seenHands) {
      for (const i of [4, 8, 12, 16, 20]) {
        ctx.beginPath();
        ctx.arc(h[i].x * W, h[i].y * H, Math.max(1.5, H / 240), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /** A burst of gold sparks when the shape changes. */
  private burst(now: number): void {
    for (let i = 0; i < 28; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 0.15 + Math.random() * 0.35;
      this.sparks.push({ x: this.x, y: this.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, born: now, life: 450 + Math.random() * 450 });
    }
    if (this.sparks.length > 120) this.sparks.splice(0, this.sparks.length - 120);
  }

  private drawSparks(ctx: CanvasRenderingContext2D, W: number, H: number, now: number, r: number, g: number, b: number): void {
    if (!this.sparks.length) return;
    this.sparks = this.sparks.filter((s) => now - s.born < s.life);
    for (const s of this.sparks) {
      const t = (now - s.born) / 1000;
      const k = 1 - (now - s.born) / s.life;
      // Sparks slow down and drift a little downward.
      const x = (s.x + s.vx * t * (1 - t * 0.6)) * W;
      const y = (s.y + s.vy * t * (1 - t * 0.6) + 0.05 * t * t) * H;
      const size = Math.max(1, (H / 220) * k);
      ctx.fillStyle = `rgba(${r},${g},${b},${0.35 * k})`;
      ctx.beginPath();
      ctx.arc(x, y, size * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255,250,230,${0.9 * k})`;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
