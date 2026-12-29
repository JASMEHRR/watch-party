// How a race looks: the ground with its road is drawn once onto a big sheet, then moved and turned under the car.
import { Track, type Car, type TrackLook } from './race-engine';

export const COLORS = ['#ffc83d', '#ff6b57', '#56c7ff', '#8be07a', '#c79bff', '#ff9bd0', '#ffffff', '#ff9d42'];
export interface Shown {
  x: number;
  y: number;
  a: number;
  color: string;
  name: string;
  /** Seen through, for cars of others. */
  ghost: boolean;
}
export const SHEET = { w: 3900, h: 2500 };

function path(c: CanvasRenderingContext2D, t: Track, k = 1): void {
  c.beginPath();
  t.line.forEach(([x, y], i) => (i ? c.lineTo(x * k, y * k) : c.moveTo(x * k, y * k)));
  c.closePath();
}
/** A little picture of the track for the buttons and the corner map. */
export function outline(look: TrackLook): string {
  const t = new Track(look);
  return `<svg viewBox="300 200 3300 2050" aria-hidden="true"><path d="M${t.line.filter((_, i) => i % 6 === 0).map((p) => p.map(Math.round).join(' ')).join('L')}z"/></svg>`;
}
export function sheet(t: Track, scale: number): HTMLCanvasElement {
  const { look } = t;
  const el = document.createElement('canvas');
  el.width = Math.round(SHEET.w * scale);
  el.height = Math.round(SHEET.h * scale);
  const c = el.getContext('2d')!;
  c.scale(scale, scale);
  c.fillStyle = look.ground;
  c.fillRect(0, 0, SHEET.w, SHEET.h);
  let s = 12345;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  c.fillStyle = look.patch;
  for (let i = 0; i < 120; i++) {
    c.beginPath();
    c.ellipse(r() * SHEET.w, r() * SHEET.h, 60 + r() * 190, 30 + r() * 90, r() * 3, 0, 7);
    c.fill();
  }
  c.lineJoin = 'round';
  // A soft edge, the kerb in two colours, the road
  path(c, t);
  c.strokeStyle = 'rgba(0,0,0,.16)';
  c.lineWidth = look.width + 44;
  c.stroke();
  c.strokeStyle = '#f5f2ea';
  c.lineWidth = look.width + 20;
  c.stroke();
  c.setLineDash([34, 34]);
  c.strokeStyle = look.kerb;
  c.stroke();
  c.setLineDash([]);
  c.strokeStyle = look.road;
  c.lineWidth = look.width;
  c.stroke();
  c.setLineDash([30, 42]);
  c.strokeStyle = 'rgba(255,255,255,.22)';
  c.lineWidth = 4;
  c.stroke();
  c.setLineDash([]);
  // The start line
  const [sx, sy] = t.line[0];
  c.save();
  c.translate(sx, sy);
  c.rotate(t.dir[0]);
  const n = Math.round(look.width / 14);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 2; k++) {
      c.fillStyle = (i + k) % 2 ? '#1a1f26' : '#fff';
      c.fillRect(k * 14 - 14, -look.width / 2 + (i * look.width) / n, 14, look.width / n);
    }
  c.restore();
  // Trees, stones, snow and houses, well away from the road
  const free = (x: number, y: number, room: number) => t.line.every(([a, b], i) => i % 3 !== 0 || Math.hypot(a - x, b - y) > look.width / 2 + room);
  const houses: { x: number; y: number }[] = [];
  for (let i = 0; i < 420; i++) {
    const x = r() * SHEET.w;
    const y = r() * SHEET.h;
    const big = 22 + r() * 30;
    if (!free(x, y, big + 34)) continue;
    if (look.kind === 'city') {
      const w = 70 + r() * 90;
      const h = 60 + r() * 80;
      if (!free(x, y, 130) || houses.some((q) => Math.hypot(q.x - x, q.y - y) < 190)) continue;
      houses.push({ x, y });
      c.fillStyle = 'rgba(0,0,0,.3)';
      c.fillRect(x - w / 2 + 12, y - h / 2 + 14, w, h);
      c.fillStyle = ['#31405f', '#3b3a63', '#2a4a5e'][i % 3];
      c.fillRect(x - w / 2, y - h / 2, w, h);
      c.fillStyle = 'rgba(255,214,120,.75)';
      for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) if (r() < 0.6) c.fillRect(x - w / 2 + 12 + (a * (w - 24)) / 3, y - h / 2 + 14 + (b * (h - 24)) / 2, 12, 10);
      continue;
    }
    c.fillStyle = 'rgba(0,0,0,.18)';
    c.beginPath();
    c.arc(x + 9, y + 11, big, 0, 7);
    c.fill();
    const [low, high] = { coast: ['#2d7a49', '#55b374'], desert: ['#a77b4a', '#c99a63'], snow: ['#4d7f77', '#eef6fa'] }[look.kind];
    c.fillStyle = low;
    c.beginPath();
    c.arc(x, y, big, 0, 7);
    c.fill();
    c.fillStyle = high;
    c.beginPath();
    c.arc(x - big * 0.2, y - big * 0.24, big * 0.6, 0, 7);
    c.fill();
  }
  return el;
}

export function drawCar(c: CanvasRenderingContext2D, s: Shown, steer = 0): void {
  c.save();
  c.translate(s.x, s.y);
  c.rotate(s.a);
  if (s.ghost) c.globalAlpha = 0.86;
  const box = (x: number, y: number, w: number, h: number, r: number, fill: string) => {
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  };
  box(-25, -12, 54, 30, 9, 'rgba(0,0,0,.28)');
  for (const y of [-15, 10]) {
    box(-20, y, 13, 6, 2, '#14181d');
    c.save();
    c.translate(16, y + 3);
    c.rotate(steer * 0.4);
    box(-6.5, -3, 13, 6, 2, '#14181d');
    c.restore();
  }
  box(-27, -13, 54, 26, 9, s.color);
  box(-27, -3, 54, 6, 0, 'rgba(255,255,255,.5)');
  box(-13, -10, 25, 20, 6, 'rgba(12,24,36,.82)');
  box(-7, -8, 11, 16, 4, s.color);
  box(23, -11, 4, 6, 2, '#fff6cf');
  box(23, 5, 4, 6, 2, '#fff6cf');
  box(-31, -12, 5, 24, 2, 'rgba(12,24,36,.8)');
  c.restore();
}

export class Scene {
  private readonly c: CanvasRenderingContext2D;
  private paper: HTMLCanvasElement | null = null;
  private track: Track | null = null;
  private scale = 1;
  private turnTo = 0;
  private zoom = 1;
  private marks: { x: number; y: number; a: number }[] = [];
  private dust: { x: number; y: number; r: number; t: number }[] = [];
  private w = 0;
  private h = 0;
  private dpr = 1;
  constructor(private readonly el: HTMLCanvasElement) {
    this.c = el.getContext('2d', { alpha: false })!;
    addEventListener('resize', () => this.fit());
    this.fit();
  }
  private fit(): void {
    this.dpr = Math.min(devicePixelRatio || 1, 1.75);
    this.w = innerWidth;
    this.h = innerHeight;
    this.el.width = Math.round(this.w * this.dpr);
    this.el.height = Math.round(this.h * this.dpr);
  }
  use(t: Track): void {
    if (this.track?.look !== t.look) {
      this.scale = Math.min(innerWidth, innerHeight) < 560 ? 0.6 : 0.85;
      this.paper = sheet(t, this.scale);
    }
    this.track = t;
    this.marks = [];
    this.dust = [];
    this.turnTo = t.dir[0];
    this.zoom = 1;
  }
  /** Tyre marks and dust behind a car. */
  trace(car: Car): void {
    if (car.slide > 95 && !car.onGrass) this.marks.push({ x: car.x, y: car.y, a: car.a });
    if (this.marks.length > 260) this.marks.splice(0, this.marks.length - 260);
    if (car.onGrass && car.speed > 60 && this.dust.length < 60) this.dust.push({ x: car.x - Math.cos(car.a) * 24 + (Math.random() - 0.5) * 20, y: car.y - Math.sin(car.a) * 24 + (Math.random() - 0.5) * 20, r: 5 + Math.random() * 6, t: 0 });
  }
  draw(me: { x: number; y: number; a: number; speed: number }, cars: Shown[], steer: number, dt: number): void {
    const { c, w, h, dpr } = this;
    if (!this.paper || !this.track) return;
    const soft = (rate: number) => 1 - Math.exp(-dt * rate);
    const off = Math.atan2(Math.sin(me.a - this.turnTo), Math.cos(me.a - this.turnTo));
    this.turnTo += off * soft(4.5);
    const near = Math.min(1.25, Math.max(0.52, Math.min(w, h * 1.25) / 860));
    this.zoom += (near * (1 - Math.min(1, me.speed / 620) * 0.2) - this.zoom) * soft(2);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = this.track.look.ground;
    c.fillRect(0, 0, w, h);
    c.translate(w / 2, h * 0.68);
    c.scale(this.zoom, this.zoom);
    c.rotate(-this.turnTo - Math.PI / 2);
    c.translate(-me.x, -me.y);
    c.drawImage(this.paper, 0, 0, SHEET.w, SHEET.h);
    c.fillStyle = 'rgba(15,18,22,.3)';
    for (const m of this.marks)
      for (const k of [-12, 12]) {
        c.beginPath();
        c.arc(m.x - Math.sin(m.a) * k - Math.cos(m.a) * 18, m.y + Math.cos(m.a) * k - Math.sin(m.a) * 18, 3.2, 0, 7);
        c.fill();
      }
    for (const d of this.dust) {
      d.t += dt;
      c.fillStyle = `rgba(255,250,235,${Math.max(0, 0.4 - d.t * 0.6)})`;
      c.beginPath();
      c.arc(d.x, d.y, d.r + d.t * 26, 0, 7);
      c.fill();
    }
    this.dust = this.dust.filter((d) => d.t < 0.65);
    cars.forEach((s, i) => drawCar(c, s, i === cars.length - 1 ? steer : 0));
    // Names stay upright
    c.font = '600 17px system-ui, sans-serif';
    c.textAlign = 'center';
    for (const s of cars) {
      if (!s.name) continue;
      c.save();
      c.translate(s.x, s.y);
      c.rotate(this.turnTo + Math.PI / 2);
      c.lineWidth = 4;
      c.strokeStyle = 'rgba(8,18,28,.65)';
      c.strokeText(s.name, 0, -36);
      c.fillStyle = '#fff';
      c.fillText(s.name, 0, -36);
      c.restore();
    }
  }
}
/** The whole track in the corner with everyone on it. */
export function drawMap(el: HTMLCanvasElement, t: Track, cars: Shown[]): void {
  const c = el.getContext('2d')!;
  c.clearRect(0, 0, el.width, el.height);
  const k = Math.min((el.width - 24) / 3150, (el.height - 24) / 1900);
  c.save();
  c.translate(12 - 370 * k, 12 - 270 * k);
  path(c, t, k);
  c.lineJoin = 'round';
  c.strokeStyle = 'rgba(8,18,28,.55)';
  c.lineWidth = 13;
  c.stroke();
  c.strokeStyle = 'rgba(255,255,255,.85)';
  c.lineWidth = 6;
  c.stroke();
  for (const s of cars) {
    c.fillStyle = s.color;
    c.strokeStyle = '#0b1722';
    c.lineWidth = 2.5;
    c.beginPath();
    c.arc(s.x * k, s.y * k, 8, 0, 7);
    c.fill();
    c.stroke();
  }
  c.restore();
}
