// Land Grab, the picture: a round sea chart, land as thick coloured paper with soft corners, and folded paper boats.
import { eachRun, inside, REACH, SIZE, type Dot } from './land-engine';

export const COLORS = ['#ff6b57', '#2f9df4', '#ffb628', '#39b77a', '#9a63e8', '#ff7fb6', '#20b8c4', '#a8703c', '#7ba428', '#5566d8', '#d9487d', '#62727f'];
export interface Shown {
  x: number;
  y: number;
  a: number;
  alive: boolean;
  out: boolean;
  trail: Dot[];
  name: string;
  color: string;
  /** 1 right after it took land, falling to 0. */
  glow: number;
}
const CHUNK = 20;
const ACROSS = SIZE / CHUNK;
const Q = 12;
/** How thick the paper looks, in squares. */
const THICK = 0.42;
const TAU = Math.PI * 2;
/** A colour nearer black (below 0) or white (above). */
export function shade(hex: string, by: number): string {
  const n = parseInt(hex.slice(1), 16);
  const to = by < 0 ? 0 : 255;
  const mix = (v: number) => Math.round(v + (to - v) * Math.abs(by));
  return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

export class Chart {
  private readonly c: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private k = 1;
  private readonly chunks: (HTMLCanvasElement | null)[] = Array.from({ length: ACROSS * ACROSS }, () => null);
  private readonly dirty = new Set<number>();
  private readonly flashes: { img: HTMLCanvasElement; x: number; y: number; t: number }[] = [];
  private readonly bits: { x: number; y: number; vx: number; vy: number; t: number; r: number; color: string }[] = [];
  private readonly words: { x: number; y: number; t: number; text: string; color: string }[] = [];
  cam = { x: SIZE / 2, y: SIZE / 2, z: 14 };
  /** How many dots it may draw. A slow computer gets fewer, so it stays smooth. */
  private dots = 2.1e6;
  private pace = 12;
  private calm = 0;
  private readonly plain = localStorage.getItem('opi-plain') === 'on';

  constructor(private readonly el: HTMLCanvasElement) {
    this.c = el.getContext('2d', { alpha: false })!;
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
  private watch(dt: number): void {
    this.pace += (Math.min(80, dt * 1000) - this.pace) * 0.04;
    if (++this.calm < 70 || this.pace < 21 || this.dots < 5e5) return;
    this.dots *= 0.62;
    this.calm = 0;
    this.size();
  }
  /** A new sheet: nothing on it is drawn yet. */
  fresh(): void {
    this.chunks.fill(null);
    this.all();
    this.flashes.length = this.bits.length = this.words.length = 0;
  }
  /** Everything changed: paint it all again, a few parts at a time. */
  all(): void {
    for (let i = 0; i < this.chunks.length; i++) this.dirty.add(i);
  }
  /** Where a place on the sheet is on the screen. */
  spot(x: number, y: number): [number, number] {
    return [this.w / 2 + (x - this.cam.x) * this.cam.z, this.h / 2 + (y - this.cam.y) * this.cam.z];
  }
  touch(cell: number): void {
    const x = cell % SIZE;
    const y = Math.floor(cell / SIZE);
    for (const cx of new Set([Math.floor((x - 1) / CHUNK), Math.floor((x + 1) / CHUNK)]))
      for (const cy of new Set([Math.floor((y - 1) / CHUNK), Math.floor((y + 1) / CHUNK)])) if (cx >= 0 && cy >= 0 && cx < ACROSS && cy < ACROSS) this.dirty.add(cy * ACROSS + cx);
  }
  /** New land lights up for a moment. */
  flash(runs: number[]): void {
    if (this.plain || !runs.length) return;
    let [x0, y0, x1, y1] = [SIZE, SIZE, 0, 0];
    eachRun(runs, (c) => {
      const x = c % SIZE;
      const y = Math.floor(c / SIZE);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    });
    const img = Object.assign(document.createElement('canvas'), { width: x1 - x0 + 1, height: y1 - y0 + 1 });
    const c = img.getContext('2d')!;
    c.fillStyle = '#fff';
    // A run never goes round the edge, as nobody owns that
    for (let i = 0; i < runs.length; i += 2) c.fillRect((runs[i] % SIZE) - x0, Math.floor(runs[i] / SIZE) - y0, runs[i + 1], 1);
    this.flashes.push({ img, x: x0, y: y0, t: 0 });
  }
  /** Bits of paper where a boat went under. */
  burst(x: number, y: number, color: string): void {
    if (this.plain) return;
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * TAU;
      const v = 4 + Math.random() * 15;
      this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, r: 0.2 + Math.random() * 0.4, color: i % 3 ? color : '#fff' });
    }
  }
  word(x: number, y: number, text: string, color: string): void {
    this.words.push({ x, y, t: 0, text, color });
  }

  /** The land in one part of the sheet, corners cut soft. */
  private paint(i: number, grid: Uint8Array, colors: string[]): void {
    const ox = (i % ACROSS) * CHUNK;
    const oy = Math.floor(i / ACROSS) * CHUNK;
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= SIZE || y >= SIZE ? 0 : grid[y * SIZE + x]);
    const here = new Set<number>();
    for (let y = oy - 1; y <= oy + CHUNK; y++) for (let x = ox - 1; x <= ox + CHUNK; x++) here.add(at(x, y));
    here.delete(0);
    if (!here.size) {
      this.chunks[i] = null;
      return;
    }
    const cv = (this.chunks[i] ??= Object.assign(document.createElement('canvas'), { width: CHUNK * Q, height: CHUNK * Q }));
    const c = cv.getContext('2d')!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    const shapes = [...here].map((who) => {
      const p = new Path2D();
      // Between four square middles the edge goes straight through halfway points, so corners come out cut
      for (let y = oy - 1; y < oy + CHUNK + 1; y++) {
        let full = 0; // whole squares in a row go in as one piece
        for (let x = ox - 1; x <= ox + CHUNK + 1; x++) {
          const v = [at(x, y) === who, at(x + 1, y) === who, at(x + 1, y + 1) === who, at(x, y + 1) === who];
          const whole = x <= ox + CHUNK && v[0] && v[1] && v[2] && v[3];
          if (whole) {
            full++;
            continue;
          }
          if (full) p.rect(x + 0.5 - full, y + 0.5, full, 1);
          full = 0;
          if (x > ox + CHUNK || (!v[0] && !v[1] && !v[2] && !v[3])) continue;
          const px = [x + 0.5, x + 1.5, x + 1.5, x + 0.5];
          const py = [y + 0.5, y + 0.5, y + 1.5, y + 1.5];
          let first = true;
          const to = (a: number, b: number) => {
            if (first) p.moveTo(a, b);
            else p.lineTo(a, b);
            first = false;
          };
          for (let e = 0; e < 4; e++) {
            const n = (e + 1) % 4;
            if (v[e]) to(px[e], py[e]);
            if (v[e] !== v[n]) to((px[e] + px[n]) / 2, (py[e] + py[n]) / 2);
          }
          p.closePath();
        }
      }
      return { p, color: colors[who - 1] ?? '#888' };
    });
    c.lineWidth = 0.09;
    for (const [down, tone] of [[THICK, -0.34], [0, 0]]) {
      c.setTransform(Q, 0, 0, Q, -ox * Q, (down - oy) * Q);
      for (const s of shapes) {
        c.fillStyle = c.strokeStyle = tone ? shade(s.color, tone) : s.color;
        c.fill(s.p);
        c.stroke(s.p); // closes the hairline between two colours
      }
    }
  }

  draw(grid: Uint8Array, boats: Shown[], eye: Shown | null, share: number, dt: number): void {
    this.watch(dt);
    const { c, w, h, k, cam } = this;
    const colors = boats.map((b) => b.color);
    if (eye?.alive) {
      const far = Math.hypot(eye.x - cam.x, eye.y - cam.y) > 40;
      const pull = far ? 0.07 : 1 - Math.exp(-dt * 12);
      cam.x += (eye.x - cam.x) * pull;
      cam.y += (eye.y - cam.y) * pull;
    }
    // The more land, the more of the sheet you see
    const want = Math.min(w, h) / (40 + Math.sqrt(share) * 34);
    cam.z += (Math.max(6, want) - cam.z) * (1 - Math.exp(-dt * 2));
    const z = cam.z;
    c.setTransform(k, 0, 0, k, 0, 0);
    c.fillStyle = '#104f5f';
    c.fillRect(0, 0, w, h);
    const ox = w / 2 - cam.x * z;
    const oy = h / 2 - cam.y * z;
    c.setTransform(k * z, 0, 0, k * z, k * ox, k * oy);
    // The sheet
    const mid = SIZE / 2;
    c.fillStyle = 'rgba(0,0,0,.25)';
    c.beginPath();
    c.arc(mid, mid + 1.8, REACH + 1.7, 0, TAU);
    c.fill();
    c.fillStyle = '#cdb98d';
    c.beginPath();
    c.arc(mid, mid + 0.7, REACH + 1.5, 0, TAU);
    c.fill();
    c.fillStyle = '#f4ead2';
    c.beginPath();
    c.arc(mid, mid, REACH + 1.5, 0, TAU);
    c.fill();
    this.marks(mid);
    // Land: the parts in sight, a few new ones each time
    const x0 = Math.max(0, Math.floor(-ox / z / CHUNK));
    const x1 = Math.min(ACROSS - 1, Math.floor((w - ox) / z / CHUNK));
    const y0 = Math.max(0, Math.floor(-oy / z / CHUNK));
    const y1 = Math.min(ACROSS - 1, Math.floor((h - oy) / z / CHUNK));
    const until = performance.now() + 2.5;
    let painted = false;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = y * ACROSS + x;
        if (this.dirty.has(i) && (!painted || performance.now() < until)) {
          painted = true;
          this.dirty.delete(i);
          this.paint(i, grid, colors);
        }
        const cv = this.chunks[i];
        if (!cv) continue;
        // On whole pixels, or thin lines show between the parts
        c.setTransform(1, 0, 0, 1, 0, 0);
        const l = Math.round(k * (ox + x * CHUNK * z));
        const t = Math.round(k * (oy + y * CHUNK * z));
        c.drawImage(cv, l, t, Math.round(k * (ox + (x + 1) * CHUNK * z)) - l, Math.round(k * (oy + (y + 1) * CHUNK * z)) - t);
      }
    c.setTransform(k * z, 0, 0, k * z, k * ox, k * oy);
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.t += dt;
      if (f.t > 0.45) {
        this.flashes.splice(i, 1);
        continue;
      }
      c.globalAlpha = 0.6 * (1 - f.t / 0.45);
      c.drawImage(f.img, f.x, f.y, f.img.width, f.img.height);
    }
    c.globalAlpha = 1;
    // Trails
    c.lineCap = c.lineJoin = 'round';
    for (const b of boats) {
      if (!b.alive || !b.out || !b.trail.length) continue;
      c.beginPath();
      c.moveTo(b.trail[0][0], b.trail[0][1]);
      for (const p of b.trail) c.lineTo(p[0], p[1]);
      c.lineTo(b.x, b.y);
      c.strokeStyle = b.color;
      c.globalAlpha = 0.5;
      c.lineWidth = 1.75;
      c.stroke();
      c.globalAlpha = 0.9;
      c.lineWidth = 0.3;
      c.setLineDash([0.9, 1.1]);
      c.strokeStyle = '#fff';
      c.stroke();
      c.setLineDash([]);
    }
    c.globalAlpha = 1;
    for (const b of boats) if (b.alive && b !== eye) this.boat(b);
    if (eye?.alive) this.boat(eye);
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const p = this.bits[i];
      p.t += dt;
      if (p.t > 0.9) {
        this.bits.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - 2.4 * dt;
      p.vy *= 1 - 2.4 * dt;
      c.globalAlpha = 1 - p.t / 0.9;
      c.fillStyle = p.color;
      c.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 1.4);
    }
    c.globalAlpha = 1;
    // Words in screen size, so they stay readable however far the picture is
    c.setTransform(k, 0, 0, k, 0, 0);
    c.textAlign = 'center';
    c.lineJoin = 'round';
    const write = (text: string, x: number, y: number, px: number, color: string) => {
      c.font = `700 ${px}px "Segoe UI", system-ui, sans-serif`;
      c.lineWidth = 4;
      c.strokeStyle = 'rgba(20,34,44,.72)';
      c.strokeText(text, x, y);
      c.fillStyle = color;
      c.fillText(text, x, y);
    };
    for (const b of boats) if (b.alive && b !== eye && b.name) write(b.name, ox + b.x * z, oy + (b.y - 2.2) * z, 14, '#fff');
    for (let i = this.words.length - 1; i >= 0; i--) {
      const t = this.words[i];
      t.t += dt;
      if (t.t > 1.2) {
        this.words.splice(i, 1);
        continue;
      }
      c.globalAlpha = Math.min(1, (1.2 - t.t) * 3);
      write(t.text, ox + t.x * z, oy + (t.y - 3 - t.t * 2.2) * z, 24, t.color);
    }
    c.globalAlpha = 1;
  }
  /** Lines of a sea chart, with a compass in the middle. */
  private marks(mid: number): void {
    const { c } = this;
    if (this.plain) return;
    c.strokeStyle = 'rgba(120,92,48,.13)';
    c.lineWidth = 0.14;
    c.beginPath();
    for (let i = 10; i < SIZE; i += 10) {
      const long = Math.sqrt(Math.max(0, (REACH + 1.5) ** 2 - (i - mid) ** 2));
      c.moveTo(i, mid - long);
      c.lineTo(i, mid + long);
      c.moveTo(mid - long, i);
      c.lineTo(mid + long, i);
    }
    for (const r of [14, 34, 62, 84]) {
      c.moveTo(mid + r, mid);
      c.arc(mid, mid, r, 0, TAU);
    }
    c.stroke();
    c.fillStyle = 'rgba(120,92,48,.17)';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const long = i % 2 ? 7 : 12;
      c.beginPath();
      c.moveTo(mid + Math.cos(a) * long, mid + Math.sin(a) * long);
      c.lineTo(mid + Math.cos(a + 0.4) * 2.6, mid + Math.sin(a + 0.4) * 2.6);
      c.lineTo(mid, mid);
      c.fill();
    }
  }
  /** A folded paper boat, seen from above and a little from the side. */
  private boat(b: Shown): void {
    const { c } = this;
    c.save();
    c.translate(b.x, b.y);
    const s = 1 + b.glow * 0.35;
    c.scale(s, s);
    c.save();
    c.translate(0.15, 0.45);
    c.rotate(b.a);
    c.fillStyle = 'rgba(10,30,40,.28)';
    this.hull();
    c.restore();
    c.rotate(b.a);
    c.fillStyle = shade(b.color, -0.25);
    this.hull();
    c.lineWidth = 0.16;
    c.strokeStyle = '#fff';
    c.stroke();
    // The folds: a light half, a darker half, and the tip in the middle
    c.fillStyle = shade(b.color, 0.45);
    c.beginPath();
    c.moveTo(1.75, 0);
    c.lineTo(-0.1, -1.02);
    c.lineTo(-1.35, -0.62);
    c.lineTo(-0.9, 0);
    c.fill();
    c.fillStyle = '#fff';
    c.beginPath();
    c.moveTo(0.75, 0);
    c.lineTo(-0.2, -0.5);
    c.lineTo(-0.75, 0);
    c.fill();
    c.fillStyle = '#d5dde2';
    c.beginPath();
    c.moveTo(0.75, 0);
    c.lineTo(-0.2, 0.5);
    c.lineTo(-0.75, 0);
    c.fill();
    c.restore();
  }
  private hull(): void {
    const { c } = this;
    c.beginPath();
    c.moveTo(1.9, 0);
    c.lineTo(-0.1, -1.15);
    c.lineTo(-1.5, -0.72);
    c.lineTo(-1.05, 0);
    c.lineTo(-1.5, 0.72);
    c.lineTo(-0.1, 1.15);
    c.closePath();
    c.fill();
  }
}

/** The small map in the corner. */
export function miniMap(el: HTMLCanvasElement, grid: Uint8Array, boats: Shown[], me: number): void {
  const c = el.getContext('2d')!;
  const n = el.width;
  const img = c.createImageData(n, n);
  const rgb = boats.map((b) => parseInt(b.color.slice(1), 16));
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const gx = ((x + 0.5) * SIZE) / n;
      const gy = ((y + 0.5) * SIZE) / n;
      if (!inside(gx, gy)) continue;
      const who = grid[Math.floor(gy) * SIZE + Math.floor(gx)];
      const v = who ? rgb[who - 1] : 0xf4ead2;
      const i = (y * n + x) * 4;
      img.data[i] = v >> 16;
      img.data[i + 1] = (v >> 8) & 255;
      img.data[i + 2] = v & 255;
      img.data[i + 3] = who ? 255 : 150;
    }
  c.putImageData(img, 0, 0);
  boats.forEach((b, i) => {
    if (!b.alive || i !== me) return;
    c.beginPath();
    c.arc((b.x * n) / SIZE, (b.y * n) / SIZE, 5, 0, TAU);
    c.fillStyle = '#fff';
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = '#14222c';
    c.stroke();
  });
}
