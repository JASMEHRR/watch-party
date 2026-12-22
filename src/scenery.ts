// The moving scenes behind everything. Each theme is one function that paints a moment in time, so nothing needs
// keeping between frames. The loop holds still while a film, a share or a game is on, in a hidden tab, and with
// Calm motion, and it draws less often on a slow computer.
type C = CanvasRenderingContext2D;
type Scene = (c: C, w: number, h: number, t: number, u: number) => void;

/** Something hung in the far distance, behind the ships: the clock on the TV home. base is how far down its foot is. */
type Hang = (c: C, w: number, h: number, base: number) => void;
let hung: Hang | null = null;
const hang: Hang = (c, w, h, base) => hung?.(c, w, h, base);

const TAU = Math.PI * 2;
const { sin, cos, PI, floor, min, max, abs, sqrt } = Math;
const clamp = (v: number, a = 0, b = 1) => max(a, min(b, v));
const rnd = (n: number) => {
  const v = sin(n * 127.1 + 11.7) * 43758.5453;
  return v - floor(v);
};
const wrap = (v: number, size: number) => ((v % size) + size) % size;

function sky(c: C, w: number, h: number, stops: [number, string][]): void {
  const g = c.createLinearGradient(0, 0, 0, h);
  for (const [at, color] of stops) g.addColorStop(at, color);
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}

// Soft round lights, drawn once each and then stamped
const glows = new Map<string, HTMLCanvasElement>();
function glow(c: C, x: number, y: number, r: number, rgb: string, a = 1): void {
  let g = glows.get(rgb);
  if (!g) {
    g = document.createElement('canvas');
    g.width = g.height = 128;
    const k = g.getContext('2d')!;
    const f = k.createRadialGradient(64, 64, 0, 64, 64, 64);
    f.addColorStop(0, `rgba(${rgb},1)`);
    f.addColorStop(0.35, `rgba(${rgb},.42)`);
    f.addColorStop(1, `rgba(${rgb},0)`);
    k.fillStyle = f;
    k.fillRect(0, 0, 128, 128);
    glows.set(rgb, g);
  }
  c.globalAlpha = clamp(a);
  c.drawImage(g, x - r, y - r, r * 2, r * 2);
  c.globalAlpha = 1;
}
function dot(c: C, x: number, y: number, r: number): void {
  c.moveTo(x + r, y);
  c.arc(x, y, r, 0, TAU);
}

// ---------- Water ----------
interface Swell {
  y: number;
  amp: number;
  len: number;
  speed: number;
  top: string;
  low: string;
  crest?: string;
}
const lift = (s: Swell, x: number, t: number) =>
  s.y + s.amp * (0.62 * sin(x / s.len - t * s.speed) + 0.3 * sin(x / (s.len * 0.43) - t * s.speed * 1.5 + s.y) + 0.12 * sin(x / (s.len * 0.17) - t * 2.1));
function water(c: C, w: number, h: number, t: number, s: Swell): void {
  c.beginPath();
  for (let x = 0; x <= w + 12; x += 12) c.lineTo(x, lift(s, x, t));
  if (s.crest) {
    c.strokeStyle = s.crest;
    c.lineWidth = 2.4;
    c.stroke();
  }
  c.lineTo(w + 12, h);
  c.lineTo(0, h);
  const g = c.createLinearGradient(0, s.y - s.amp, 0, min(h, s.y + h * 0.3));
  g.addColorStop(0, s.top);
  g.addColorStop(1, s.low);
  c.fillStyle = g;
  c.fill();
}
/** Light lying on the water under the sun or moon */
function glitter(c: C, x: number, y0: number, y1: number, t: number, rgb: string, wide: number): void {
  c.fillStyle = `rgb(${rgb})`;
  for (let i = 0; i < 46; i++) {
    const k = i / 46;
    const spread = wide * (0.25 + k);
    const px = x + (rnd(i) - 0.5) * 2 * spread + sin(t * 0.9 + i * 2.4) * 9;
    c.globalAlpha = 0.6 * max(0, sin(t * (1.2 + rnd(i + 60)) + i * 1.9)) * (1 - k * 0.5);
    c.fillRect(px, y0 + (y1 - y0) * k, 10 + k * 34 * rnd(i + 9), 1.6 + k * 2.2);
  }
  c.globalAlpha = 1;
}

// ---------- Things that sail, fly and swim ----------
const PUFFS = [[-78, 0, 30], [-44, -20, 38], [0, -36, 50], [46, -18, 40], [82, 0, 28]];
function cloud(c: C, x: number, y: number, s: number, light: string, shade: string): void {
  for (const [col, dy] of [[shade, 0], [light, -7]] as const) {
    c.fillStyle = col;
    c.beginPath();
    for (const [a, b, r] of PUFFS) dot(c, x + a * s, y + (b + dy) * s, r * s);
    c.roundRect(x - 104 * s, y - (6 - dy) * s, 210 * s, 34 * s, 17 * s);
    c.fill();
  }
}
const h0 = (c: C) => c.canvas.height / c.getTransform().a;
function clouds(c: C, w: number, t: number, n: number, y0: number, y1: number, s: number, speed: number, light: string, shade: string, seed = 0): void {
  const span = w + 300 * s * 2;
  // On a phone the title sits right on top of them
  c.globalAlpha = h0(c) > w ? 0.34 : 1;
  for (let i = 0; i < n; i++) {
    const k = i + seed;
    cloud(c, wrap((i / n + rnd(k) * 0.12) * span + t * speed * (0.7 + rnd(k + 5) * 0.6), span) - 300 * s, y0 + (y1 - y0) * rnd(k + 21), s * (0.6 + rnd(k + 40) * 0.6), light, shade);
  }
  c.globalAlpha = 1;
}
/** A wall of cloud from edge to edge, bumps up (a sea of cloud) or down (a storm ceiling) */
function bank(c: C, w: number, h: number, t: number, y: number, s: number, speed: number, light: string, deep: string, seed: number, down = false): void {
  const step = 62 * s;
  const shift = wrap(t * speed, step);
  const first = floor((t * speed) / step);
  const bump = (i: number) => {
    const k = i - first + seed;
    return { x: i * step + shift, r: (40 + rnd(k) * 38) * s, y: y + (rnd(k + 0.5) - 0.5) * 22 * s + sin(t * 0.35 + k) * 3 * s };
  };
  const edge = down ? -1 : 1;
  const n = floor(w / step) + 3;
  const g = c.createLinearGradient(0, y - edge * 60 * s, 0, y + edge * h * 0.2);
  g.addColorStop(0, light);
  g.addColorStop(1, deep);
  c.fillStyle = g;
  c.beginPath();
  for (let i = -2; i < n; i++) {
    const b = bump(i);
    dot(c, b.x, b.y, b.r);
  }
  if (down) c.rect(0, 0, w, y);
  else c.rect(0, y, w, h);
  c.fill();
}
function birds(c: C, w: number, y: number, t: number, n: number, size: number, color: string): void {
  if (h0(c) > w) return; // they would fly through the title on a phone
  c.strokeStyle = color;
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const s = size * (0.7 + rnd(i + 3) * 0.6);
    const x = wrap(rnd(i) * w + t * (16 + rnd(i + 7) * 14), w + 160) - 80;
    const by = y + rnd(i + 11) * 90 + sin(t * 0.6 + i * 2) * 12;
    // A few beats, then a glide
    const beat = sin(t * 7 + i * 1.7) * (0.35 + 0.65 * clamp(sin(t * 0.7 + i * 2.3) * 2));
    c.lineWidth = max(1.4, s * 0.16);
    c.beginPath();
    c.moveTo(x - s * 1.5, by - s * (0.25 + beat * 0.7));
    c.quadraticCurveTo(x - s * 0.7, by - s * (0.75 + beat * 0.35), x, by);
    c.quadraticCurveTo(x + s * 0.7, by - s * (0.75 + beat * 0.35), x + s * 1.5, by - s * (0.25 + beat * 0.7));
    c.stroke();
  }
}
interface Paint {
  hull: string;
  trim: string;
  sail: string;
  shade: string;
  flag: string;
  lamp?: number;
}
function ship(c: C, x: number, y: number, s: number, tilt: number, t: number, p: Paint): void {
  c.save();
  c.translate(x, y);
  c.rotate(tilt);
  c.scale(s, s);
  c.strokeStyle = p.hull;
  c.lineWidth = 6;
  c.lineCap = 'round';
  c.beginPath();
  for (const [a, b, d, e] of [[-46, -30, -46, -186], [44, -28, 44, -214], [124, -40, 184, -78]]) {
    c.moveTo(a, b);
    c.lineTo(d, e);
  }
  c.stroke();
  const puff = 15 + sin(t * 1.3) * 5;
  const sail = (a: number, b: number, w: number, h: number, col: string) => {
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(a - w, b);
    c.quadraticCurveTo(a, b - 7, a + w, b);
    c.quadraticCurveTo(a + w + puff, b + h / 2, a + w * 0.94, b + h);
    c.quadraticCurveTo(a, b + h - 13, a - w * 0.94, b + h);
    c.quadraticCurveTo(a - w + puff, b + h / 2, a - w, b);
    c.fill();
  };
  sail(-46, -178, 40, 56, p.sail);
  sail(-46, -116, 50, 70, p.shade);
  sail(44, -204, 44, 64, p.sail);
  sail(44, -134, 57, 84, p.shade);
  c.fillStyle = p.sail;
  c.beginPath();
  c.moveTo(66, -150);
  c.quadraticCurveTo(110, -120, 178, -76);
  c.quadraticCurveTo(120, -84, 104, -46);
  c.fill();
  c.fillStyle = p.flag;
  c.beginPath();
  c.moveTo(44, -216);
  c.quadraticCurveTo(66, -228 + sin(t * 5) * 5, 90, -217 + sin(t * 5 + 1) * 6);
  c.lineTo(44, -201);
  c.fill();
  c.fillStyle = p.hull;
  c.beginPath();
  c.moveTo(-126, -42);
  c.quadraticCurveTo(-106, 26, -60, 34);
  c.lineTo(70, 34);
  c.quadraticCurveTo(116, 22, 146, -50);
  c.quadraticCurveTo(60, -24, -126, -42);
  c.fill();
  c.fillStyle = p.trim;
  c.beginPath();
  c.moveTo(-122, -30);
  c.quadraticCurveTo(50, -10, 140, -36);
  c.lineTo(132, -20);
  c.quadraticCurveTo(40, 6, -115, -13);
  c.fill();
  if (p.lamp) {
    for (const [a, b] of [[-116, -56], [-14, 4], [28, 6], [70, 1]]) {
      glow(c, a, b, 34, '255,196,96', p.lamp * (0.75 + 0.25 * sin(t * 5 + a)));
      c.fillStyle = '#ffeab4';
      c.beginPath();
      dot(c, a, b, 5);
      c.fill();
    }
  }
  c.restore();
}
/** A ship riding a swell: height and lean come from the water under it */
function sailing(c: C, x: number, s: number, t: number, sea: Swell, p: Paint, lean = 1): void {
  const a = lift(sea, x - 70 * s, t);
  const b = lift(sea, x + 70 * s, t);
  ship(c, x, (a + b) / 2 + 4 * s, s, Math.atan2(b - a, 140 * s) * lean + sin(t * 0.9) * 0.02, t, p);
}
function dolphins(c: C, w: number, t: number, sea: Swell, s: number, back: string, belly: string, spray: string, keepOff = -1e4): void {
  const every = 8;
  const n = floor(t / every);
  let x0 = w * (0.06 + rnd(n) * 0.42);
  // Never through the ship
  if (abs(x0 + 180 * s - keepOff) < 330 * s) x0 = keepOff > w * 0.4 ? keepOff - 560 * s : keepOff + 190 * s;
  for (let i = 0; i < 3; i++) {
    const p = ((t % every) - i * 0.34) / 1.7;
    if (p < 0 || p > 1.35) continue;
    const reach = 230 * s;
    const x = x0 + i * 64 * s + p * reach;
    const base = lift(sea, x, t) + 14 * s;
    if (p <= 1) {
      c.save();
      c.translate(x, base - sin(p * PI) * 120 * s);
      c.rotate(Math.atan2(-cos(p * PI) * 120 * PI, 230) * 0.8);
      c.scale(s, s);
      c.fillStyle = back;
      c.beginPath();
      c.moveTo(-48, 2);
      c.quadraticCurveTo(-12, -26, 26, -12);
      c.quadraticCurveTo(40, -8, 54, 0);
      c.quadraticCurveTo(20, 16, -48, 2);
      c.moveTo(-6, -16);
      c.quadraticCurveTo(-16, -34, -26, -34);
      c.lineTo(-22, -12);
      c.moveTo(-44, 2);
      c.lineTo(-68, -12);
      c.lineTo(-60, 2);
      c.lineTo(-70, 14);
      c.fill();
      c.fillStyle = belly;
      c.beginPath();
      c.moveTo(-30, 4);
      c.quadraticCurveTo(12, 14, 46, 1);
      c.quadraticCurveTo(10, 5, -30, 4);
      c.fill();
      c.restore();
    }
    // Drops where it leaves and where it lands
    c.fillStyle = spray;
    c.beginPath();
    for (const at of [0, 1]) {
      const q = (p - at) / 0.35;
      if (q < 0 || q > 1) continue;
      for (let k = 0; k < 9; k++) {
        const side = (rnd(k + i * 9) - 0.5) * 84 * s;
        dot(c, x0 + i * 64 * s + at * reach + side * q, base - (46 + rnd(k) * 40) * s * q * (1.35 - q) * 1.6, 2.6 * s * (1 - q) + 0.4);
      }
    }
    c.fill();
  }
}
function isle(c: C, x: number, y: number, s: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x - 190 * s, y + 3);
  for (const [a, b] of [[-150, -26], [-104, -70], [-66, -52], [-20, -112], [26, -62], [60, -76], [118, -24], [180, 3]]) c.lineTo(x + a * s, y + b * s);
  c.fill();
}
function palm(c: C, x: number, y: number, s: number, lean: number, t: number, trunk: string, leaf: string, leaf2: string): void {
  const sway = sin(t * 0.9 + x) * 7 + sin(t * 2.3 + x * 2) * 2;
  const tx = x + (lean + sway) * s;
  const ty = y - 128 * s;
  c.strokeStyle = trunk;
  c.lineCap = 'round';
  c.lineWidth = 9 * s;
  c.beginPath();
  c.moveTo(x, y);
  c.quadraticCurveTo(x + lean * 0.15 * s, y - 70 * s, tx, ty);
  c.stroke();
  for (let i = 0; i < 8; i++) {
    const a = -PI * 0.98 + (i / 7) * PI * 0.96 + sin(t * 1.4 + i * 1.3 + x) * 0.07;
    const len = (62 + (i % 2) * 14) * s;
    const ex = tx + cos(a) * len;
    const ey = ty + sin(a) * len * 0.45 + 30 * s * abs(cos(a));
    c.fillStyle = i % 2 ? leaf : leaf2;
    c.beginPath();
    c.moveTo(tx, ty);
    c.quadraticCurveTo(tx + cos(a) * len * 0.55, ty + sin(a) * len * 0.75 - 14 * s, ex, ey);
    c.quadraticCurveTo(tx + cos(a) * len * 0.5, ty + sin(a) * len * 0.3 + 6 * s, tx, ty);
    c.fill();
  }
  c.fillStyle = trunk;
  c.beginPath();
  dot(c, tx - 5 * s, ty + 5 * s, 6 * s);
  dot(c, tx + 7 * s, ty + 6 * s, 6 * s);
  c.fill();
}

// ---------- The scenes ----------
const swells = (h: number, u: number, from: number, rows: [string, string, string?][], amp: number, speed = 1): Swell[] =>
  rows.map(([top, low, crest], i) => {
    const k = i / (rows.length - 1);
    return { y: h * (from + (0.97 - from) * k * 0.92) + 12 * u, amp: amp * u * (0.35 + k * 1.1), len: (120 + k * 190) * u, speed: (0.55 + k * 0.5) * speed, top, low, crest };
  });

const voyage: Scene = (c, w, h, t, u) => {
  sky(c, w, h, [[0, '#1a62bf'], [0.35, '#4793e2'], [0.62, '#b4dcf6'], [1, '#b4dcf6']]);
  const sx = hung ? w * 0.9 : w > h ? w * 0.53 : w * 0.86;
  glow(c, sx, h * 0.15, 300 * u, '255,244,206', 0.75 + 0.1 * sin(t * 0.7));
  c.fillStyle = '#fffbe9';
  c.beginPath();
  dot(c, sx, h * 0.15, 44 * u);
  c.fill();
  clouds(c, w, t, 6, h * 0.05, h * 0.18, 0.55 * u, 5, 'rgba(255,255,255,.5)', 'rgba(150,195,236,.5)');
  clouds(c, w, t, 3, h * 0.09, h * 0.24, 1.05 * u, 12, 'rgba(255,255,255,.62)', 'rgba(140,188,232,.55)', 30);
  isle(c, w * 0.31, h * 0.63, 0.62 * u, '#7fb2de');
  isle(c, w * 0.93, h * 0.63, 0.9 * u, '#6fa6d6');
  birds(c, w, h * 0.12, t, 7, 11 * u, 'rgba(255,255,255,.9)');
  hang(c, w, h, 0.63);
  c.fillStyle = '#4aa0e0';
  c.fillRect(0, h * 0.625, w, h);
  const sea = swells(h, u, 0.63, [['#4ba3e3', '#3389cf', 'rgba(255,255,255,.35)'], ['#3f98dc', '#2a7dc4', 'rgba(255,255,255,.3)'], ['#2f86cf', '#1f6cb2', 'rgba(255,255,255,.38)'], ['#2173bd', '#14569a', 'rgba(255,255,255,.42)'], ['#145c9f', '#0b3d74', 'rgba(255,255,255,.5)']], 30);
  water(c, w, h, t, sea[0]);
  glitter(c, sx, h * 0.65, h * 0.8, t, '255,250,220', 90 * u);
  water(c, w, h, t, sea[1]);
  const vx = wrap(w * 0.53 + (t * w) / 110, w * 1.4) - w * 0.2;
  sailing(c, vx, 0.66 * u, t, sea[2], { hull: '#5b2c1c', trim: '#96502f', sail: '#fff6e2', shade: '#ffe6bd', flag: '#e8573f' });
  water(c, w, h, t, sea[2]);
  dolphins(c, w, t, sea[3], 0.95 * u, '#2f5f8f', '#d3e8f6', 'rgba(255,255,255,.9)', vx);
  water(c, w, h, t, sea[3]);
  water(c, w, h, t, sea[4]);
};

// Stripes of colour, stamped side by side to make curtains of light
const curtains: HTMLCanvasElement[] = [];
function curtain(i: number): HTMLCanvasElement {
  if (!curtains[i]) {
    const k = document.createElement('canvas');
    k.width = 1;
    k.height = 128;
    const x = k.getContext('2d')!;
    const g = x.createLinearGradient(0, 0, 0, 128);
    const [hi, lo] = [['120,92,255', '70,255,176'], ['255,96,190', '92,190,255']][i];
    g.addColorStop(0, `rgba(${hi},0)`);
    g.addColorStop(0.45, `rgba(${hi},.5)`);
    g.addColorStop(0.86, `rgba(${lo},1)`);
    g.addColorStop(1, `rgba(${lo},0)`);
    x.fillStyle = g;
    x.fillRect(0, 0, 1, 128);
    curtains[i] = k;
  }
  return curtains[i];
}
function stars(c: C, w: number, h: number, t: number, n: number): void {
  c.fillStyle = '#fff';
  for (let i = 0; i < n; i++) {
    c.globalAlpha = (0.25 + 0.75 * abs(sin(t * (0.4 + rnd(i + 5) * 0.9) + i))) * (1 - rnd(i + 900) * 0.7);
    const r = 0.8 + rnd(i + 70) * 1.7;
    c.fillRect(rnd(i + 200) * w, rnd(i + 400) * h, r, r);
  }
  c.globalAlpha = 1;
}
const night: Scene = (c, w, h, t, u) => {
  sky(c, w, h, [[0, '#040818'], [0.4, '#0b1a3c'], [0.64, '#1c3566'], [1, '#1c3566']]);
  stars(c, w, h * 0.6, t, 170);
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 2; i++) {
    for (let x = 0; x < w; x += 6) {
      const n = sin(x * 0.0036 + t * 0.13 + i * 2) + 0.5 * sin(x * 0.0094 - t * 0.21 + i);
      const y = h * (0.42 - i * 0.12) + n * h * 0.07;
      const tall = h * (0.34 + 0.07 * sin(x * 0.013 + t * 0.4 + i * 3));
      c.globalAlpha = clamp(0.3 + 0.27 * sin(x * 0.0061 - t * 0.24 + i * 2.2) + 0.12 * sin(x * 0.041 + t * 1.1) + 0.06 * sin(x * 0.11 - t * 1.7));
      c.drawImage(curtain(i), x, y - tall, 6, tall);
    }
  }
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
  const p = (t % 7) / 0.9;
  if (p < 1) {
    const n = floor(t / 7);
    const x = w * (0.1 + rnd(n) * 0.7) + p * 260 * u;
    const y = h * (0.05 + rnd(n + 9) * 0.2) + p * 90 * u;
    const g = c.createLinearGradient(x, y, x - 130 * u, y - 45 * u);
    g.addColorStop(0, `rgba(255,255,255,${sin(p * PI)})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.strokeStyle = g;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x - 130 * u, y - 45 * u);
    c.stroke();
  }
  const mx = hung ? w * 0.9 : w > h ? w * 0.5 : w * 0.8;
  glow(c, mx, h * 0.17, 210 * u, '214,224,255', 0.5);
  c.fillStyle = '#f8f1da';
  c.beginPath();
  dot(c, mx, h * 0.17, 40 * u);
  c.fill();
  c.fillStyle = 'rgba(196,184,150,.4)';
  c.beginPath();
  for (const [a, b, r] of [[-12, -8, 9], [12, 9, 12], [9, -17, 5], [-10, 17, 6]]) dot(c, mx + a * u, h * 0.17 + b * u, r * u);
  c.fill();
  hang(c, w, h, 0.63);
  isle(c, w * 0.12, h * 0.63, 0.9 * u, '#10214a');
  const sea = swells(h, u, 0.63, [['#1d3a70', '#142b58'], ['#17305f', '#0f2249', 'rgba(150,190,255,.22)'], ['#10244c', '#0a1938', 'rgba(110,240,230,.3)'], ['#0a1936', '#040b1c', 'rgba(110,250,235,.5)']], 24, 0.75);
  water(c, w, h, t, sea[0]);
  glitter(c, mx, h * 0.65, h * 0.82, t, '240,236,214', 70 * u);
  const x = wrap(w * 0.4 + (t * w) / 130, w * 1.4) - w * 0.2;
  sailing(c, x, 0.6 * u, t, sea[1], { hull: '#170d10', trim: '#38211b', sail: '#5d6288', shade: '#4a4f78', flag: '#b2463c', lamp: 1 });
  water(c, w, h, t, sea[1]);
  glow(c, x, lift(sea[1], x, t) + 34 * u, 90 * u, '255,180,90', 0.28);
  water(c, w, h, t, sea[2]);
  water(c, w, h, t, sea[3]);
  // The sea glows where it is stirred
  for (let i = 0; i < 34; i++) {
    const gx = wrap(rnd(i) * w - t * 9, w);
    glow(c, gx, lift(sea[3], gx, t) + rnd(i + 30) * 70 * u, 7 * u, '110,255,236', 0.55 * max(0, sin(t * 1.3 + i * 2.1)));
  }
};

const straw: Scene = (c, w, h, t, u) => {
  sky(c, w, h, [[0, '#0a74da'], [0.4, '#3fb2f7'], [0.6, '#b8ebfd'], [1, '#b8ebfd']]);
  const sx = hung ? w * 0.9 : w > h ? w * 0.56 : w * 0.88;
  glow(c, sx, h * 0.13, 280 * u, '255,249,205', 0.85);
  c.fillStyle = '#fffdf0';
  c.beginPath();
  dot(c, sx, h * 0.13, 40 * u);
  c.fill();
  clouds(c, w, t, 4, h * 0.05, h * 0.2, 0.9 * u, 11, 'rgba(255,255,255,.7)', 'rgba(150,210,248,.6)', 12);
  birds(c, w, h * 0.16, t, 5, 11 * u, 'rgba(255,255,255,.95)');
  hang(c, w, h, 0.61);
  c.fillStyle = '#27b4e6';
  c.fillRect(0, h * 0.605, w, h);
  const sea = swells(h, u, 0.61, [['#38c3ec', '#1fa3dc', 'rgba(255,255,255,.45)'], ['#25b0e4', '#148dce', 'rgba(255,255,255,.45)'], ['#1698d8', '#0c74b8', 'rgba(255,255,255,.55)'], ['#0d7fc6', '#085a9c', 'rgba(255,255,255,.6)']], 22);
  water(c, w, h, t, sea[0]);
  // The island
  const ix = w > h ? w * 0.47 : w * 0.5;
  const iy = h * 0.69;
  const s = 0.95 * u;
  c.fillStyle = 'rgba(255,255,255,.55)';
  c.beginPath();
  c.ellipse(ix, iy + 4 * s, (182 + 5 * sin(t)) * s, 21 * s, 0, 0, TAU);
  c.fill();
  c.fillStyle = '#ffe3a0';
  c.beginPath();
  c.ellipse(ix, iy, 168 * s, 38 * s, 0, PI, TAU);
  c.ellipse(ix, iy, 168 * s, 14 * s, 0, 0, PI);
  c.fill();
  c.fillStyle = '#4fbf6b';
  c.beginPath();
  c.ellipse(ix - 20 * s, iy - 24 * s, 98 * s, 22 * s, 0, PI, TAU);
  c.fill();
  palm(c, ix - 56 * s, iy - 28 * s, s, -34, t, '#9a6434', '#2fa758', '#23904a');
  palm(c, ix + 18 * s, iy - 32 * s, 1.18 * s, 30, t, '#8a5830', '#37b562', '#2a9c51');
  palm(c, ix + 66 * s, iy - 18 * s, 0.7 * s, 26, t, '#9a6434', '#2fa758', '#23904a');
  c.fillStyle = '#b3743d';
  c.fillRect(ix - 26 * s, iy - 48 * s, 42 * s, 34 * s);
  c.fillStyle = '#e9bf63';
  c.beginPath();
  c.moveTo(ix - 38 * s, iy - 44 * s);
  c.lineTo(ix - 5 * s, iy - 76 * s);
  c.lineTo(ix + 28 * s, iy - 44 * s);
  c.fill();
  c.fillStyle = '#6b3f1e';
  c.fillRect(ix - 11 * s, iy - 36 * s, 13 * s, 22 * s);
  water(c, w, h, t, sea[1]);
  dolphins(c, w, t + 3, sea[2], 0.85 * u, '#3a7fae', '#e2f3fb', 'rgba(255,255,255,.95)');
  // The hat that got away
  const hx = wrap(w * 0.2 + (t * w) / 150, w * 1.3) - w * 0.15;
  c.save();
  c.translate(hx, lift(sea[2], hx, t) - 7 * u);
  c.rotate((lift(sea[2], hx + 50, t) - lift(sea[2], hx - 50, t)) / 110 + sin(t * 1.1) * 0.05);
  c.scale(u, u);
  c.fillStyle = '#d9a32f';
  c.beginPath();
  c.ellipse(0, 3, 84, 17, 0, 0, TAU);
  c.fill();
  c.fillStyle = '#f7d264';
  c.beginPath();
  c.ellipse(0, 0, 84, 15, 0, 0, TAU);
  c.fill();
  c.beginPath();
  c.moveTo(-42, -2);
  c.bezierCurveTo(-42, -62, 42, -62, 42, -2);
  c.quadraticCurveTo(0, 12, -42, -2);
  c.fill();
  c.fillStyle = '#d92b2b';
  c.beginPath();
  c.moveTo(-43, -4);
  c.quadraticCurveTo(-42, -16, -40, -21);
  c.quadraticCurveTo(0, -8, 40, -21);
  c.quadraticCurveTo(42, -16, 43, -4);
  c.quadraticCurveTo(0, 11, -43, -4);
  c.fill();
  c.restore();
  water(c, w, h, t, sea[2]);
  water(c, w, h, t, sea[3]);
};

const storm: Scene = (c, w, h, t, u) => {
  sky(c, w, h, [[0, '#0c1420'], [0.35, '#1f3143'], [0.62, '#51707c'], [1, '#51707c']]);
  // Lightning: one soft glow that fades, never a flicker
  const n = floor(t / 13);
  const q = (t % 13) / 1.1;
  const lx = w * (0.15 + rnd(n) * 0.6);
  const flash = n > 0 && q < 1 ? (1 - q) ** 2 : 0;
  if (flash) glow(c, lx, h * 0.18, 620 * u, '206,226,255', flash * 0.5);
  bank(c, w, h, t, h * 0.17, 1.5 * u, 14, '#46606f', '#22333f', 50, true);
  if (flash) {
    c.strokeStyle = `rgba(236,244,255,${flash * 0.9})`;
    c.lineWidth = 3 * u;
    c.lineJoin = 'round';
    c.beginPath();
    let x = lx;
    c.moveTo(x, h * 0.16);
    for (let i = 1; i <= 9; i++) c.lineTo((x += (rnd(n * 20 + i) - 0.5) * 70 * u), h * (0.16 + (0.46 * i) / 9));
    c.stroke();
  }
  bank(c, w, h, t, h * 0.09, 1.7 * u, 24, '#2f4453', '#16222d', 80, true);
  bank(c, w, h, t, h * 0.02, 1.8 * u, 36, '#1d2d3a', '#0d1620', 120, true);
  hang(c, w, h, 0.63);
  // The lighthouse and its turning beam
  const bx = hung ? w * 0.88 : w > h ? w * 0.5 : w * 0.82;
  const by = h * 0.63;
  const top = by - 150 * u;
  const turn = t * 0.8;
  const face = cos(turn);
  for (const side of [1, -1]) {
    const reach = face * side * w * 0.75;
    const g = c.createLinearGradient(bx, 0, bx + reach, 0);
    g.addColorStop(0, `rgba(255,236,176,${0.12 + 0.36 * abs(face)})`);
    g.addColorStop(1, 'rgba(255,236,176,0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(bx, top - 3 * u);
    c.lineTo(bx + reach, top - 86 * u);
    c.lineTo(bx + reach, top + 78 * u);
    c.lineTo(bx, top + 3 * u);
    c.fill();
  }
  c.fillStyle = '#17242f';
  c.beginPath();
  c.moveTo(bx - 120 * u, by + 14 * u);
  c.quadraticCurveTo(bx - 40 * u, by - 34 * u, bx + 10 * u, by - 26 * u);
  c.quadraticCurveTo(bx + 80 * u, by - 18 * u, bx + 130 * u, by + 14 * u);
  c.fill();
  for (let i = 0; i < 5; i++) {
    c.fillStyle = i % 2 ? '#b5453b' : '#dfe6e6';
    const a = 19 - i * 2;
    c.beginPath();
    c.moveTo(bx - a * u, by - (22 + i * 23) * u);
    c.lineTo(bx + a * u, by - (22 + i * 23) * u);
    c.lineTo(bx + (a - 2) * u, by - (45 + i * 23) * u);
    c.lineTo(bx - (a - 2) * u, by - (45 + i * 23) * u);
    c.fill();
  }
  c.fillStyle = '#1c2a35';
  c.fillRect(bx - 14 * u, top + 9 * u, 28 * u, 5 * u);
  c.beginPath();
  c.moveTo(bx - 13 * u, top - 10 * u);
  c.lineTo(bx, top - 26 * u);
  c.lineTo(bx + 13 * u, top - 10 * u);
  c.fill();
  glow(c, bx, top, (46 + 60 * max(0, sin(turn))) * u, '255,232,160', 1);
  const sea = swells(h, u, 0.62, [['#4d6f7c', '#345362', 'rgba(230,244,246,.3)'], ['#3b5d6c', '#274553', 'rgba(230,244,246,.4)'], ['#2a4a5a', '#1a3341', 'rgba(230,244,246,.5)'], ['#193543', '#0c1e29', 'rgba(230,244,246,.6)']], 42, 1.5);
  water(c, w, h, t, sea[0]);
  water(c, w, h, t, sea[1]);
  sailing(c, w * (w > h ? 0.27 : 0.4) + sin(t * 0.12) * w * 0.08, 0.72 * u, t, sea[2], { hull: '#20140f', trim: '#4a2c1e', sail: '#b9bfb8', shade: '#9aa39f', flag: '#c4473a', lamp: 0.9 }, 1.3);
  water(c, w, h, t, sea[2]);
  water(c, w, h, t, sea[3]);
  // Spray off the front crest, and slanting rain
  c.fillStyle = 'rgba(236,247,248,.75)';
  c.beginPath();
  for (let i = 0; i < 40; i++) {
    const life = wrap(t * 0.8 + rnd(i), 1);
    const x = wrap(rnd(i + floor(t * 0.8 + rnd(i)) * 40) * w + life * 60 * u, w);
    dot(c, x, lift(sea[3], x, t) - sin(life * PI) * (14 + rnd(i + 8) * 34) * u, 2.4 * u * (1 - life) + 0.4);
  }
  c.fill();
  c.strokeStyle = 'rgba(214,232,240,.3)';
  c.lineWidth = 1.3;
  c.beginPath();
  for (let i = 0; i < 170; i++) {
    const fall = 0.9 + rnd(i + 31) * 0.7;
    const y = wrap(rnd(i) * h + t * 980 * fall, h + 60) - 40;
    const x = wrap(rnd(i + 300) * w * 1.3 - y * 0.24, w * 1.3);
    c.moveTo(x, y);
    c.lineTo(x - 6 * fall, y + 25 * fall);
  }
  c.stroke();
};

function fish(c: C, x: number, y: number, s: number, dir: number, t: number, body: string, fin: string): void {
  const wag = sin(t * 9 + x * 0.03) * 5;
  c.save();
  c.translate(x, y);
  c.scale(dir * s, s);
  c.fillStyle = fin;
  c.beginPath();
  c.moveTo(-13, 0);
  c.lineTo(-26, -9 + wag);
  c.quadraticCurveTo(-21, wag * 0.6, -26, 9 + wag);
  c.moveTo(-4, -8);
  c.quadraticCurveTo(-2, -17, -11, -15);
  c.lineTo(-10, -5);
  c.fill();
  c.fillStyle = body;
  c.beginPath();
  c.moveTo(-15, 0);
  c.quadraticCurveTo(2, -14, 20, 0);
  c.quadraticCurveTo(2, 14, -15, 0);
  c.fill();
  c.fillStyle = '#0a1c2c';
  c.beginPath();
  dot(c, 12, -2, 1.7);
  c.fill();
  c.restore();
}
const deep: Scene = (c, w, h, t, u) => {
  sky(c, w, h, [[0, '#1f9dbb'], [0.28, '#0f6f9c'], [0.62, '#0a3f6e'], [1, '#051c3c']]);
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const x = w * (i / 6.2) + sin(t * 0.13 + i) * 60 * u;
    const lean = 150 * u + sin(t * 0.17 + i * 1.7) * 90 * u;
    const g = c.createLinearGradient(0, 0, 0, h * 0.86);
    g.addColorStop(0, `rgba(150,236,244,${0.2 + 0.1 * sin(t * 0.5 + i * 2.1)})`);
    g.addColorStop(1, 'rgba(120,220,240,0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x - 24 * u, 0);
    c.lineTo(x + 40 * u, 0);
    c.lineTo(x + lean + 130 * u, h * 0.86);
    c.lineTo(x + lean - 60 * u, h * 0.86);
    c.fill();
  }
  c.globalCompositeOperation = 'source-over';
  hang(c, w, h, 0.58);
  // A whale goes by, far off
  const wx = wrap(w * 0.75 - (t * w) / 75, w * 1.7) - w * 0.35;
  const wy = h * 0.3 + sin(t * 0.3) * 18 * u;
  c.save();
  c.translate(wx, wy);
  c.scale(-1.5 * u, 1.5 * u);
  c.rotate(sin(t * 0.3 + 1) * 0.05);
  c.fillStyle = 'rgba(9,58,96,.8)';
  const tail = sin(t * 1.1) * 13;
  c.beginPath();
  c.moveTo(118, 4);
  c.bezierCurveTo(112, -40, 20, -48, -60, -14);
  c.quadraticCurveTo(-100, -2, -128, tail * 0.5);
  c.quadraticCurveTo(-150, tail - 18, -172, tail - 20);
  c.quadraticCurveTo(-158, tail, -174, tail + 18);
  c.quadraticCurveTo(-146, tail + 12, -126, 9 + tail * 0.5);
  c.bezierCurveTo(-70, 26, 60, 48, 118, 4);
  c.moveTo(48, 24);
  c.quadraticCurveTo(28, 62 + tail * 0.6, 2, 66 + tail * 0.6);
  c.quadraticCurveTo(14, 38, 20, 22);
  c.fill();
  c.restore();
  // Two schools: small dark ones behind, gold ones in front
  for (let i = 0; i < 26; i++) {
    const x = wrap(w * 0.3 + (t * w) / 34 + (rnd(i) - 0.5) * 240 * u, w * 1.4) - w * 0.2;
    fish(c, x, h * 0.52 + sin(t * 0.5 + x * 0.004) * 40 * u + (rnd(i + 50) - 0.5) * 130 * u, 0.5 * u, 1, t + i, '#2f86ac', '#256f94');
  }
  const jelly = (x: number, y: number, s: number, i: number, rgb: string) => {
    const beat = sin(t * 1.7 + i * 2);
    glow(c, x, y, 95 * s, rgb, 0.5);
    c.strokeStyle = `rgba(${rgb},.6)`;
    c.lineWidth = 2.2 * s;
    c.lineCap = 'round';
    c.beginPath();
    for (let k = -3; k <= 3; k++) {
      c.moveTo(x + k * 8 * s, y + 8 * s);
      c.bezierCurveTo(x + k * 9 * s + sin(t * 1.6 + k + i) * 12 * s, y + 36 * s, x + k * 7 * s - sin(t * 1.5 + k + i) * 14 * s, y + 60 * s, x + k * 9 * s + sin(t * 1.3 + k) * 13 * s, y + (90 - abs(k) * 9) * s);
    }
    c.stroke();
    c.fillStyle = `rgba(${rgb},.78)`;
    c.beginPath();
    c.ellipse(x, y + 8 * s, (36 + beat * 5) * s, (35 - beat * 5) * s, 0, PI, TAU);
    c.quadraticCurveTo(x, y + 20 * s, x - (36 + beat * 5) * s, y + 8 * s);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,.35)';
    c.beginPath();
    c.ellipse(x - 11 * s, y - 9 * s, 9 * s, 6 * s, -0.5, 0, TAU);
    c.fill();
  };
  for (let i = 0; i < 5; i++) {
    const rise = wrap(rnd(i + 3) + t / (56 + i * 9), 1);
    jelly(w * [0.5, 0.08, 0.36, 0.88, 0.63][i] + sin(t * 0.3 + i) * 34 * u, h * (1.12 - rise * 1.3), (0.6 + rnd(i) * 0.55) * u, i, ['255,150,205', '176,160,255', '130,232,240'][i % 3]);
  }
  for (let i = 0; i < 15; i++) {
    const x = w * 1.2 - wrap(w * 0.55 + (t * w) / 46 + (rnd(i + 9) - 0.5) * 230 * u, w * 1.4);
    fish(c, x, h * 0.73 + sin(t * 0.6 + x * 0.005) * 34 * u + (rnd(i + 80) - 0.5) * 110 * u, (0.8 + rnd(i) * 0.4) * u, -1, t + i, '#ffb84a', '#f0862c');
  }
  // The sea bed, with weed in the current
  c.fillStyle = '#062b4a';
  c.beginPath();
  c.moveTo(0, h);
  for (let x = 0; x <= w + 40; x += 40) c.lineTo(x, h * 0.9 - (sin(x * 0.006 + 1) * 26 + sin(x * 0.017) * 12) * u);
  c.lineTo(w + 40, h);
  c.fill();
  c.lineCap = 'round';
  for (let i = 0; i < 22; i++) {
    const x = (i / 21) * w + (rnd(i) - 0.5) * 46 * u;
    const tall = (70 + rnd(i + 14) * 130) * u;
    const push = (sin(t * 0.8 + x * 0.006) * 24 + sin(t * 1.7 + i) * 6) * u;
    c.strokeStyle = ['#0f6a63', '#128074', '#0b5560'][i % 3];
    c.lineWidth = (7 + rnd(i + 2) * 6) * u;
    c.beginPath();
    c.moveTo(x, h);
    c.bezierCurveTo(x - push * 0.4, h - tall * 0.4, x + push * 0.7, h - tall * 0.7, x + push, h - tall);
    c.stroke();
  }
  c.fillStyle = '#04152c';
  c.beginPath();
  c.moveTo(0, h);
  for (let x = 0; x <= w + 40; x += 40) c.lineTo(x, h * 0.965 - (sin(x * 0.009 + 4) * 14 + sin(x * 0.021) * 8) * u);
  c.lineTo(w + 40, h);
  c.fill();
  c.strokeStyle = 'rgba(210,246,255,.6)';
  c.lineWidth = 1.4;
  c.beginPath();
  for (let i = 0; i < 46; i++) {
    const rise = wrap(rnd(i) + t * (0.05 + rnd(i + 6) * 0.05), 1);
    const x = w * rnd(floor(i / 5) + 60) + (rnd(i + 90) - 0.5) * 34 * u + sin(t * 1.9 + i) * 7 * u;
    dot(c, x, h * (1.02 - rise * 1.05), (1.6 + rnd(i + 44) * 4.6) * u * (0.6 + rise * 0.6));
  }
  c.stroke();
};

function skyIsle(c: C, x: number, y: number, s: number, t: number, i: number): void {
  c.save();
  c.translate(x, y + sin(t * 0.5 + i * 2) * 10 * s);
  c.scale(s, s);
  // Water falls off the edge and turns to mist
  const g = c.createLinearGradient(0, 0, 0, 170);
  g.addColorStop(0, 'rgba(226,246,255,.9)');
  g.addColorStop(1, 'rgba(226,246,255,0)');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(52, 2);
  c.lineTo(70, 2);
  c.lineTo(76 + sin(t * 2) * 4, 170);
  c.lineTo(50 + sin(t * 2.4) * 4, 170);
  c.fill();
  c.fillStyle = '#ffffff';
  for (let k = 0; k < 7; k++) {
    const f = wrap(t * 0.9 + k / 7, 1);
    c.globalAlpha = 0.6 * (1 - f);
    c.fillRect(54 + rnd(k) * 13, f * 150, 2, 16);
  }
  c.globalAlpha = 1;
  c.fillStyle = '#5a3d5e';
  c.beginPath();
  c.moveTo(-110, 0);
  for (const [a, b] of [[-84, 34], [-60, 40], [-38, 84], [-14, 76], [4, 116], [26, 70], [50, 56], [78, 28], [106, 0]]) c.lineTo(a, b);
  c.fill();
  c.fillStyle = '#7c5574';
  c.beginPath();
  c.moveTo(-110, 0);
  for (const [a, b] of [[-84, 34], [-60, 40], [-38, 84], [-30, 40], [-10, 0]]) c.lineTo(a, b);
  c.fill();
  c.fillStyle = '#63a96f';
  c.beginPath();
  c.ellipse(-2, 0, 110, 15, 0, 0, TAU);
  c.fill();
  c.fillStyle = '#7fc47d';
  c.beginPath();
  c.ellipse(-6, -4, 98, 11, 0, 0, TAU);
  c.fill();
  c.fillStyle = '#4b3140';
  c.fillRect(-46, -54, 8, 50);
  for (const [a, b, r, col] of [[-42, -66, 30, '#e58aa8'], [-62, -52, 21, '#d97798'], [-22, -54, 22, '#f3a7bd'], [-40, -84, 18, '#f7bccd']] as const) {
    c.fillStyle = col;
    c.beginPath();
    dot(c, a + sin(t * 0.9 + a) * 2, b, r);
    c.fill();
  }
  c.fillStyle = '#fff0dc';
  c.fillRect(8, -28, 26, 25);
  c.fillStyle = '#c4574f';
  c.beginPath();
  c.moveTo(2, -26);
  c.lineTo(21, -46);
  c.lineTo(40, -26);
  c.fill();
  glow(c, 21, -14, 16, '255,206,110', 0.9);
  // Petals
  c.fillStyle = '#f7bccd';
  for (let k = 0; k < 6; k++) {
    const f = wrap(t * 0.12 + k / 6, 1);
    c.globalAlpha = 1 - f;
    c.fillRect(-30 + f * 120 + sin(t + k * 2) * 12, -60 + f * 120, 4, 3);
  }
  c.globalAlpha = 1;
  c.restore();
}
const isles: Scene = (c, w, h, t, u) => {
  sky(c, w, h, [[0, '#2a2b69'], [0.3, '#6a4a94'], [0.55, '#d4708c'], [0.76, '#ffb27c'], [1, '#ffd3a0']]);
  stars(c, w, h * 0.32, t, 60);
  const sx = w > h ? w * 0.54 : w * 0.7;
  glow(c, sx, h * 0.66, 380 * u, '255,224,160', 0.85);
  c.fillStyle = '#fff0cc';
  c.beginPath();
  dot(c, sx, h * 0.66, 62 * u);
  c.fill();
  clouds(c, w, t, 6, h * 0.12, h * 0.4, 0.55 * u, 4, 'rgba(255,190,190,.4)', 'rgba(150,96,150,.35)', 7);
  birds(c, w, h * 0.3, t, 6, 9 * u, 'rgba(60,34,74,.75)');
  hang(c, w, h, 0.7);
  // A sea of cloud, row by row
  bank(c, w, h, t, h * 0.735, 0.6 * u, 5, '#f7b09a', '#d9808f', 100);
  skyIsle(c, w * (w > h ? 0.5 : 0.24), h * 0.5, 0.95 * u, t, 0);
  skyIsle(c, w * 0.92, h * 0.4, 0.62 * u, t, 1);
  bank(c, w, h, t, h * 0.81, 0.95 * u, 10, '#e8939d', '#b86791', 140);
  // A ship that gave up on water
  const ax = wrap(w * 0.47 + (t * w) / 100, w * 1.4) - w * 0.2;
  const ay = h * 0.77 + sin(t * 0.6) * 16 * u;
  c.save();
  c.translate(ax, ay - 118 * u);
  c.strokeStyle = '#4b2b3a';
  c.lineWidth = 1.6;
  c.beginPath();
  for (const k of [-62, -24, 24, 62]) {
    c.moveTo(k * u, 14 * u);
    c.lineTo(k * 0.62 * u, 92 * u);
  }
  c.stroke();
  for (const [r, col] of [[1, '#e9705c'], [0.62, '#ffe0b4'], [0.26, '#e9705c']] as const) {
    c.fillStyle = col;
    c.beginPath();
    c.ellipse(0, -8 * u, 106 * r * u, 45 * u, 0, 0, TAU);
    c.fill();
  }
  c.restore();
  c.save();
  c.translate(ax, ay);
  c.scale(0.48 * u, 0.48 * u);
  c.rotate(sin(t * 0.7) * 0.03);
  c.fillStyle = '#5b2f2c';
  c.beginPath();
  c.moveTo(-126, -52);
  c.quadraticCurveTo(-100, 26, -56, 32);
  c.lineTo(70, 32);
  c.quadraticCurveTo(120, 20, 148, -60);
  c.quadraticCurveTo(60, -30, -126, -52);
  c.fill();
  c.fillStyle = '#a05a3c';
  c.fillRect(-104, -22, 230, 12);
  for (const k of [-60, -10, 40, 90]) glow(c, k, 6, 30, '255,214,120', 0.85 + 0.15 * sin(t * 4 + k));
  c.restore();
  bank(c, w, h, t, h * 0.92, 1.35 * u, 18, '#c9759b', '#7a4a88', 180);
  // Paper lanterns, let go from below
  for (let i = 0; i < 22; i++) {
    const rise = wrap(rnd(i) + t / (44 + rnd(i + 5) * 40), 1);
    const s = (0.45 + rnd(i + 12) * 0.75) * u;
    const x = w * rnd(i + 33) + sin(t * 0.4 + i) * 26 * u + rise * 60 * u;
    const y = h * (1.08 - rise * 1.2);
    glow(c, x, y, 40 * s, '255,176,84', 0.75);
    c.fillStyle = '#ffd48a';
    c.beginPath();
    c.moveTo(x - 10 * s, y - 13 * s);
    c.quadraticCurveTo(x, y - 20 * s, x + 10 * s, y - 13 * s);
    c.lineTo(x + 8 * s, y + 11 * s);
    c.lineTo(x - 8 * s, y + 11 * s);
    c.fill();
    c.fillStyle = '#ff9a45';
    c.fillRect(x - 7 * s, y + 6 * s, 14 * s, 5 * s);
  }
};

// The map keeps its paper from the stylesheet and only inks on top of it
const TRAIL: [number, number][] = [[0.05, 0.9], [0.2, 0.7], [0.36, 0.77], [0.5, 0.86], [0.56, 0.6], [0.48, 0.34], [0.6, 0.14], [0.8, 0.12], [0.95, 0.3], [0.93, 0.62], [0.97, 0.88]];
function along(k: number): [number, number] {
  const at = clamp(k) * (TRAIL.length - 1);
  const i = min(TRAIL.length - 2, floor(at));
  const f = at - i;
  const p = (n: number) => TRAIL[clamp(n, 0, TRAIL.length - 1)];
  const [a, b, d, e] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
  const mix = (n: 0 | 1) => 0.5 * (2 * b[n] + (d[n] - a[n]) * f + (2 * a[n] - 5 * b[n] + 4 * d[n] - e[n]) * f * f + (3 * b[n] - a[n] - 3 * d[n] + e[n]) * f ** 3);
  return [mix(0), mix(1)];
}
const map: Scene = (c, w, h, t, u) => {
  const ink = (a: number) => `rgba(82,49,20,${a})`;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  // Little inked waves, drifting
  c.strokeStyle = ink(0.24);
  c.lineWidth = 1.7;
  c.beginPath();
  for (let i = 0; i < 40; i++) {
    const x = wrap(rnd(i) * w + t * 5, w + 60) - 30;
    const y = rnd(i + 77) * h + sin(t * 0.8 + i) * 4;
    c.moveTo(x, y);
    c.quadraticCurveTo(x + 8, y - 8, x + 16, y);
    c.quadraticCurveTo(x + 24, y - 8, x + 32, y);
  }
  c.stroke();
  hang(c, w, h, 0.56);
  // Islands
  for (const [ix, iy, s, seed] of [[0.36, 0.9, 0.85, 1], [0.64, 0.3, 0.7, 5], [0.9, 0.47, 0.95, 9], [0.13, 0.13, 0.8, 14]]) {
    if (h > w && iy < 0.4) continue;
    const x = ix * w;
    const y = iy * h;
    for (const [grow, a] of [[1.24, 0.14], [1.12, 0.24], [1, 0.62]]) {
      c.beginPath();
      for (let k = 0; k <= 40; k++) {
        const an = (k / 40) * TAU;
        const r = (62 + 13 * sin(an * 3 + seed) + 7 * sin(an * 7 + seed * 2)) * s * u * grow;
        c.lineTo(x + cos(an) * r * 1.35, y + sin(an) * r * 0.72);
      }
      c.closePath();
      c.strokeStyle = ink(a);
      c.lineWidth = grow === 1 ? 2.2 : 1.3;
      if (grow === 1) {
        c.fillStyle = 'rgba(206,170,108,.5)';
        c.fill();
      }
      c.stroke();
    }
    c.strokeStyle = ink(0.6);
    c.fillStyle = 'rgba(226,196,140,.95)';
    for (const [a, b, r] of [[-22, 4, 24], [16, 0, 32], [44, 12, 18]]) {
      c.beginPath();
      c.moveTo(x + (a - r) * s * u, y + b * s * u);
      c.lineTo(x + a * s * u, y + (b - r * 1.25) * s * u);
      c.lineTo(x + (a + r) * s * u, y + b * s * u);
      c.fill();
      c.stroke();
      c.beginPath();
      for (let k = 1; k < 4; k++) {
        c.moveTo(x + (a + r * k * 0.2) * s * u, y + (b - r * 1.25 * (1 - k * 0.2)) * s * u);
        c.lineTo(x + (a + r * k * 0.1) * s * u, y + b * s * u);
      }
      c.stroke();
    }
  }
  // The route draws itself, then the ship follows it to the cross
  const cycle = 46;
  const p = (t % cycle) / cycle;
  const drawn = clamp(p / 0.2);
  const fade = clamp((1 - p) / 0.05);
  c.strokeStyle = `rgba(150,44,28,${0.62 * fade})`;
  c.lineWidth = 3.2;
  c.setLineDash([12, 11]);
  c.beginPath();
  for (let k = 0; k <= drawn; k += 0.006) {
    const [x, y] = along(k);
    c.lineTo(x * w, y * h);
  }
  c.stroke();
  c.setLineDash([]);
  const [ex, ey] = along(1);
  const beat = drawn >= 1 ? (1 + sin(t * 3)) / 2 : 0;
  c.strokeStyle = `rgba(168,38,26,${(drawn >= 1 ? 0.9 : 0.25) * fade})`;
  c.lineWidth = 6 * u;
  c.beginPath();
  const r = (13 + beat * 3) * u;
  c.moveTo(ex * w - r, ey * h - r);
  c.lineTo(ex * w + r, ey * h + r);
  c.moveTo(ex * w + r, ey * h - r);
  c.lineTo(ex * w - r, ey * h + r);
  c.stroke();
  const k = clamp((p - 0.2) / 0.74);
  const [px, py] = along(k);
  c.globalAlpha = fade * clamp((p - 0.17) / 0.03);
  ship(c, px * w, py * h - 4 * u + sin(t * 2) * 3 * u, 0.42 * u, sin(t * 1.6) * 0.07, t, { hull: '#4c2d14', trim: '#7b4c25', sail: '#f7e8c4', shade: '#e8cf9b', flag: '#a8261a' });
  c.globalAlpha = 1;
  // Something is down there
  const bx = w * (w > h ? 0.44 : 0.6);
  const by = h * 0.56;
  const up = clamp(sin(t * 0.35) * 2.2 + 0.5);
  for (let i = 0; i < 5; i++) {
    const rise = up * (0.72 + 0.28 * sin(t * 1.5 - i * 1.1)) * (i === 4 ? 66 : 42 - abs(i - 1.5) * 5) * u;
    const x = bx + (i - 2) * 46 * u;
    if (rise < 3) continue;
    c.lineWidth = 13 * u;
    c.strokeStyle = ink(0.72);
    c.beginPath();
    if (i < 4) {
      c.moveTo(x - 17 * u, by);
      c.bezierCurveTo(x - 17 * u, by - rise * 1.3, x + 17 * u, by - rise * 1.3, x + 17 * u, by);
      c.stroke();
    } else {
      c.moveTo(x - 10 * u, by);
      c.quadraticCurveTo(x - 14 * u, by - rise, x + 6 * u, by - rise);
      c.lineTo(x + 17 * u, by - rise + 3 * u);
      c.stroke();
      c.fillStyle = '#f0d9a4';
      c.beginPath();
      dot(c, x + 5 * u, by - rise - 1 * u, 2.4 * u);
      c.fill();
    }
    c.strokeStyle = ink(0.5);
    c.lineWidth = 1.8;
    c.beginPath();
    c.ellipse(x, by + 2 * u, 27 * u, 5 * u, 0, 0, TAU);
    c.stroke();
  }
  // Compass: the needle hunts for north and settles
  const cx = w > h ? 118 * u : 74 * u;
  const cy = w > h ? h - 118 * u : h - 78 * u;
  const cr = (w > h ? 86 : 54) * u;
  c.strokeStyle = ink(0.55);
  c.lineWidth = 2;
  c.beginPath();
  dot(c, cx, cy, cr);
  dot(c, cx, cy, cr * 0.86);
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * TAU;
    c.moveTo(cx + cos(a) * cr * 0.86, cy + sin(a) * cr * 0.86);
    c.lineTo(cx + cos(a) * cr * (i % 8 ? 0.8 : 0.7), cy + sin(a) * cr * (i % 8 ? 0.8 : 0.7));
  }
  c.stroke();
  c.save();
  c.translate(cx, cy);
  c.rotate(sin(t * 0.5) * 0.5 + sin(t * 2.7) * 0.1 * (1 + sin(t * 0.31)));
  for (const [dir, col] of [[-1, 'rgba(168,38,26,.85)'], [1, ink(0.75)]] as const) {
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(-9 * u, 0);
    c.lineTo(0, dir * cr * 0.7);
    c.lineTo(9 * u, 0);
    c.fill();
  }
  c.fillStyle = '#f3e2ba';
  c.beginPath();
  dot(c, 0, 0, 4.5 * u);
  c.fill();
  c.restore();
};

export const SCENES = { voyage, isles, deep, night, storm, straw, map } as const;
export type SceneId = keyof typeof SCENES;
export const isScene = (v: string): v is SceneId => v in SCENES;

function paint(c: C, id: SceneId, w: number, h: number, scale: number, t: number): void {
  c.setTransform(scale, 0, 0, scale, 0, 0);
  c.clearRect(0, 0, w, h);
  SCENES[id](c, w, h, t, max(0.62, min(w / 1440, h / 800, 1.3)));
}
/** A small still of a scene, for the theme picker */
export function paintThumb(canvas: HTMLCanvasElement, id: SceneId): void {
  const c = canvas.getContext('2d');
  if (c) paint(c, id, 960, 600, canvas.width / 960, id === 'map' ? 24 : 14.4);
}

export interface SceneryHooks {
  /** Something is on the big screen: hold still, both for the eyes and for the computer */
  busy(): boolean;
  calm(): boolean;
  inRoom(): boolean;
  /** This one lives on the front page, so it does not rest while that is open. */
  landing?: boolean;
}
export class Scenery {
  private readonly c: C | null;
  private id: SceneId = 'voyage';
  private w = 0;
  private h = 0;
  private scale = 1;
  private last = 0;
  private clock = 14.4;
  private dirty = true;
  private slow = 0;
  private cost = 0;
  /** How evenly the screen is refreshing, and whether a call needs the computer more than the sky does */
  private pace = 16;
  private beat = 0;
  private yields = false;
  frames = 0;

  /** box: fill this element instead of the window. hang: see Hang. */
  constructor(private readonly canvas: HTMLCanvasElement, private readonly hooks: SceneryHooks, private readonly box?: HTMLElement, private readonly hangs: Hang | null = null) {
    this.c = canvas.getContext('2d');
    if (box) new ResizeObserver(() => this.size()).observe(box);
    else addEventListener('resize', () => this.size());
    this.size();
    requestAnimationFrame(this.step);
  }
  set(id: SceneId): void {
    this.id = id;
    this.dirty = true;
  }
  private size(): void {
    this.w = this.box ? this.box.clientWidth : innerWidth;
    this.h = this.box ? this.box.clientHeight : innerHeight;
    // About a million dots is plenty for soft shapes behind glass
    this.scale = min(devicePixelRatio || 1, sqrt((this.slow ? 5.5e5 : 1.1e6) / max(1, this.w * this.h)));
    this.canvas.width = Math.round(this.w * this.scale);
    this.canvas.height = Math.round(this.h * this.scale);
    this.dirty = true;
  }
  private readonly step = (now: number): void => {
    requestAnimationFrame(this.step);
    if (!this.c || document.hidden || !this.w) return;
    const room = this.hooks.inRoom();
    this.pace = this.pace * 0.985 + min(now - this.beat, 120) * 0.015;
    this.beat = now;
    if (!room) this.yields = false;
    else if (this.frames > 60 && this.pace > 30) this.yields = true;
    const still = (room && this.yields) || this.hooks.calm() || this.hooks.busy() || (!this.hooks.landing && document.documentElement.classList.contains('landing-on'));
    if (still && !this.dirty) {
      this.last = now;
      return;
    }
    const gap = now - this.last;
    if (!this.dirty && gap < (this.slow || room ? 46 : 30)) return;
    this.last = now;
    if (!still) this.clock += min(gap, 100) / 1000;
    this.dirty = false;
    const before = performance.now();
    hung = this.hangs;
    paint(this.c, this.id, this.w, this.h, this.scale, this.clock);
    hung = null;
    this.frames++;
    // A computer that struggles gets a smaller picture, less often
    this.cost = this.cost * 0.94 + (performance.now() - before) * 0.06;
    if (!this.slow && this.frames > 60 && this.cost > 11) {
      this.slow = 1;
      this.size();
    }
  };
}
