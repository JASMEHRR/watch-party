// Hand figure: a glowing wire shape floats above your hand. How many fingers the first hand holds up picks the
// shape; the second hand resizes, spins and rolls it. Built from the description of the "Hand Figure" idea
// (github.com/Ramazanm1nd3R/hands-detect-figer-motion); that project has no licence, so no code is taken from it.

export type Pt3 = { x: number; y: number; z?: number };
type V3 = [number, number, number];
interface Shape {
  v: V3[];
  e: Array<[number, number]>;
}

export const FIGURE_SHAPES = ['cylinder', 'line', 'frame', 'triangle prism', 'cube', 'pentagon prism'] as const;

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
  prism(20, 8),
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
  maxScale: 2.6,
  scaleRate: 1.4,
  /** A fingertip moving faster than this (screen widths per second) counts as a flick. */
  flick: 1.1,
  /** Spin left after a flick keeps going, losing this share every second. */
  friction: 0.55,
  idleSpin: 0.5,
  /** A new finger count has to hold this long before the shape changes. */
  settleMs: 180,
};

export class HandFigure {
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
  private lastTip: { x: number; t: number } | null = null;
  private last = 0;
  private open = -1;

  /** The hands seen in one look: points 0 to 1 across the picture, first hand leads. */
  hands(hands: ReadonlyArray<ReadonlyArray<Pt3>>, aspect: number, now: number): void {
    const hs = hands.filter((h) => h.length >= 21).map((h) => h.map((p) => ({ x: p.x * aspect, y: p.y, z: p.z })));
    if (!hs.length) return;
    const lead = hs[0];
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
      if (Math.abs(speed) > CFG.flick) this.spinV += speed * 2.2;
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
    if (this.open >= 0) {
      // Open hand grows it, a closed hand or a pinch shrinks it, in between holds.
      const push = this.open > 0.65 ? 1 : this.open < 0.3 ? -1 : 0;
      this.scale = Math.max(CFG.minScale, Math.min(CFG.maxScale, this.scale * Math.exp(push * CFG.scaleRate * dt)));
    }
    this.spinV *= Math.exp(-CFG.friction * dt * 3);
    this.angle += (CFG.idleSpin + this.spinV) * dt;
    this.roll += (this.rollTarget - this.roll) * Math.min(1, dt * 8);
  }

  get state(): FigureState {
    return { shape: this.shape, x: this.x, y: this.y, scale: this.scale, spin: this.spinV, roll: this.roll, seen: this.lastSeen > 0 };
  }

  /** Draws the figure (only once a hand has been seen, and fading out a second after the hand leaves). */
  draw(ctx: CanvasRenderingContext2D, W: number, H: number, now: number): void {
    this.step(now);
    if (!this.lastSeen) return;
    const away = now - this.lastSeen;
    const alpha = away < 600 ? 1 : Math.max(0, 1 - (away - 600) / 600);
    if (alpha <= 0) return;
    const morph = Math.min(1, (now - this.morphAt) / 260);
    if (this.prevShape >= 0 && morph < 1) this.drawShape(ctx, SHAPES[this.prevShape], W, H, alpha * (1 - morph), 1 + morph * 0.4);
    this.drawShape(ctx, SHAPES[this.shape], W, H, alpha * morph, 0.6 + morph * 0.4);
  }

  private drawShape(ctx: CanvasRenderingContext2D, s: Shape, W: number, H: number, alpha: number, grow: number): void {
    if (alpha <= 0.01) return;
    const r = this.size * H * 1.5 * this.scale * grow;
    const cx = this.x * W;
    const cy = this.y * H;
    const [sa, ca] = [Math.sin(this.angle), Math.cos(this.angle)];
    const [st, ct] = [Math.sin(0.42), Math.cos(0.42)];
    const [sr, cr] = [Math.sin(this.roll), Math.cos(this.roll)];
    const pts = s.v.map(([x, y, z]) => {
      // Spin round the upright axis, tilt towards the camera, then roll in the picture.
      const x1 = x * ca + z * sa;
      const z1 = -x * sa + z * ca;
      const y2 = y * ct - z1 * st;
      const z2 = y * st + z1 * ct;
      const p = 3.2 / (3.2 + z2);
      const px = x1 * p;
      const py = y2 * p;
      return [cx + (px * cr - py * sr) * r, cy + (px * sr + py * cr) * r, z2] as V3;
    });
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(120,230,255,0.95)';
    ctx.shadowBlur = Math.max(10, r * 0.25);
    for (const [a, b] of s.e) {
      // Lines at the back are thinner and dimmer, so the shape reads as solid.
      const depth = (pts[a][2] + pts[b][2]) / 2;
      ctx.strokeStyle = `rgba(235,250,255,${0.55 + 0.45 * (1 - (depth + 1) / 2)})`;
      ctx.lineWidth = Math.max(2.5, r * (depth < 0 ? 0.065 : 0.045));
      ctx.beginPath();
      ctx.moveTo(pts[a][0], pts[a][1]);
      ctx.lineTo(pts[b][0], pts[b][1]);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    for (const [x, y] of pts) {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2.5, r * 0.06), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
