// Glow Worms, the picture: a dark round pond with a soft honeycomb floor, dots that glow, and worms made of round
// beads with eyes that look where they are going.
import { R, thick, type Dot, type Pellet } from './worms-engine';

export const COLORS = ['#ff5a7a', '#3fd0ff', '#ffd23f', '#78f06a', '#c38bff', '#ff9a3c', '#2ff0c4', '#ff6ad5', '#93b4ff', '#f4f4f4'];
const DOTS = ['#ff5a7a', '#3fd0ff', '#ffd23f', '#78f06a', '#c38bff', '#ff9a3c', '#2ff0c4', '#ff6ad5'];
export interface Shown {
  x: number;
  y: number;
  a: number;
  len: number;
  alive: boolean;
  fast: boolean;
  path: Dot[];
  gone: number;
  name: string;
  color: string;
  /** 1 right after it ate someone, falling to 0. */
  glow: number;
}
const TAU = Math.PI * 2;
/** A colour nearer black (below 0) or white (above). */
export function shade(hex: string, by: number): string {
  const n = parseInt(hex.slice(1), 16);
  const to = by < 0 ? 0 : 255;
  const mix = (v: number) => Math.round(v + (to - v) * Math.abs(by));
  return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}
const sprite = (size: number, paint: (c: CanvasRenderingContext2D, s: number) => void): HTMLCanvasElement => {
  const cv = Object.assign(document.createElement('canvas'), { width: size, height: size });
  paint(cv.getContext('2d')!, size);
  return cv;
};

export class Pond {
  private readonly c: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private k = 1;
  private readonly plain = localStorage.getItem('opi-plain') === 'on';
  private readonly beads = new Map<string, HTMLCanvasElement[]>();
  private readonly glows: HTMLCanvasElement[];
  private floor: CanvasPattern | string | null = null;
  private readonly words: { x: number; y: number; t: number; text: string; color: string }[] = [];
  cam = { x: 0, y: 0, z: 12 };
  private dots = 2.1e6;
  private pace = 12;
  private calm = 0;

  constructor(private readonly el: HTMLCanvasElement) {
    this.c = el.getContext('2d', { alpha: false })!;
    this.glows = DOTS.map((col) =>
      sprite(48, (c, s) => {
        const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
        g.addColorStop(0, '#fff');
        g.addColorStop(0.16, col);
        g.addColorStop(this.plain ? 0.3 : 0.34, col);
        g.addColorStop(this.plain ? 0.31 : 0.36, this.plain ? 'rgba(0,0,0,0)' : `${col}66`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, s, s);
      }),
    );
    this.size();
    addEventListener('resize', () => this.size());
  }
  private size(): void {
    this.w = Math.max(1, innerWidth);
    this.h = Math.max(1, innerHeight);
    this.k = Math.min(2, devicePixelRatio || 1, Math.sqrt(this.dots / (this.w * this.h)));
    this.el.width = Math.round(this.w * this.k);
    this.el.height = Math.round(this.h * this.k);
  }
  /** A slow computer gets fewer dots on screen, so it stays smooth. */
  private watch(dt: number): void {
    this.pace += (Math.min(80, dt * 1000) - this.pace) * 0.04;
    if (++this.calm < 70 || this.pace < 21 || this.dots < 5e5) return;
    this.dots *= 0.62;
    this.calm = 0;
    this.size();
  }
  spot(x: number, y: number): [number, number] {
    return [this.w / 2 + (x - this.cam.x) * this.cam.z, this.h / 2 + (y - this.cam.y) * this.cam.z];
  }
  word(x: number, y: number, text: string, color: string): void {
    this.words.push({ x, y, t: 0, text, color });
  }
  clear(): void {
    this.words.length = 0;
  }
  /** Two beads per colour: the plain one and the lighter stripe. */
  private bead(color: string): HTMLCanvasElement[] {
    let b = this.beads.get(color);
    if (b) return b;
    b = [0, 0.22].map((up) =>
      sprite(64, (c, s) => {
        const g = c.createRadialGradient(s * 0.4, s * 0.36, s * 0.04, s / 2, s / 2, s / 2);
        g.addColorStop(0, shade(color, 0.5 + up));
        g.addColorStop(0.55, up ? shade(color, up) : color);
        g.addColorStop(0.92, shade(color, -0.45));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(s / 2, s / 2, s / 2, 0, TAU);
        c.fill();
      }),
    );
    this.beads.set(color, b);
    return b;
  }
  private pattern(): CanvasPattern | string {
    if (this.floor) return this.floor;
    if (this.plain) return (this.floor = '#141c2b');
    // A honeycomb: one tile is two rows of hexagons
    const q = 16;
    const [hw, hh] = [Math.sqrt(3) * q, 3 * q];
    const cv = sprite(1, () => undefined);
    cv.width = Math.round(hw);
    cv.height = Math.round(hh);
    const c = cv.getContext('2d')!;
    c.fillStyle = '#131b2a';
    c.fillRect(0, 0, cv.width, cv.height);
    c.strokeStyle = '#1c2740';
    c.lineWidth = 2;
    const hex = (cx: number, cy: number) => {
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + (i * Math.PI) / 3;
        const [x, y] = [cx + Math.cos(a) * q * 0.94, cy + Math.sin(a) * q * 0.94];
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.closePath();
      c.stroke();
    };
    for (const [x, y] of [[0, 0], [hw, 0], [hw / 2, hh / 2], [0, hh], [hw, hh]]) hex(x, y);
    const p = this.c.createPattern(cv, 'repeat');
    if (!p) return (this.floor = '#141c2b');
    p.setTransform(new DOMMatrix().scale(1 / 10));
    return (this.floor = p);
  }

  draw(worms: Shown[], food: Iterable<Pellet>, eye: Shown | null, dt: number, now: number): void {
    this.watch(dt);
    const { c, w, h, k, cam } = this;
    if (eye?.alive) {
      const far = Math.hypot(eye.x - cam.x, eye.y - cam.y) > 40;
      const pull = far ? 0.08 : 1 - Math.exp(-dt * 10);
      cam.x += (eye.x - cam.x) * pull;
      cam.y += (eye.y - cam.y) * pull;
    }
    // The longer you are, the more of the pond you see
    const want = Math.min(w, h) / (44 + (eye ? thick(eye.len) * 16 : 150));
    cam.z += (Math.max(2.2, want) - cam.z) * (1 - Math.exp(-dt * 2));
    const z = cam.z;
    c.setTransform(k, 0, 0, k, 0, 0);
    c.fillStyle = '#070a12';
    c.fillRect(0, 0, w, h);
    const ox = w / 2 - cam.x * z;
    const oy = h / 2 - cam.y * z;
    c.setTransform(k * z, 0, 0, k * z, k * ox, k * oy);
    c.fillStyle = this.pattern();
    c.beginPath();
    c.arc(0, 0, R, 0, TAU);
    c.fill();
    // The edge, a soft red ring that warns
    c.lineWidth = 1.6;
    c.strokeStyle = this.plain ? '#c0394f' : `rgba(255,70,100,${0.5 + Math.sin(now / 300) * 0.15})`;
    c.stroke();
    // What is in sight, with some room
    const vx0 = cam.x - w / 2 / z - 4;
    const vx1 = cam.x + w / 2 / z + 4;
    const vy0 = cam.y - h / 2 / z - 4;
    const vy1 = cam.y + h / 2 / z + 4;
    const seen = (x: number, y: number) => x > vx0 && x < vx1 && y > vy0 && y < vy1;
    c.setTransform(k, 0, 0, k, 0, 0);
    const pulse = this.plain ? 1 : 1 + Math.sin(now / 260) * 0.1;
    for (const p of food) {
      if (!seen(p.x, p.y)) continue;
      const s = (0.9 + p.v * 0.42) * z * 2.6 * (this.plain ? 0.7 : pulse);
      c.drawImage(this.glows[p.c % 8], k * (ox + p.x * z - s / 2), k * (oy + p.y * z - s / 2), k * s, k * s);
    }
    for (const b of worms) if (b.alive && b !== eye) this.worm(b, ox, oy, seen);
    if (eye?.alive) this.worm(eye, ox, oy, seen);
    // Words in screen size
    c.setTransform(k, 0, 0, k, 0, 0);
    c.textAlign = 'center';
    c.lineJoin = 'round';
    const write = (text: string, x: number, y: number, px: number, color: string) => {
      c.font = `700 ${px}px "Segoe UI", system-ui, sans-serif`;
      c.lineWidth = 4;
      c.strokeStyle = 'rgba(5,8,16,.75)';
      c.strokeText(text, x, y);
      c.fillStyle = color;
      c.fillText(text, x, y);
    };
    for (const b of worms) if (b.alive && b !== eye && b.name && seen(b.x, b.y)) write(b.name, ox + b.x * z, oy + (b.y - thick(b.len) - 1.8) * z, 13, 'rgba(255,255,255,.85)');
    for (let i = this.words.length - 1; i >= 0; i--) {
      const t = this.words[i];
      t.t += dt;
      if (t.t > 1.3) {
        this.words.splice(i, 1);
        continue;
      }
      c.globalAlpha = Math.min(1, (1.3 - t.t) * 3);
      write(t.text, ox + t.x * z, oy + (t.y - 3 - t.t * 2.4) * z, 22, t.color);
    }
    c.globalAlpha = 1;
  }

  /** Beads from the tail up to the head, then the eyes. */
  private worm(b: Shown, ox: number, oy: number, seen: (x: number, y: number) => boolean): void {
    const { c, k } = this;
    const z = this.cam.z;
    const r = thick(b.len);
    const pts = along(b, Math.max(0.3, r * 0.46));
    const [plain, stripe] = this.bead(b.color);
    const s = r * 2 * z;
    c.setTransform(k, 0, 0, k, 0, 0);
    if (b.fast && !this.plain) {
      // Going fast: a glow along the body
      c.globalAlpha = 0.35;
      const g = this.glows[COLORS.indexOf(b.color) % 8] ?? this.glows[0];
      for (let i = pts.length - 1; i >= 0; i -= 3) {
        const [x, y] = pts[i];
        if (seen(x, y)) c.drawImage(g, k * (ox + x * z - s * 1.4), k * (oy + y * z - s * 1.4), k * s * 2.8, k * s * 2.8);
      }
      c.globalAlpha = 1;
    }
    const grow = 1 + b.glow * 0.2;
    for (let i = pts.length - 1; i >= 0; i--) {
      const [x, y] = pts[i];
      if (!seen(x, y)) continue;
      // Thinner towards the tail
      const t = Math.min(1, 0.55 + ((pts.length - i) / Math.max(1, pts.length)) * 0.45 + (i < 6 ? 0.1 : 0));
      const d = s * Math.max(t, i < pts.length * 0.8 ? 1 : t) * (i === 0 ? grow : 1);
      c.drawImage(Math.floor(i / 4) % 2 ? stripe : plain, k * (ox + x * z - d / 2), k * (oy + y * z - d / 2), k * d, k * d);
    }
    // Eyes: white with a dark middle, looking where it goes
    const [hx, hy] = [ox + b.x * z, oy + b.y * z];
    const [fx, fy] = [Math.cos(b.a), Math.sin(b.a)];
    const er = r * 0.42 * z;
    for (const side of [-1, 1]) {
      const ex = hx + (fx * r * 0.35 - fy * side * r * 0.48) * z;
      const ey = hy + (fy * r * 0.35 + fx * side * r * 0.48) * z;
      c.fillStyle = '#fff';
      c.beginPath();
      c.arc(k * ex, k * ey, k * er, 0, TAU);
      c.fill();
      c.fillStyle = '#0b0f1a';
      c.beginPath();
      c.arc(k * (ex + fx * er * 0.4), k * (ey + fy * er * 0.4), k * er * 0.55, 0, TAU);
      c.fill();
    }
  }
}

/** Points from the head back along a body, `step` apart. */
export function along(b: { x: number; y: number; len: number; path: Dot[] }, step: number): Dot[] {
  const out: Dot[] = [];
  let [px, py] = [b.x, b.y];
  let have = 0;
  let next = 0;
  for (let i = b.path.length - 1; i >= 0 && have < b.len; i--) {
    const [qx, qy] = b.path[i];
    const seg = Math.hypot(qx - px, qy - py);
    while (next <= have + seg && next <= b.len) {
      const f = seg ? (next - have) / seg : 0;
      out.push([px + (qx - px) * f, py + (qy - py) * f]);
      next += step;
    }
    have += seg;
    [px, py] = [qx, qy];
  }
  if (!out.length) out.push([b.x, b.y]);
  return out;
}

/** The small map in the corner: the pond, and every head on it. */
export function miniMap(el: HTMLCanvasElement, worms: Shown[], me: number): void {
  const c = el.getContext('2d')!;
  const n = el.width;
  c.clearRect(0, 0, n, n);
  c.fillStyle = 'rgba(20,28,43,.8)';
  c.beginPath();
  c.arc(n / 2, n / 2, n / 2 - 1, 0, TAU);
  c.fill();
  const at = (v: number) => n / 2 + (v / R) * (n / 2 - 3);
  worms.forEach((b, i) => {
    if (!b.alive) return;
    c.fillStyle = i === me ? '#fff' : b.color;
    c.beginPath();
    c.arc(at(b.x), at(b.y), i === me ? 4 : 2 + Math.min(3, b.len / 120), 0, TAU);
    c.fill();
  });
}
