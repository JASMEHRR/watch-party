// The places behind the games, painted once each time the window changes size. A few slow specks (bubbles, fireflies,
// snow) drift over them. Nothing moves with graphics off, in a hidden tab, or when the device asks for less motion.
type C = CanvasRenderingContext2D;
type Rand = () => number;
const TAU = Math.PI * 2;

export const dice = (seed: number): Rand => {
  let n = (seed * 7919 + 17) % 2147483647 || 1;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
};
function fade(c: C, x0: number, y0: number, x1: number, y1: number, stops: string[]): CanvasGradient {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  return g;
}
function sky(c: C, w: number, h: number, stops: string[]): void {
  c.fillStyle = fade(c, 0, 0, 0, h, stops);
  c.fillRect(0, 0, w, h);
}
/** A soft round light. rgb is "255,200,120". */
function glow(c: C, x: number, y: number, r: number, rgb: string, a: number): void {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(0.4, `rgba(${rgb},${a * 0.35})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}
function disc(c: C, x: number, y: number, r: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}
function stars(c: C, w: number, h: number, n: number, r: Rand): void {
  for (let i = 0; i < n; i++) disc(c, r() * w, r() * h, 0.4 + r() ** 3 * 1.5, `rgba(255,255,255,${0.25 + r() * 0.65})`);
}
/** A line of hills. rough 0 is round, 1 is jagged like mountains. Returns the height at x. */
function ridge(c: C, w: number, base: number, tall: number, rough: number, color: string | CanvasGradient, r: Rand, bottom: number): (x: number) => number {
  const waves = [1, 2.3, 4.1, 8.7].map((f, i) => ({ f: (f * (0.8 + r() * 0.5) * TAU) / Math.max(900, w), p: r() * TAU, a: [0.5, 0.28, 0.15, 0.07][i] }));
  const at = (x: number) => {
    let v = 0;
    for (const k of waves) {
      const s = Math.sin(x * k.f + k.p);
      v += k.a * (rough ? (1 - Math.abs(s)) * 2 * rough + s * (1 - rough) : s);
    }
    return base - tall * v;
  };
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0, bottom);
  for (let x = 0; x <= w + 6; x += 6) c.lineTo(x, at(x));
  c.lineTo(w, bottom);
  c.fill();
  return at;
}
function pine(c: C, x: number, y: number, s: number, color: string): void {
  c.fillStyle = color;
  c.fillRect(x - s * 0.04, y - s * 0.2, s * 0.08, s * 0.24);
  for (let i = 0; i < 4; i++) {
    const top = y - s + i * s * 0.2;
    const half = s * (0.13 + i * 0.06);
    c.beginPath();
    c.moveTo(x, top);
    c.lineTo(x + half, top + s * 0.32);
    c.lineTo(x - half, top + s * 0.32);
    c.fill();
  }
}
function palm(c: C, x: number, y: number, s: number, lean: number, color: string): void {
  c.strokeStyle = c.fillStyle = color;
  c.lineCap = 'round';
  c.lineWidth = s * 0.05;
  const tx = x + lean * s * 0.4;
  const ty = y - s;
  c.beginPath();
  c.moveTo(x, y);
  c.quadraticCurveTo(x + lean * s * 0.02, y - s * 0.6, tx, ty);
  c.stroke();
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI * 1.12 + (i / 7) * Math.PI * 1.24;
    const l = s * (0.42 + (i % 3) * 0.05);
    const ex = tx + Math.cos(a) * l;
    const ey = ty + Math.sin(a) * l * 0.62 + s * 0.17;
    c.beginPath();
    c.moveTo(tx, ty);
    c.quadraticCurveTo(tx + Math.cos(a) * l * 0.6, ty + Math.sin(a) * l * 0.75 - s * 0.06, ex, ey);
    c.quadraticCurveTo(tx + Math.cos(a) * l * 0.5, ty + Math.sin(a) * l * 0.42 + s * 0.02, tx, ty + s * 0.03);
    c.fill();
  }
}
function cloud(c: C, x: number, y: number, s: number, color: string, r: Rand): void {
  // Puffs on a flat bottom, fading out downwards
  c.save();
  c.beginPath();
  c.rect(x - s * 1.4, y - s, s * 2.8, s);
  c.clip();
  const g = c.createLinearGradient(0, y - s * 0.45, 0, y);
  const clear = color.replace(/[\d.]+\)$/, '0)');
  g.addColorStop(0, color);
  g.addColorStop(1, clear);
  c.fillStyle = g;
  c.beginPath();
  for (let i = 0; i < 9; i++) {
    const px = x + (i - 4) * s * 0.24;
    const pr = s * (0.1 + 0.26 * Math.cos(((i - 4) / 4.4) * 1.45) * (0.7 + r() * 0.5));
    c.moveTo(px + pr, y);
    c.arc(px, y, pr, 0, TAU);
  }
  c.fill();
  c.restore();
}
/** Light falling in from above. */
function shafts(c: C, w: number, h: number, rgb: string, a: number, r: Rand): void {
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const x = r() * w * 1.1;
    const wide = w * (0.03 + r() * 0.07);
    c.fillStyle = fade(c, 0, 0, 0, h * 0.85, [`rgba(${rgb},${a * (0.5 + r() * 0.5)})`, `rgba(${rgb},0)`]);
    c.beginPath();
    c.moveTo(x, -10);
    c.lineTo(x + wide, -10);
    c.lineTo(x + wide * 2.4 - w * 0.16, h * 0.85);
    c.lineTo(x - wide - w * 0.16, h * 0.85);
    c.fill();
  }
  c.restore();
}

// ---------- The places ----------
/** Four in a Row: an island bay as the sun goes down. */
function bay(c: C, w: number, h: number, r: Rand): void {
  const sea = h * 0.6;
  sky(c, w, sea, ['#1c1a4a', '#4b2f78', '#a8487c', '#f07f61', '#ffc46b']);
  stars(c, w, h * 0.26, 70, r);
  const sx = w * 0.16;
  glow(c, sx, sea - 12, h * 0.62, '255,214,130', 0.75);
  disc(c, sx, sea - h * 0.035, h * 0.075, '#fff0bd');
  for (let i = 0; i < 7; i++) cloud(c, r() * w, h * (0.12 + r() * 0.3), 90 + r() * 170, `rgba(255,${150 + Math.round(r() * 50)},150,.2)`, r);
  ridge(c, w, sea + 4, h * 0.05, 0, '#7d3f74', r, sea);
  c.fillStyle = fade(c, 0, sea, 0, h, ['#e8805f', '#83407a', '#2c2560', '#120f33']);
  c.fillRect(0, sea, w, h - sea);
  // The sun's path on the water, and small waves
  for (let i = 0; i < 90; i++) {
    const d = r();
    const y = sea + 3 + d * d * (h - sea);
    const wide = (14 + d * 90) * (0.5 + r());
    c.fillStyle = `rgba(255,222,150,${0.5 * (1 - d)})`;
    c.fillRect(sx + (r() - 0.5) * (40 + d * 190) - wide / 2, y, wide, 1.4 + d * 2.6);
  }
  for (let i = 0; i < 120; i++) {
    const d = r();
    c.fillStyle = `rgba(255,190,190,${0.05 + r() * 0.08})`;
    c.fillRect(r() * w, sea + d * (h - sea), 20 + d * 90, 1 + d * 1.6);
  }
  // Near shores on both sides
  const dark = '#150f30';
  c.fillStyle = dark;
  c.beginPath();
  c.ellipse(-w * 0.02, h * 1.02, w * 0.26, h * 0.15, 0, 0, TAU);
  c.ellipse(w * 1.03, h * 1.02, w * 0.3, h * 0.2, 0, 0, TAU);
  c.fill();
  palm(c, w * 0.05, h * 0.92, h * 0.46, 0.5, dark);
  palm(c, w * 0.13, h * 0.94, h * 0.3, -0.35, dark);
  palm(c, w * 0.95, h * 0.88, h * 0.52, -0.45, dark);
  palm(c, w * 0.88, h * 0.92, h * 0.34, 0.3, dark);
}
/** Memory: under the sea. */
function deep(c: C, w: number, h: number, r: Rand): void {
  sky(c, w, h, ['#2aa3b5', '#12708c', '#0b4766', '#062540']);
  glow(c, w * 0.55, -h * 0.1, h * 0.9, '190,255,245', 0.5);
  shafts(c, w, h, '200,255,245', 0.17, r);
  ridge(c, w, h * 0.8, h * 0.09, 0.7, 'rgba(9,68,94,.75)', r, h);
  ridge(c, w, h * 0.9, h * 0.07, 0.4, '#07364f', r, h);
  // A small shoal
  for (let k = 0; k < 3; k++) {
    const x = w * (0.08 + r() * 0.84);
    const y = h * (0.18 + r() * 0.4);
    for (let i = 0; i < 9; i++) {
      const fx = x + (r() - 0.5) * 130;
      const fy = y + (r() - 0.5) * 60;
      const s = 6 + r() * 5;
      c.fillStyle = 'rgba(4,46,68,.6)';
      c.beginPath();
      c.ellipse(fx, fy, s, s * 0.42, 0, 0, TAU);
      c.moveTo(fx - s * 0.8, fy);
      c.lineTo(fx - s * 1.6, fy - s * 0.5);
      c.lineTo(fx - s * 1.6, fy + s * 0.5);
      c.fill();
    }
  }
  const floor = ridge(c, w, h * 0.965, h * 0.03, 0, '#04233a', r, h);
  // Weed, taller towards the sides, and coral
  c.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const side = r() < 0.5 ? r() * 0.24 : 1 - r() * 0.24;
    const x = side * w;
    const tall = h * (0.12 + r() * 0.34) * (1 - Math.min(side, 1 - side) * 2.4);
    c.strokeStyle = ['#0b5a55', '#0d6b58', '#084a52'][i % 3];
    c.lineWidth = 4 + r() * 6;
    c.beginPath();
    c.moveTo(x, h);
    c.bezierCurveTo(x + 26, h - tall * 0.35, x - 28, h - tall * 0.7, x + (r() - 0.5) * 40, h - tall);
    c.stroke();
  }
  for (let i = 0; i < 12; i++) {
    const x = (r() < 0.5 ? r() * 0.3 : 1 - r() * 0.3) * w;
    const y = floor(x);
    const color = ['#d8607a', '#e88b5a', '#9a5fc0'][i % 3];
    c.strokeStyle = color;
    const grow = (gx: number, gy: number, a: number, l: number, d: number) => {
      const ex = gx + Math.cos(a) * l;
      const ey = gy + Math.sin(a) * l;
      c.lineWidth = 2 + d * 1.8;
      c.beginPath();
      c.moveTo(gx, gy);
      c.lineTo(ex, ey);
      c.stroke();
      if (d) for (const t of [-0.45, 0.45]) grow(ex, ey, a + t + (r() - 0.5) * 0.3, l * 0.72, d - 1);
    };
    c.globalAlpha = 0.75;
    grow(x, y + 6, -Math.PI / 2, 14 + r() * 14, 3);
    c.globalAlpha = 1;
  }
}
/** Chess: a castle on a hill under the moon. */
function castle(c: C, w: number, h: number, r: Rand): void {
  sky(c, w, h, ['#0a1130', '#1a2a5c', '#3c4f8c', '#8a86ae']);
  stars(c, w, h * 0.6, 160, r);
  const mx = w * 0.84;
  const my = h * 0.2;
  glow(c, mx, my, h * 0.5, '220,230,255', 0.5);
  disc(c, mx, my, h * 0.062, '#f4f1e2');
  for (const [dx, dy, s] of [[-0.3, -0.2, 0.2], [0.25, 0.3, 0.26], [0.1, -0.45, 0.13]]) disc(c, mx + dx * h * 0.062, my + dy * h * 0.062, s * h * 0.062, 'rgba(180,180,190,.5)');
  for (let i = 0; i < 6; i++) cloud(c, r() * w, h * (0.16 + r() * 0.34), 120 + r() * 180, 'rgba(170,180,225,.1)', r);
  ridge(c, w, h * 0.72, h * 0.16, 0.9, '#33406f', r, h);
  ridge(c, w, h * 0.82, h * 0.1, 0.8, '#232d55', r, h);
  // The castle, on the left
  const u = Math.min(w * 0.028, h * 0.036);
  const bx = Math.max(w * 0.1, u * 5.5);
  const by = h * 0.86;
  const wall = '#121a38';
  c.fillStyle = wall;
  c.beginPath();
  c.ellipse(bx, by + u * 4, w * 0.24, h * 0.17, 0, 0, TAU);
  c.fill();
  const tower = (x: number, wide: number, tall: number, roof: boolean) => {
    c.fillStyle = wall;
    c.fillRect(x - wide / 2, by - tall, wide, tall + u * 2);
    if (roof) {
      c.beginPath();
      c.moveTo(x - wide * 0.68, by - tall);
      c.lineTo(x, by - tall - wide * 1.7);
      c.lineTo(x + wide * 0.68, by - tall);
      c.fill();
    } else for (let i = 0; i < 4; i++) c.fillRect(x - wide * 0.58 + i * wide * 0.32, by - tall - wide * 0.24, wide * 0.2, wide * 0.3);
    c.fillStyle = '#ffd27a';
    for (let y = by - tall + wide * 0.45; y < by - wide * 0.4; y += wide * 0.85) if (r() < 0.72) c.fillRect(x - wide * 0.09, y, wide * 0.18, wide * 0.32);
  };
  tower(bx - u * 3.4, u * 1.7, u * 6, true);
  tower(bx + u * 3.4, u * 1.7, u * 5, true);
  tower(bx, u * 5.4, u * 3.4, false);
  tower(bx - u * 0.9, u * 1.9, u * 9, true);
  tower(bx + u * 1.6, u * 1.5, u * 6.6, false);
  glow(c, bx, by - u * 3, u * 9, '255,200,110', 0.16);
  const near = ridge(c, w, h * 0.96, h * 0.05, 0, '#0a1024', r, h);
  for (let x = 0; x < w; x += 16 + r() * 34) if (Math.abs(x - bx) > u * 4) pine(c, x, near(x) + 6, h * (0.05 + r() * 0.09), '#0a1024');
}
/** Sun and Moon: ridges in the morning mist, the last of the moon on one side and the sun on the other. */
function peaks(c: C, w: number, h: number, r: Rand): void {
  sky(c, w, h, ['#27466f', '#5b7fa6', '#c9a9a6', '#ffd9a0']);
  c.fillStyle = fade(c, 0, 0, w, 0, ['rgba(20,28,74,.75)', 'rgba(20,28,74,0)', 'rgba(255,190,110,.25)']);
  c.fillRect(0, 0, w, h);
  stars(c, w * 0.4, h * 0.4, 60, r);
  disc(c, w * 0.1, h * 0.2, h * 0.05, 'rgba(235,244,255,.92)');
  glow(c, w * 0.1, h * 0.2, h * 0.26, '200,220,255', 0.4);
  glow(c, w * 0.88, h * 0.42, h * 0.7, '255,226,160', 0.9);
  disc(c, w * 0.88, h * 0.42, h * 0.06, '#fff6d8');
  const tones = ['#93a3bd', '#6f88a9', '#4d6a8d', '#34506f', '#203851'];
  tones.forEach((t, i) => {
    const base = h * (0.62 + i * 0.09);
    ridge(c, w, base, h * (0.2 - i * 0.022), 0.95 - i * 0.12, t, r, h);
    c.fillStyle = fade(c, 0, base, 0, base + h * 0.13, ['rgba(255,236,214,0)', `rgba(255,236,214,${0.24 - i * 0.04})`]);
    c.fillRect(0, base, w, h * 0.13);
  });
  const near = ridge(c, w, h * 0.985, h * 0.04, 0, '#10223a', r, h);
  for (let x = 0; x < w; x += 14 + r() * 40) pine(c, x, near(x) + 6, h * (0.07 + r() * 0.12), '#10223a');
}
/** Snakes and Ladders: a clearing in the jungle. */
function jungle(c: C, w: number, h: number, r: Rand): void {
  sky(c, w, h, ['#0c3b33', '#1f6a4b', '#4f9a5a', '#174b38']);
  glow(c, w * 0.5, h * 0.28, h * 0.8, '236,255,170', 0.5);
  shafts(c, w, h, '240,255,190', 0.16, r);
  const leaf = (x: number, y: number, a: number, l: number, fat: number, color: string) => {
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(l * 0.45, -l * fat, l, 0);
    c.quadraticCurveTo(l * 0.45, l * fat, 0, 0);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,.09)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(l * 0.92, 0);
    c.stroke();
    c.restore();
  };
  const layers: [string[], number, number][] = [[['#2a7a50', '#256e4b'], 0.3, 0.16], [['#17573c', '#1b6242'], 0.2, 0.2], [['#0b3526', '#0e402d'], 0.1, 0.26]];
  for (const [tones, reach, size] of layers)
    for (let i = 0; i < 34; i++) {
      const left = i % 2 === 0;
      const x = left ? -10 + r() * w * reach * 0.5 : w + 10 - r() * w * reach * 0.5;
      const y = r() * h * 1.05;
      leaf(x, y, (left ? 0 : Math.PI) + (r() - 0.5) * 1.5, h * size * (0.7 + r() * 0.7), 0.2 + r() * 0.14, tones[i % 2]);
    }
  for (let i = 0; i < 30; i++) leaf(r() * w, h + 12, -Math.PI / 2 + (r() - 0.5) * 1.3, h * (0.08 + r() * 0.12), 0.18, i % 2 ? '#0b3526' : '#0e402d');
  // Hanging vines
  c.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const x = r() * w;
    const long = h * (0.06 + r() * 0.24) * (Math.abs(x / w - 0.5) + 0.25);
    c.strokeStyle = '#0d4530';
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(x, 0);
    c.quadraticCurveTo(x + 12, long * 0.6, x + (r() - 0.5) * 20, long);
    c.stroke();
    for (let y = 14; y < long; y += 15) leaf(x + 3, y, y % 2 ? 0.7 : 2.4, 13, 0.3, '#14573c');
  }
}
/** Box It and Stock School: a city at night over a river. */
function city(c: C, w: number, h: number, r: Rand): void {
  sky(c, w, h, ['#0c1030', '#231f58', '#5c3576', '#c26a83']);
  stars(c, w, h * 0.45, 90, r);
  const water = h * 0.86;
  glow(c, w * 0.5, water, h * 0.7, '255,150,140', 0.4);
  const rows: [string, number, number, number][] = [['#3b2c66', 0.5, 0.3, 0.12], ['#261f4e', 0.62, 0.36, 0.3], ['#14122f', 0.74, 0.32, 0.55]];
  for (const [tone, base, tall, lit] of rows) {
    for (let x = -10; x < w; ) {
      const wide = 34 + r() * 62;
      const side = Math.abs((x + wide / 2) / w - 0.5) * 2; // taller towards the sides, where the board is not
      const top = h * (base + 0.14) - h * tall * (0.25 + r() * 0.45 + side * 0.35);
      c.fillStyle = tone;
      c.fillRect(x, top, wide, water - top);
      if (r() < 0.25) c.fillRect(x + wide / 2 - 1.5, top - h * 0.05, 3, h * 0.05);
      for (let wy = top + 9; wy < water - 10; wy += 13)
        for (let wx = x + 7; wx < x + wide - 9; wx += 11)
          if (r() < lit * 0.55) {
            c.fillStyle = r() < 0.75 ? `rgba(255,214,130,${0.35 + lit * 0.7})` : `rgba(150,220,255,${0.3 + lit * 0.5})`;
            c.fillRect(wx, wy, 5, 6);
          }
      x += wide + r() * 6;
    }
  }
  c.fillStyle = fade(c, 0, water, 0, h, ['#4a2c5e', '#0d0d26']);
  c.fillRect(0, water, w, h - water);
  for (let i = 0; i < 150; i++) {
    const y = water + 3 + r() * (h - water);
    c.fillStyle = r() < 0.7 ? 'rgba(255,205,130,.2)' : 'rgba(140,210,255,.18)';
    c.fillRect(r() * w, y, 8 + r() * 30, 1.6);
  }
}
/** Sketch It: a studio wall with chalk drawings and string lights. */
function studio(c: C, w: number, h: number, r: Rand): void {
  sky(c, w, h, ['#2b4a4d', '#274347', '#1c3135']);
  glow(c, w * 0.5, h * 0.1, h * 1.1, '255,226,170', 0.22);
  for (let i = 0; i < 260; i++) {
    c.fillStyle = `rgba(255,255,255,${r() * 0.022})`;
    c.fillRect(r() * w, r() * h, 60 + r() * 220, 1 + r() * 3);
  }
  const doodles: ((s: number) => void)[] = [
    (s) => {
      for (let i = 0; i <= 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const l = i % 2 ? s * 0.42 : s;
        c.lineTo(Math.cos(a) * l, Math.sin(a) * l);
      }
    },
    (s) => {
      c.moveTo(-s, s);
      c.lineTo(-s, -s * 0.1);
      c.lineTo(0, -s);
      c.lineTo(s, -s * 0.1);
      c.lineTo(s, s);
      c.closePath();
      c.rect(-s * 0.25, s * 0.3, s * 0.5, s * 0.7);
    },
    (s) => {
      c.ellipse(0, 0, s, s * 0.55, 0, 0, TAU);
      c.moveTo(-s, 0);
      c.lineTo(-s * 1.6, -s * 0.5);
      c.lineTo(-s * 1.6, s * 0.5);
      c.closePath();
      c.moveTo(s * 0.6, -s * 0.1);
      c.arc(s * 0.52, -s * 0.1, s * 0.08, 0, TAU);
    },
    (s) => {
      c.arc(0, 0, s * 0.5, 0, TAU);
      for (let i = 0; i < 8; i++) {
        const a = (i * TAU) / 8;
        c.moveTo(Math.cos(a) * s * 0.68, Math.sin(a) * s * 0.68);
        c.lineTo(Math.cos(a) * s, Math.sin(a) * s);
      }
    },
    (s) => {
      c.moveTo(-s, s * 0.2);
      c.lineTo(s, s * 0.2);
      c.lineTo(s * 0.6, s * 0.8);
      c.lineTo(-s * 0.6, s * 0.8);
      c.closePath();
      c.moveTo(0, s * 0.2);
      c.lineTo(0, -s);
      c.lineTo(s * 0.7, 0);
      c.closePath();
    },
  ];
  c.lineWidth = 3;
  c.lineJoin = c.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const x = (r() < 0.5 ? r() * 0.26 : 1 - r() * 0.26) * w;
    c.save();
    c.translate(x, h * (0.16 + r() * 0.8));
    c.rotate((r() - 0.5) * 0.7);
    c.strokeStyle = ['rgba(255,240,210,.2)', 'rgba(255,200,120,.22)', 'rgba(140,225,240,.2)', 'rgba(255,160,170,.2)'][i % 4];
    c.beginPath();
    doodles[i % doodles.length](20 + r() * 30);
    c.stroke();
    c.restore();
  }
  // String lights along the top
  c.strokeStyle = 'rgba(8,18,20,.8)';
  c.lineWidth = 2;
  const gap = Math.max(180, w / 6);
  for (let x = -gap / 2; x < w; x += gap) {
    c.beginPath();
    c.moveTo(x, 66);
    c.quadraticCurveTo(x + gap / 2, 112, x + gap, 66);
    c.stroke();
    for (let i = 1; i < 5; i++) {
      const t = i / 5;
      const y = 66 + 92 * t * (1 - t);
      glow(c, x + gap * t, y + 7, 26, '255,205,120', 0.6);
      disc(c, x + gap * t, y + 7, 4, '#ffe9b8');
    }
  }
}

// ---------- Pinch Shot: one valley in eight kinds of light ----------
interface Valley {
  sky: string[];
  far: string;
  mid: string;
  near: string;
  grass: [string, string];
  /** The sun or moon: where across, how high, its colour and its light. */
  orb: [number, number, string, string];
  cloud: string;
  trees: 'pine' | 'palm' | 'none';
  stars?: boolean;
  rough: number;
}
const VALLEYS: Valley[] = [
  { sky: ['#4aa5d8', '#9fd4ea', '#f6ecc6'], far: '#8fb6c4', mid: '#5f9a86', near: '#3f7d5b', grass: ['#6fb457', '#2f5f34'], orb: [0.72, 0.2, '#fffbe2', '255,250,210'], cloud: 'rgba(255,255,255,.6)', trees: 'pine', rough: 0.4 },
  { sky: ['#2f5f9c', '#f0a36b', '#ffdc9a'], far: '#b07f86', mid: '#80606f', near: '#5a4650', grass: ['#a3904a', '#4c3a26'], orb: [0.5, 0.44, '#fff2c4', '255,214,130'], cloud: 'rgba(255,214,180,.4)', trees: 'pine', rough: 0.6 },
  { sky: ['#e2935d', '#f6c987', '#fbe7bd'], far: '#d99b6d', mid: '#c27f52', near: '#a5653f', grass: ['#e0b070', '#8d5a34'], orb: [0.62, 0.22, '#fffdf0', '255,244,206'], cloud: 'rgba(255,246,226,.35)', trees: 'palm', rough: 0 },
  { sky: ['#0b1233', '#27386f', '#6a6ea6'], far: '#36437a', mid: '#262f5e', near: '#181f45', grass: ['#2b4a4c', '#0d1a28'], orb: [0.78, 0.2, '#f2efe0', '210,225,255'], cloud: 'rgba(170,185,235,.12)', trees: 'pine', stars: true, rough: 0.8 },
  { sky: ['#7fa9c9', '#c3dbe8', '#f4f8fa'], far: '#b8cfdd', mid: '#94b3c7', near: '#6f93ab', grass: ['#f4fafc', '#9dbccd'], orb: [0.66, 0.26, '#ffffff', '255,255,255'], cloud: 'rgba(255,255,255,.55)', trees: 'pine', rough: 0.95 },
  { sky: ['#231a52', '#8a3f86', '#ff9a72'], far: '#744080', mid: '#4d2f68', near: '#30214d', grass: ['#5c4675', '#1c1434'], orb: [0.56, 0.5, '#ffe3a8', '255,190,120'], cloud: 'rgba(255,160,170,.25)', trees: 'palm', stars: true, rough: 0.1 },
  { sky: ['#26323f', '#4c6272', '#91a5a8'], far: '#566a76', mid: '#3f525c', near: '#2c3d44', grass: ['#5d7a57', '#1f2f27'], orb: [0.36, 0.2, 'rgba(235,240,240,.5)', '225,235,235'], cloud: 'rgba(30,42,52,.42)', trees: 'pine', rough: 0.85 },
  { sky: ['#1a0f33', '#5b1f4d', '#d9553f', '#ffb45e'], far: '#6a2a4c', mid: '#451d3d', near: '#2a142e', grass: ['#5a2f38', '#180b1c'], orb: [0.7, 0.36, '#ffd58a', '255,150,90'], cloud: 'rgba(255,120,90,.22)', trees: 'none', stars: true, rough: 1 },
];
/** Paints the valley of one level. ground is where the towers stand, in pixels from the top. */
export function valley(c: C, w: number, h: number, ground: number, level: number): void {
  const v = VALLEYS[level % VALLEYS.length];
  const r = dice(level + 3);
  sky(c, w, ground, v.sky);
  if (v.stars) stars(c, w, ground * 0.6, 120, r);
  const [ox, oy, disk, light] = v.orb;
  glow(c, w * ox, ground * oy, ground * 0.6, light, 0.7);
  disc(c, w * ox, ground * oy, ground * 0.055, disk);
  for (let i = 0; i < 9; i++) cloud(c, r() * w, ground * (0.1 + r() * 0.36), 90 + r() * 200, v.cloud, r);
  ridge(c, w, ground * 0.78, ground * 0.17, v.rough, v.far, r, ground);
  ridge(c, w, ground * 0.88, ground * 0.12, v.rough * 0.8, v.mid, r, ground);
  const near = ridge(c, w, ground * 0.965, ground * 0.05, 0, v.near, r, ground);
  if (v.trees !== 'none')
    for (let x = r() * 30; x < w; x += 26 + r() * 90) {
      const s = ground * (0.06 + r() * 0.09);
      if (v.trees === 'pine') pine(c, x, near(x) + 5, s, v.near);
      else palm(c, x, near(x) + 5, s * 1.3, r() - 0.5, v.near);
    }
  // Darker at the top, where the words are
  c.fillStyle = fade(c, 0, 0, 0, 110, ['rgba(8,14,34,.6)', 'rgba(8,14,34,0)']);
  c.fillRect(0, 0, w, 110);
  // The ground, with a lit edge and tufts
  c.fillStyle = fade(c, 0, ground, 0, Math.max(h, ground + 40), [v.grass[0], v.grass[1]]);
  c.fillRect(0, ground, w, h - ground + 2);
  c.fillStyle = 'rgba(255,255,255,.25)';
  c.fillRect(0, ground, w, 2);
  c.strokeStyle = v.grass[0];
  c.lineWidth = 2;
  c.lineCap = 'round';
  c.beginPath();
  for (let x = 0; x < w; x += 5 + r() * 14) {
    const t = 3 + r() * 7;
    c.moveTo(x, ground + 2);
    c.lineTo(x + (r() - 0.5) * 6, ground - t);
  }
  c.stroke();
  for (let i = 0; i < 60; i++) {
    c.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.08})`;
    c.beginPath();
    c.ellipse(r() * w, ground + 10 + r() * (h - ground), 10 + r() * 34, 2 + r() * 4, 0, 0, TAU);
    c.fill();
  }
}

// ---------- Eight Ball: the room seen from above ----------
/** Floor boards, a rug under the table, and the lamp's light. tones are the room's two colours. */
export function poolRoom(c: C, w: number, h: number, tones: [string, string], ink: string, rug: { x: number; y: number; w: number; h: number }): void {
  const r = dice(5);
  sky(c, w, h, tones);
  const board = Math.max(44, Math.min(w, h) * 0.085);
  for (let y = 0; y < h; y += board) {
    for (let x = -r() * 300; x < w; ) {
      const long = 220 + r() * 320;
      c.fillStyle = r() < 0.5 ? `rgba(255,206,150,${0.05 + r() * 0.09})` : `rgba(0,0,0,${0.03 + r() * 0.12})`;
      c.fillRect(x, y, long, board);
      c.strokeStyle = 'rgba(255,225,190,.08)';
      c.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        const gy = y + r() * board;
        c.beginPath();
        c.moveTo(x + 8, gy);
        c.bezierCurveTo(x + long * 0.3, gy + (r() - 0.5) * 9, x + long * 0.6, gy + (r() - 0.5) * 9, x + long - 8, gy);
        c.stroke();
      }
      c.fillStyle = 'rgba(0,0,0,.32)';
      c.fillRect(x + long - 1, y, 2, board);
      x += long;
    }
    c.fillStyle = 'rgba(0,0,0,.34)';
    c.fillRect(0, y, w, 2);
  }
  // The rug, with a border in the table's own colour
  const m = Math.min(rug.w, rug.h) * 0.055;
  const rr = (inset: number) => {
    c.beginPath();
    c.roundRect(rug.x - m + inset, rug.y - m + inset, rug.w + (m - inset) * 2, rug.h + (m - inset) * 2, 10);
  };
  c.save();
  c.shadowColor = 'rgba(0,0,0,.5)';
  c.shadowBlur = 18;
  rr(0);
  c.fillStyle = tones[1];
  c.fill();
  c.restore();
  rr(0);
  c.fillStyle = 'rgba(255,255,255,.06)';
  c.fill();
  c.strokeStyle = ink;
  c.globalAlpha = 0.4;
  c.lineWidth = 2;
  rr(m * 0.24);
  c.stroke();
  c.setLineDash([3, 9]);
  c.lineWidth = 4;
  rr(m * 0.55);
  c.stroke();
  c.setLineDash([]);
  c.globalAlpha = 1;
  // One lamp over the table: light in the middle, dark in the corners
  c.save();
  c.globalCompositeOperation = 'lighter';
  glow(c, w / 2, h / 2, Math.max(w, h) * 0.9, '255,205,140', 0.5);
  c.restore();
  const dark = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.5, w / 2, h / 2, Math.hypot(w, h) * 0.56);
  dark.addColorStop(0, 'rgba(0,0,0,0)');
  dark.addColorStop(1, 'rgba(0,0,0,.42)');
  c.fillStyle = dark;
  c.fillRect(0, 0, w, h);
}

// ---------- Behind a page ----------
const PLACES = { bay, deep, castle, peaks, jungle, city, studio };
export type Place = keyof typeof PLACES;
/** What drifts over each place: colour, how fast up (below zero is down), and size. */
const SPECKS: Partial<Record<Place, [string, number, number, number]>> = {
  deep: ['200,250,255', 26, 3.2, 26],
  jungle: ['240,255,150', 5, 2.4, 20],
  bay: ['255,226,170', 4, 1.8, 14],
  peaks: ['255,255,255', -9, 1.9, 30],
  castle: ['200,215,255', 3, 1.4, 14],
};
const stillness = (): boolean => {
  try {
    return localStorage.getItem('opi-plain') === 'on';
  } catch {
    return false;
  }
};
/** Puts a place behind the page. */
export function backdrop(place: Place): void {
  if (stillness()) return;
  const el = document.createElement('canvas');
  const over = document.createElement('canvas');
  for (const e of [el, over]) {
    e.className = 'backdrop';
    e.setAttribute('aria-hidden', 'true');
  }
  document.body.prepend(el, over);
  let w = 0;
  let h = 0;
  const paint = () => {
    if (innerWidth === w && innerHeight === h) return;
    w = innerWidth;
    h = innerHeight;
    if (!w || !h) return;
    const dpr = Math.min(1.5, devicePixelRatio || 1);
    el.width = Math.round(w * dpr);
    el.height = Math.round(h * dpr);
    over.width = w;
    over.height = h;
    const c = el.getContext('2d', { alpha: false })!;
    c.scale(dpr, dpr);
    PLACES[place](c, w, h, dice(11));
    // A little darker, so the board and the words on top stay the brightest things
    c.fillStyle = 'rgba(6,10,24,.2)';
    c.fillRect(0, 0, w, h);
    c.fillStyle = fade(c, 0, 0, 0, 90, ['rgba(6,10,24,.55)', 'rgba(6,10,24,0)']);
    c.fillRect(0, 0, w, 90);
  };
  let late = 0;
  addEventListener('resize', () => {
    window.clearTimeout(late);
    late = window.setTimeout(paint, 120);
  });
  paint();
  const s = SPECKS[place];
  if (!s) return;
  const [rgb, rise, size, many] = s;
  const bits = Array.from({ length: many }, () => ({ x: Math.random(), y: Math.random(), k: 0.4 + Math.random() * 0.8, p: Math.random() * TAU }));
  const c = over.getContext('2d')!;
  // Twenty pictures a second are plenty for something this slow, and leave the computer to the call
  window.setInterval(() => {
    if (document.hidden || !w) return;
    const t = performance.now() / 1000;
    c.clearRect(0, 0, w, h);
    for (const b of bits) {
      b.y -= (rise * b.k) / h / 20;
      if (b.y < -0.03) b.y = 1.03;
      if (b.y > 1.03) b.y = -0.03;
      c.fillStyle = `rgba(${rgb},${0.16 + 0.3 * (0.5 + 0.5 * Math.sin(t * 1.2 * b.k + b.p))})`;
      c.beginPath();
      c.arc(b.x * w + Math.sin(t * 0.5 * b.k + b.p) * 18, b.y * h, size * b.k, 0, TAU);
      c.fill();
    }
  }, 50);
}
