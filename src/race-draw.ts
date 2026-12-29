// How a race looks: the ground with its road is drawn once onto a big sheet, then moved and turned under the car.
import { Track, type Car, type Point, type TrackLook } from './race-engine';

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
/** What lies past the edge of the sheet: open sea around the harbour, more of the same elsewhere. */
const BEYOND: Record<TrackLook['kind'], string> = { coast: '#1f7fa3', desert: '#d8a863', snow: '#dfeaf2', city: '#1b2236' };
type Free = (x: number, y: number, room: number) => boolean;

/** The land itself, before the road goes on it. */
function land(c: CanvasRenderingContext2D, look: TrackLook, r: () => number, free: Free): void {
  const { w, h } = SHEET;
  c.fillStyle = look.ground;
  c.fillRect(0, 0, w, h);
  const blob = (x: number, y: number, rx: number, ry: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const k = 1 + Math.sin(a * 3 + x) * 0.09 + Math.sin(a * 5 + y) * 0.06;
      c.lineTo(x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k);
    }
    c.fill();
  };
  c.globalAlpha = 0.55;
  for (let i = 0; i < 90; i++) blob(r() * w, r() * h, 70 + r() * 190, 40 + r() * 100, look.patch);
  c.globalAlpha = 1;
  /** Water or ice where there is room for it. */
  const lakes = (many: number, edge: string, rim: string, fill: string) => {
    for (let i = 0, made = 0; i < 160 && made < many; i++) {
      const x = 300 + r() * (w - 600);
      const y = 300 + r() * (h - 600);
      const size = 110 + r() * 110;
      if (!free(x, y, size * 1.35)) continue;
      made++;
      blob(x, y, size * 1.18, size * 0.94, edge);
      blob(x, y, size * 1.07, size * 0.83, rim);
      blob(x, y, size, size * 0.76, fill);
      c.strokeStyle = 'rgba(255,255,255,.35)';
      c.lineWidth = 3;
      for (let k = 0; k < 4; k++) {
        const lx = x + (r() - 0.6) * size;
        const ly = y + (r() - 0.5) * size;
        c.beginPath();
        c.moveTo(lx, ly);
        c.lineTo(lx + size * 0.3, ly - 5);
        c.stroke();
      }
    }
  };
  if (look.kind === 'coast') {
    // An island: sand, a line of foam, then the sea
    const shore = (inset: number) => {
      c.beginPath();
      c.rect(-10, -10, w + 20, h + 20);
      const at = (t: number): [number, number] => {
        const a = t * Math.PI * 2;
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        const k = 1 / (Math.abs(cos) ** 6 + Math.abs(sin) ** 6) ** (1 / 6);
        const wave = Math.sin(a * 7) * 22 + Math.sin(a * 17 + 1) * 11;
        return [w / 2 + cos * k * (w / 2 - inset + wave), h / 2 + sin * k * (h / 2 - inset + wave)];
      };
      for (let i = 240; i >= 0; i--) {
        const [x, y] = at(i / 240);
        if (i === 240) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.closePath();
    };
    for (const [inset, color] of [[150, '#ecd9a0'], [96, '#f7edcb'], [86, '#8fdce0'], [66, '#4fb8cc'], [34, BEYOND.coast]] as const) {
      shore(inset);
      c.fillStyle = color;
      c.fill();
    }
    lakes(2, '#d9c98d', '#8fdce0', '#3fa3bd');
  } else if (look.kind === 'desert') {
    // Ridges the wind made, lit from one side
    for (let i = 0; i < 46; i++) {
      const x = r() * w;
      const y = r() * h;
      const long = 180 + r() * 380;
      for (const [dy, color, wide] of [[7, 'rgba(120,72,30,.2)', 13], [0, 'rgba(255,236,190,.5)', 6]] as const) {
        c.strokeStyle = color;
        c.lineWidth = wide;
        c.beginPath();
        c.moveTo(x, y + dy);
        c.bezierCurveTo(x + long * 0.3, y - 70 + dy, x + long * 0.6, y + 55 + dy, x + long, y - 14 + dy);
        c.stroke();
      }
    }
    lakes(1, '#7da35a', '#5d8f4a', '#3f9fb0');
  } else if (look.kind === 'snow') {
    lakes(3, '#ffffff', '#a8d0e4', '#86bcd8');
    c.strokeStyle = 'rgba(120,160,190,.22)';
    c.lineWidth = 9;
    for (let i = 0; i < 60; i++) {
      const x = r() * w;
      const y = r() * h;
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + 80, y - 34, x + 170 + r() * 90, y + 6);
      c.stroke();
    }
  } else {
    // Streets between the houses
    c.strokeStyle = '#262f4a';
    c.lineWidth = 58;
    c.beginPath();
    for (let x = 180; x < w; x += 420) {
      c.moveTo(x, 0);
      c.lineTo(x, h);
    }
    for (let y = 150; y < h; y += 380) {
      c.moveTo(0, y);
      c.lineTo(w, y);
    }
    c.stroke();
    c.setLineDash([16, 22]);
    c.strokeStyle = 'rgba(255,220,140,.24)';
    c.lineWidth = 3;
    c.stroke();
    c.setLineDash([]);
  }
  // Small things underfoot: grass, pebbles, or sparkles
  const [dark, light] = { coast: ['#33784d', '#68b981'], desert: ['#b98a4b', '#f0cf96'], snow: ['#c3d6e4', '#ffffff'], city: ['#161c2e', '#2b3653'] }[look.kind];
  const inland = look.kind === 'coast' ? 180 : 0;
  for (let i = 0; i < 5200; i++) {
    const x = inland + r() * (w - inland * 2);
    const y = inland + r() * (h - inland * 2);
    c.fillStyle = i % 3 ? dark : light;
    if (look.kind === 'coast') {
      c.fillRect(x, y, 2.5, 8);
      c.fillRect(x + 4, y + 2, 2.5, 6);
    } else c.fillRect(x, y, 3 + r() * 4, 2.5 + r() * 2);
  }
}
/** One tree, rock or cactus, seen from above. */
function thing(c: CanvasRenderingContext2D, kind: TrackLook['kind'], x: number, y: number, big: number, r: () => number): void {
  const disc = (dx: number, dy: number, s: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x + dx, y + dy, s, 0, 7);
    c.fill();
  };
  c.fillStyle = 'rgba(0,0,0,.2)';
  c.beginPath();
  c.ellipse(x + big * 0.42, y + big * 0.5, big * 1.05, big * 0.9, 0.6, 0, 7);
  c.fill();
  if (kind === 'coast') {
    if (x < 330 || y < 330 || x > SHEET.w - 330 || y > SHEET.h - 330) {
      // Palms by the water
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + r() * 0.3;
        c.strokeStyle = i % 2 ? '#2f8a4c' : '#46a862';
        c.lineWidth = big * 0.3;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + Math.cos(a) * big * 0.8, y + Math.sin(a) * big * 0.8, x + Math.cos(a + 0.35) * big * 1.35, y + Math.sin(a + 0.35) * big * 1.35);
        c.stroke();
      }
      disc(0, 0, big * 0.2, '#7a5230');
      return;
    }
    // A round crown made of clumps, lit from the top left
    for (const [k, color] of [[0, '#236540'], [1, '#2f8250'], [2, '#4aa468'], [3, '#74c48a']] as const)
      for (let i = 0; i < 7 - k; i++) {
        const a = i * 1.1 + r();
        const d = big * (0.55 - k * 0.13);
        disc(Math.cos(a) * d - k * big * 0.1, Math.sin(a) * d - k * big * 0.12, big * (0.5 - k * 0.09), color);
      }
  } else if (kind === 'snow') {
    // A fir: rings of branches with snow on them
    for (let k = 0; k < 4; k++) {
      const s = big * (1.15 - k * 0.27);
      c.fillStyle = ['#2c5b55', '#e6f1f7', '#3a7068', '#ffffff'][k];
      c.beginPath();
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + k * 0.2;
        const d = i % 2 ? s * 0.68 : s;
        c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
      }
      c.fill();
    }
  } else if (r() < 0.45) {
    // A cactus
    c.strokeStyle = '#3f7d4c';
    c.lineCap = 'round';
    c.lineWidth = big * 0.42;
    c.beginPath();
    c.moveTo(x, y + big * 0.8);
    c.lineTo(x, y - big * 0.8);
    c.moveTo(x - big * 0.7, y - big * 0.35);
    c.quadraticCurveTo(x - big * 0.7, y + big * 0.15, x, y + big * 0.15);
    c.moveTo(x + big * 0.65, y - big * 0.55);
    c.quadraticCurveTo(x + big * 0.65, y, x, y);
    c.stroke();
    c.strokeStyle = 'rgba(190,230,160,.6)';
    c.lineWidth = big * 0.08;
    c.beginPath();
    c.moveTo(x - big * 0.08, y + big * 0.8);
    c.lineTo(x - big * 0.08, y - big * 0.8);
    c.stroke();
  } else {
    // A rock with flat faces
    const face = (s: number, dx: number, dy: number, color: string) => {
      c.fillStyle = color;
      c.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + big;
        const d = s * (0.85 + (((i * 37 + big * 13) | 0) % 10) / 30);
        c.lineTo(x + dx + Math.cos(a) * d, y + dy + Math.sin(a) * d);
      }
      c.fill();
    };
    face(big, 0, 0, '#96683c');
    face(big * 0.72, -big * 0.14, -big * 0.16, '#bd8a55');
    face(big * 0.36, -big * 0.26, -big * 0.3, '#dcae78');
  }
}
/** Stands with people by the start, stacked tyres on the outside of the tight bends, lamps along the city's road. */
function trackside(c: CanvasRenderingContext2D, t: Track, r: () => number, free: Free): Point[] {
  const stands: Point[] = [];
  const { line, dir, look } = t;
  const n = line.length;
  const along = (i: number, out: number): [number, number, number] => {
    const k = ((i % n) + n) % n;
    return [line[k][0] - Math.sin(dir[k]) * out, line[k][1] + Math.cos(dir[k]) * out, dir[k]];
  };
  for (const side of [-1, 1]) {
    const [x, y, a] = along(-14, side * (look.width / 2 + 92));
    if (!free(x, y, 44)) continue;
    stands.push([x, y]);
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.fillStyle = 'rgba(0,0,0,.28)';
    c.fillRect(-152, -36, 320, 92);
    c.fillStyle = '#d7dde6';
    c.fillRect(-160, -46, 320, 92);
    for (let row = 0; row < 5; row++) {
      c.fillStyle = row % 2 ? '#aab4c2' : '#bfc8d4';
      c.fillRect(-156, -42 + row * 17, 312, 16);
      for (let p = 0; p < 24; p++) {
        if (r() < 0.16) continue;
        c.fillStyle = COLORS[(r() * COLORS.length) | 0];
        c.beginPath();
        c.arc(-149 + p * 13, -34 + row * 17, 5, 0, 7);
        c.fill();
      }
    }
    c.restore();
  }
  let next = 0;
  for (let i = 0; i < n; i++) {
    const turn = Math.atan2(Math.sin(dir[(i + 8) % n] - dir[i]), Math.cos(dir[(i + 8) % n] - dir[i]));
    if (Math.abs(turn) > 0.24 && i % 2 === 0) {
      const [x, y] = along(i + 4, -Math.sign(turn) * (look.width / 2 + 40));
      if (!free(x, y, 24)) continue;
      c.fillStyle = 'rgba(0,0,0,.3)';
      c.beginPath();
      c.arc(x + 4, y + 5, 12, 0, 7);
      c.fill();
      c.fillStyle = (i / 2) % 4 < 2 ? '#e8eaee' : look.kerb;
      c.beginPath();
      c.arc(x, y, 12, 0, 7);
      c.fill();
      c.fillStyle = '#20252c';
      c.beginPath();
      c.arc(x, y, 6, 0, 7);
      c.fill();
    }
    if (look.kind === 'city' && i >= next) {
      next = i + 22;
      const [x, y] = along(i, (i % 44 ? 1 : -1) * (look.width / 2 + 34));
      const g = c.createRadialGradient(x, y, 0, x, y, 190);
      g.addColorStop(0, 'rgba(255,214,130,.4)');
      g.addColorStop(1, 'rgba(255,190,90,0)');
      c.fillStyle = g;
      c.fillRect(x - 190, y - 190, 380, 380);
      c.fillStyle = '#fff1c4';
      c.beginPath();
      c.arc(x, y, 7, 0, 7);
      c.fill();
    }
  }
  return stands;
}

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
  let s = 12345;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const free: Free = (x, y, room) => t.line.every(([a, b], i) => i % 3 !== 0 || Math.hypot(a - x, b - y) > look.width / 2 + room);
  land(c, look, r, free);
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
  const stands = trackside(c, t, r, free);
  // Trees, stones, snow and houses, well away from the road
  const houses: { x: number; y: number }[] = [];
  for (let i = 0; i < 420; i++) {
    const x = r() * SHEET.w;
    const y = r() * SHEET.h;
    const big = 22 + r() * 30;
    if (!free(x, y, big + 34) || stands.some(([a, b]) => Math.hypot(a - x, b - y) < 230)) continue;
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
    if (look.kind === 'coast' && (x < 200 || y < 200 || x > SHEET.w - 200 || y > SHEET.h - 200)) continue; // in the sea
    thing(c, look.kind, x, y, big, r);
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
    c.fillStyle = BEYOND[this.track.look.kind];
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
