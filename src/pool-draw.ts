// Eight Ball's looks: the table (drawn once and kept), balls that really turn as they roll, the cue and the aim lines.
import './roundrect';
import { W, H, R, HEAD_X, POCKETS, type Ball, type Preview } from './pool-engine';
import { TABLES, type TableLook } from './pool-tables';

export const RAIL = 46; // cushion and wood around the playing area, in table units

export const COLORS: Record<number, string> = {
  1: '#f4c22b',
  2: '#2158e0',
  3: '#e0392b',
  4: '#7440b8',
  5: '#f57c1f',
  6: '#168a4a',
  7: '#96263a',
  8: '#17171b',
};
export const colorOf = (id: number) => COLORS[id > 8 ? id - 8 : id] ?? '#f8f5ec';

// ---------- The table ----------
const NOSE = 0; // where a ball touches the cushion
const BACK = -17; // where the cushion meets the wood

/** The six cushions, each as nose start, nose end, back end, back start. */
const CUSHIONS: Array<Array<[number, number]>> = (() => {
  const c = 34; // mouths, matching the engine
  const m = 23;
  const long = (y: number, back: number): Array<Array<[number, number]>> => [
    [[c, y], [W / 2 - m, y], [W / 2 - m + 7, back], [c - 17, back]],
    [[W / 2 + m, y], [W - c, y], [W - c + 17, back], [W / 2 + m - 7, back]],
  ];
  const short = (x: number, back: number): Array<[number, number]> => [[x, c], [x, H - c], [back, H - c + 17], [back, c - 17]];
  return [...long(NOSE, BACK), ...long(H, H - BACK), short(NOSE, BACK), short(W, W - BACK)];
})();

/** Draws the whole empty table, in table units, on ctx. */
function paintTable(ctx: CanvasRenderingContext2D, look: TableLook): void {
  const box = (inset: number, r: number) => {
    ctx.beginPath();
    ctx.roundRect(-RAIL + inset, -RAIL + inset, W + (RAIL - inset) * 2, H + (RAIL - inset) * 2, r);
  };
  // Wood, with a little grain
  const wood = ctx.createLinearGradient(0, -RAIL, 0, H + RAIL);
  wood.addColorStop(0, look.wood[0]);
  wood.addColorStop(0.08, look.wood[1]);
  wood.addColorStop(0.92, look.wood[2]);
  wood.addColorStop(1, look.wood[3]);
  box(0, 34);
  ctx.fillStyle = wood;
  ctx.fill();
  ctx.save();
  ctx.clip();
  let n = 7;
  const rand = () => ((n = (n * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 90; i++) {
    const side = i % 2;
    const y = side ? H + 16 + rand() * 30 : -RAIL + rand() * 30;
    const x = -RAIL + rand() * W;
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(255, 214, 160, 0.06)' : 'rgba(20, 8, 0, 0.12)';
    ctx.lineWidth = 0.6 + rand();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + 60, y + rand() * 4 - 2, x + 140, y + rand() * 4 - 2, x + 160 + rand() * 160, y);
    ctx.stroke();
  }
  ctx.restore();
  // A thin gold line around, and a lit top edge
  box(1.2, 33);
  ctx.strokeStyle = 'rgba(255, 226, 180, 0.28)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  box(22, 16);
  ctx.strokeStyle = look.inlay;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // The bed under everything
  ctx.fillStyle = look.bed;
  ctx.beginPath();
  ctx.roundRect(BACK - 3, BACK - 3, W - 2 * (BACK - 3), H - 2 * (BACK - 3), 8);
  ctx.fill();
  const cloth = ctx.createRadialGradient(W / 2, H * 0.44, 60, W / 2, H / 2, W * 0.62);
  cloth.addColorStop(0, look.cloth[0]);
  cloth.addColorStop(0.55, look.cloth[1]);
  cloth.addColorStop(1, look.cloth[2]);
  ctx.fillStyle = cloth;
  ctx.fillRect(-4, -4, W + 8, H + 8);
  // The table's own picture, woven faintly into the cloth
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();
  ctx.translate(W / 2, H / 2);
  ctx.globalAlpha = look.faint;
  ctx.fillStyle = ctx.strokeStyle = look.ink;
  ctx.lineWidth = 2;
  look.motif(ctx);
  ctx.restore();
  // Head line and spots
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(HEAD_X, 0);
  ctx.lineTo(HEAD_X, H);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  for (const x of [HEAD_X, W - 250]) {
    ctx.beginPath();
    ctx.arc(x, H / 2, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cushions: a soft shadow on the cloth, then the rubber with a lit nose
  for (const poly of CUSHIONS) {
    const path = () => {
      ctx.beginPath();
      poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
    };
    const [a, b, c, d] = poly;
    const g = ctx.createLinearGradient((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[1] === b[1] ? (a[0] + b[0]) / 2 : (c[0] + d[0]) / 2, a[1] === b[1] ? c[1] : (a[1] + b[1]) / 2);
    g.addColorStop(0, look.cushion[0]);
    g.addColorStop(0.2, look.cushion[1]);
    g.addColorStop(1, look.cushion[2]);
    ctx.save();
    ctx.shadowColor = 'rgba(0, 16, 24, 0.55)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    path();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = look.nose;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.stroke();
  }

  // Pockets: a brass lip, a leather ring, and a drop into the dark
  for (const p of POCKETS) {
    const lip = ctx.createLinearGradient(p.x - 30, p.y - 30, p.x + 30, p.y + 30);
    lip.addColorStop(0, look.metal[0]);
    lip.addColorStop(0.5, look.metal[1]);
    lip.addColorStop(1, look.metal[2]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r + 4.5, 0, Math.PI * 2);
    ctx.fillStyle = lip;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r + 1.5, 0, Math.PI * 2);
    ctx.fillStyle = '#1b120c';
    ctx.fill();
    const hole = ctx.createRadialGradient(p.x, p.y + 5, 3, p.x, p.y, p.r);
    hole.addColorStop(0, '#000');
    hole.addColorStop(0.75, '#04070a');
    hole.addColorStop(1, '#131a1f');
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = hole;
    ctx.fill();
  }
  // Pearl sights on the wood
  const pearl = (x: number, y: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = 'rgba(255, 241, 214, 0.85)';
    ctx.fillRect(-2.6, -2.6, 5.2, 5.2);
    ctx.restore();
  };
  for (let i = 1; i < 8; i++) if (i !== 4) for (const y of [-RAIL + 12, H + RAIL - 12]) pearl((W / 8) * i, y);
  for (let i = 1; i < 4; i++) for (const x of [-RAIL + 12, W + RAIL - 12]) pearl(x, (H / 4) * i);
}

let tableArt: HTMLCanvasElement | null = null;
let tableScale = 0;
let tableLook: TableLook = TABLES[0];
/** A whole table on a small canvas of its own, for picking one. */
export function smallTable(look: TableLook, width: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const k = width / (W + RAIL * 2);
  c.width = Math.round(width);
  c.height = Math.round((H + RAIL * 2) * k);
  const x = c.getContext('2d')!;
  x.scale(k, k);
  x.translate(RAIL, RAIL);
  paintTable(x, look);
  return c;
}
/** The table, painted once per size and look. ctx is already in table units. */
export function drawTable(ctx: CanvasRenderingContext2D, scale: number, look: TableLook): void {
  if (!tableArt || look !== tableLook || Math.abs(scale - tableScale) > 0.001) {
    tableArt = document.createElement('canvas');
    tableArt.width = Math.ceil((W + RAIL * 2) * scale);
    tableArt.height = Math.ceil((H + RAIL * 2) * scale);
    const c = tableArt.getContext('2d')!;
    c.scale(scale, scale);
    c.translate(RAIL, RAIL);
    paintTable(c, look);
    tableScale = scale;
    tableLook = look;
  }
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 40 * scale;
  ctx.shadowOffsetY = 14 * scale;
  ctx.drawImage(tableArt, -RAIL, -RAIL, W + RAIL * 2, H + RAIL * 2);
  ctx.restore();
}

// ---------- Balls ----------
type V3 = [number, number, number];
const GLYPH = 64;
const glyphs = new Map<number, Uint8ClampedArray>();
/** The number of a ball as a small picture, read pixel by pixel while painting it onto the sphere. */
function glyph(id: number): Uint8ClampedArray {
  let g = glyphs.get(id);
  if (!g) {
    const c = document.createElement('canvas');
    c.width = c.height = GLYPH;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.fillStyle = '#fff';
    x.fillRect(0, 0, GLYPH, GLYPH);
    x.fillStyle = '#000';
    x.font = `800 ${id > 9 ? 36 : 44}px system-ui, sans-serif`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(String(id), GLYPH / 2, GLYPH / 2 + 2);
    if (id === 6 || id === 9) x.fillRect(GLYPH / 2 - 10, GLYPH - 13, 20, 4);
    const data = x.getImageData(0, 0, GLYPH, GLYPH).data;
    g = new Uint8ClampedArray(GLYPH * GLYPH);
    for (let i = 0; i < g.length; i++) g[i] = data[i * 4];
    glyphs.set(id, g);
  }
  return g;
}
const rgb = (hex: string): V3 => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as V3;
const IVORY: V3 = [248, 245, 236];

/** One ball's picture. It keeps which way the ball is turned and repaints only when that changed. */
export class BallArt {
  private readonly canvas = document.createElement('canvas');
  /** The number's middle, its right, and its down, as directions on the table (x, y, and up towards you). */
  private pole: V3;
  private right: V3;
  private down: V3;
  private fresh = false;
  private size = 0;
  private rotated = false;

  constructor(
    readonly id: number,
    sideways = false,
  ) {
    // Numbers start facing up, each tipped its own way.
    const a = id * 2.4;
    const tip = id ? 0.35 : 0;
    this.pole = [Math.cos(a) * Math.sin(tip), Math.sin(a) * Math.sin(tip), Math.cos(tip)];
    this.right = sideways ? [0, -1, 0] : [1, 0, 0];
    this.down = sideways ? [1, 0, 0] : [0, 1, 0];
    this.square();
  }
  private square(): void {
    const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const unit = (a: V3): V3 => {
      const l = Math.sqrt(dot(a, a)) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    };
    const without = (a: V3, b: V3): V3 => {
      const k = dot(a, b);
      return [a[0] - k * b[0], a[1] - k * b[1], a[2] - k * b[2]];
    };
    this.pole = unit(this.pole);
    this.right = unit(without(this.right, this.pole));
    this.down = unit(without(without(this.down, this.pole), this.right));
  }

  /** Turns the ball as it rolls by dx, dy over the cloth and spins by side (all distances on its surface). */
  roll(dx: number, dy: number, side: number): void {
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < 1e-4 && Math.abs(side) < 1e-4) return;
    const c = Math.cos(d / R);
    const s = Math.sin(d / R);
    const ux = d ? dx / d : 0;
    const uy = d ? dy / d : 0;
    const zc = Math.cos(side / R);
    const zs = Math.sin(side / R);
    for (const v of [this.pole, this.right, this.down]) {
      const a = v[0] * ux + v[1] * uy;
      const na = a * c + v[2] * s;
      const nz = v[2] * c - a * s;
      const x = v[0] + (na - a) * ux;
      const y = v[1] + (na - a) * uy;
      v[0] = x * zc - y * zs;
      v[1] = x * zs + y * zc;
      v[2] = nz;
    }
    this.square();
    this.fresh = false;
  }

  /** The ball at a radius in screen pixels. rotated is the table on its side. */
  picture(radius: number, rotated: boolean): HTMLCanvasElement {
    const size = Math.ceil(radius * 2) + 2;
    if (this.fresh && size === this.size && rotated === this.rotated) return this.canvas;
    this.fresh = true;
    this.size = size;
    this.rotated = rotated;
    this.canvas.width = this.canvas.height = size;
    const ctx = this.canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const out = img.data;
    const { id, pole, right, down } = this;
    const base = id ? rgb(colorOf(id)) : IVORY;
    const num = id ? glyph(id) : null;
    const mid = size / 2;
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const sx = (px + 0.5 - mid) / radius;
        const sy = (py + 0.5 - mid) / radius;
        const d2 = sx * sx + sy * sy;
        const edge = (1 - Math.sqrt(d2)) * radius + 0.5;
        if (edge <= 0) continue;
        const nz = Math.sqrt(Math.max(0, 1 - d2));
        const wx = rotated ? sy : sx;
        const wy = rotated ? -sx : sy;
        const p = wx * pole[0] + wy * pole[1] + nz * pole[2];
        let r = wx * right[0] + wy * right[1] + nz * right[2];
        const q = wx * down[0] + wy * down[1] + nz * down[2];
        const off = r * r + q * q;
        let col: V3 = id > 8 && Math.abs(q) > 0.56 ? IVORY : base;
        let dark = 1;
        if (num && off < 0.25) {
          col = IVORY;
          if (p < 0) r = -r; // the number reads the right way round on both sides
          const gx = Math.min(GLYPH - 1, Math.max(0, Math.floor((r / 0.92 + 0.5) * GLYPH)));
          const gy = Math.min(GLYPH - 1, Math.max(0, Math.floor((q / 0.92 + 0.5) * GLYPH)));
          dark = 0.1 + 0.9 * (num[gy * GLYPH + gx] / 255);
        } else if (!num && (off < 0.022 || 1 - r * r < 0.022 || 1 - q * q < 0.022)) {
          col = [206, 60, 52]; // the white's six dots show how it spins
        }
        const light = 0.42 + 0.66 * Math.max(0, -0.38 * sx - 0.5 * sy + 0.78 * nz);
        const h = Math.max(0, -0.21 * sx - 0.27 * sy + 0.94 * nz);
        const shine = 215 * Math.pow(h, 90) + 26 * Math.pow(h, 8);
        const i = (py * size + px) * 4;
        out[i] = col[0] * light * dark + shine;
        out[i + 1] = col[1] * light * dark + shine;
        out[i + 2] = col[2] * light * dark + shine;
        out[i + 3] = 255 * Math.min(1, edge);
      }
    }
    ctx.putImageData(img, 0, 0);
    return this.canvas;
  }
}

let shadowArt: HTMLCanvasElement | null = null;
/** A soft shadow under a ball. ctx is in table units. */
export function drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number, k = 1): void {
  if (!shadowArt) {
    shadowArt = document.createElement('canvas');
    shadowArt.width = shadowArt.height = 64;
    const c = shadowArt.getContext('2d')!;
    const g = c.createRadialGradient(32, 32, 8, 32, 32, 32);
    g.addColorStop(0, 'rgba(0, 14, 20, 0.62)');
    g.addColorStop(0.55, 'rgba(0, 14, 20, 0.36)');
    g.addColorStop(1, 'rgba(0, 14, 20, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  }
  const r = R * 1.5 * k;
  ctx.drawImage(shadowArt, x - r + 3, y - r + 4.5, r * 2, r * 2);
}

// ---------- The cue and the aim lines (ctx in table units) ----------
export const CUE_LENGTH = 470;
export function drawCue(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, back: number, alpha = 1): void {
  const LEN = CUE_LENGTH;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle + Math.PI); // along the stick, away from the ball
  ctx.globalAlpha = alpha;
  const from = R + 5 + back;
  const taper = (dy: number, grow = 0) => {
    ctx.beginPath();
    ctx.moveTo(from, -2.6 - grow + dy);
    ctx.lineTo(from + LEN, -5.6 - grow + dy);
    ctx.quadraticCurveTo(from + LEN + 5, dy, from + LEN, 5.6 + grow + dy);
    ctx.lineTo(from, 2.6 + grow + dy);
    ctx.closePath();
  };
  taper(9, 1);
  ctx.fillStyle = 'rgba(0, 12, 18, 0.28)';
  ctx.fill();
  const g = ctx.createLinearGradient(from, 0, from + LEN, 0);
  g.addColorStop(0, '#5fb4c4'); // chalked tip
  g.addColorStop(0.012, '#5fb4c4');
  g.addColorStop(0.013, '#fbf6e8'); // ferrule
  g.addColorStop(0.045, '#fbf6e8');
  g.addColorStop(0.046, '#e6c48d'); // shaft
  g.addColorStop(0.55, '#cf9f5f');
  g.addColorStop(0.551, '#e9c069'); // gold ring
  g.addColorStop(0.565, '#e9c069');
  g.addColorStop(0.566, '#123b49'); // sea blue wrap
  g.addColorStop(0.82, '#0d2c37');
  g.addColorStop(0.821, '#e9c069');
  g.addColorStop(0.835, '#e9c069');
  g.addColorStop(0.836, '#5a2f1a');
  g.addColorStop(1, '#321708');
  taper(0);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(from + 4, -1.3);
  ctx.lineTo(from + LEN - 4, -3);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();
}

/** Thin lines, the same on every screen: px is one screen pixel in table units. */
export function drawAimLines(ctx: CanvasRenderingContext2D, cue: Ball, pv: Preview, legal: boolean, px: number): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const main = legal ? 'rgba(255, 255, 255, 0.62)' : 'rgba(255, 132, 118, 0.85)';
  const line = (pts: Array<{ x: number; y: number }>, color: string | CanvasGradient) => {
    if (pts.length < 2) return;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  ctx.lineWidth = px;
  const d = Math.hypot(pv.x - cue.x, pv.y - cue.y) || 1;
  const ux = (pv.x - cue.x) / d;
  const uy = (pv.y - cue.y) / d;
  if (d > R * 2) {
    // It fades out a little way from the white; the ring says where it hits
    const long = Math.min(d - R, R + 150);
    const fade = ctx.createLinearGradient(cue.x + ux * R, cue.y + uy * R, cue.x + ux * long, cue.y + uy * long);
    fade.addColorStop(0, main);
    fade.addColorStop(1, legal ? 'rgba(255, 255, 255, 0)' : 'rgba(255, 132, 118, 0)');
    line([{ x: cue.x + ux * R, y: cue.y + uy * R }, { x: cue.x + ux * long, y: cue.y + uy * long }], fade);
  }
  ctx.beginPath();
  ctx.arc(pv.x, pv.y, R - 1.5, 0, Math.PI * 2);
  ctx.strokeStyle = main;
  ctx.stroke();
  if (!legal) {
    // A crossed ring: this ball is not yours to hit first.
    ctx.beginPath();
    ctx.moveTo(pv.x - R * 0.5, pv.y - R * 0.5);
    ctx.lineTo(pv.x + R * 0.5, pv.y + R * 0.5);
    ctx.stroke();
  } else {
    line(pv.object, 'rgba(255, 224, 138, 0.9)');
    line(pv.white, 'rgba(255, 255, 255, 0.4)');
  }
  ctx.restore();
}
