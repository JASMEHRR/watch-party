// ASCII creatures for the site's screensaver: the same drawing code as JasMehr's ASCII Pond desktop app, written
// for these projects. Loaded by src/creatures.ts only when the screensaver first starts.
// ASCII Pond: seven procedural creatures drawn as characters on one canvas. Every creature is a shape function
// sampled at each character cell, every frame; there are no sprites. Plain script (no modules) so it runs from
// file://, as a browser new tab page, and inside the Electron pop-up window.
(function () {
  'use strict';

  // ---------- Small maths ----------
  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  function hash2(i, j, s) {
    let h = (i * 374761393 + j * 668265263 + s * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function noise(x, y, s) {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = x - i;
    const fy = y - j;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const a = hash2(i, j, s);
    const b = hash2(i + 1, j, s);
    const c = hash2(i, j + 1, s);
    const d = hash2(i + 1, j + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  /** Distance from a point to a line segment. */
  function seg(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return Math.hypot(px - ax - dx * t, py - ay - dy * t);
  }
  const ell = (u, v, cu, cv, a, b) => ((u - cu) / a) ** 2 + ((v - cv) / b) ** 2;

  // ---------- Colours ----------
  const COLORS = [];
  const COLOR_ID = new Map();
  function col(hex) {
    if (!COLOR_ID.has(hex)) {
      COLOR_ID.set(hex, COLORS.length);
      COLORS.push(hex);
    }
    return COLOR_ID.get(hex);
  }
  const THEMES = {
    dark: { bg: '#0d1117', dim: 'rgba(160, 180, 210, 0.22)', grid: 'rgba(255,255,255,0.035)', text: '#e8ecf2', sub: 'rgba(232,236,242,0.55)' },
    black: { bg: '#000000', dim: 'rgba(160, 180, 210, 0.2)', grid: 'rgba(255,255,255,0.03)', text: '#eef0f3', sub: 'rgba(238,240,243,0.5)' },
    light: { bg: '#f3efe6', dim: 'rgba(60, 70, 90, 0.25)', grid: 'rgba(0,0,0,0.04)', text: '#1d2230', sub: 'rgba(29,34,48,0.55)' },
  };
  /** On a light page, pale colours (a white crane, a white koi) are darkened so they still read. */
  function themed(hex, theme) {
    if (theme !== 'light') return hex;
    const n = parseInt(hex.slice(1), 16);
    const r = n >> 16;
    const g = (n >> 8) & 255;
    const b = n & 255;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (lum < 0.62) return hex;
    const k = 0.45;
    const to = (x, t) => Math.round(x + (t - x) * k);
    return `rgb(${to(r, 70)}, ${to(g, 80)}, ${to(b, 100)})`;
  }

  // ---------- The character grid ----------
  const CW = 6; // cell width, px
  const CH = 10; // cell height, px
  const RAMP = '.:-=+*oxO#%@';
  const FONT = `700 ${CH}px "Cascadia Mono", "Cascadia Code", Consolas, "SF Mono", Menlo, monospace`;
  const SUB = [
    [-CW / 4, -CH / 4],
    [CW / 4, -CH / 4],
    [-CW / 4, CH / 4],
    [CW / 4, CH / 4],
  ];

  class Grid {
    /** cw, chh: the cell size. Below about 4 by 6 the cells are fine enough that one sample each is plenty. */
    resize(w, h, cw = CW, chh = CH) {
      this.cellW = cw;
      this.cellH = chh;
      this.fine = cw < CW * 0.6;
      this.sub = SUB.map(([a, b]) => [(a * cw) / CW, (b * chh) / CH]);
      this.cols = Math.ceil(w / cw) + 1;
      this.rows = Math.ceil(h / chh) + 1;
      const n = this.cols * this.rows;
      this.cov = new Float32Array(n);
      this.col = new Uint16Array(n);
      this.ch = new Uint16Array(n);
      this.layer = new Uint8Array(n);
      this.energy = new Float32Array(n);
      this.tmp = new Float32Array(n);
    }
    clear() {
      this.cov.fill(0);
      this.ch.fill(0);
      this.layer.fill(0);
    }
  }

  /**
   * Draws one creature: `fn(u, v)` is called at sample points in the creature's own frame (u forward along its
   * heading, v across it, both in px) and returns how solid the creature is there (0 to 1), setting pen.c to a
   * colour id and, for a special mark like an eye, pen.ch to a character.
   */
  const pen = {
    c: 0,
    ch: 0,
    /** When 0 or more, every mark of the creature being drawn takes this colour id (one colour per creature). */
    tint: -1,
    /** ru and rv: how far the creature reaches along and across its heading, so only cells near it are sampled. */
    shape(grid, cx, cy, heading, ru, rv, layer, fn) {
      const cos = Math.cos(heading);
      const sin = Math.sin(heading);
      const hx = Math.abs(cos) * ru + Math.abs(sin) * rv;
      const hy = Math.abs(sin) * ru + Math.abs(cos) * rv;
      const cw = grid.cellW;
      const chh = grid.cellH;
      const sub = grid.sub;
      const samples = grid.fine ? 1 : 4;
      const c0 = Math.max(0, Math.floor((cx - hx) / cw));
      const c1 = Math.min(grid.cols - 1, Math.ceil((cx + hx) / cw));
      const r0 = Math.max(0, Math.floor((cy - hy) / chh));
      const r1 = Math.min(grid.rows - 1, Math.ceil((cy + hy) / chh));
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const px = c * cw + cw / 2;
          const py = r * chh + chh / 2;
          let sum = 0;
          let best = 0;
          let bc = 0;
          let bch = 0;
          for (let k = 0; k < samples; k++) {
            const dx = px + (samples > 1 ? sub[k][0] : 0) - cx;
            const dy = py + (samples > 1 ? sub[k][1] : 0) - cy;
            pen.ch = 0;
            const d = fn(dx * cos + dy * sin, -dx * sin + dy * cos);
            if (d > 0) {
              sum += d;
              if (d > best) {
                best = d;
                bc = pen.c;
                bch = pen.ch;
              }
            }
          }
          if (sum <= 0) continue;
          const cov = sum / samples;
          const i = r * grid.cols + c;
          const higher = layer > grid.layer[i] && cov > 0.22;
          if (higher || (layer === grid.layer[i] && cov > grid.cov[i]) || grid.cov[i] === 0) {
            grid.cov[i] = cov;
            grid.col[i] = pen.tint >= 0 ? pen.tint : bc;
            grid.ch[i] = bch;
            grid.layer[i] = layer;
          }
        }
      }
    },
    /** Leaves a little disturbance in the water or air where a creature passes. */
    wake(grid, x, y, amount) {
      const c = Math.floor(x / grid.cellW);
      const r = Math.floor(y / grid.cellH);
      if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return;
      const i = r * grid.cols + c;
      grid.energy[i] = Math.min(1, grid.energy[i] + amount);
    },
  };
  const ch = (s) => s.charCodeAt(0);
  /** One colour per creature (opts.tints), soft enough to read over light and dark pages. */
  const TINTS = ['#ff8f6b', '#f5c451', '#7fd6ea', '#b9a3ff', '#8be0a4', '#ff9ec7', '#e8eef7', '#ffb86b', '#6fb7ff'];
  /** [r, g, b, a] from '#rrggbb', 'rgb(...)' or 'rgba(...)'. */
  function rgbOf(c) {
    if (c[0] === '#') {
      const n = parseInt(c.slice(1, 7), 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
    }
    const m = c.match(/[d.]+/g) || ['255', '255', '255'];
    return [Number(m[0]), Number(m[1]), Number(m[2]), m[3] === undefined ? 1 : Number(m[3])];
  }

  // ---------- Shared movement ----------
  function steer(c, tx, ty, strength, dt) {
    const want = Math.atan2(ty - c.y, tx - c.x);
    let d = want - c.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    c.heading += clamp(d, -strength * dt, strength * dt);
  }
  function wander(c, rate, dt) {
    c.turn += rand(-1, 1) * rate * dt;
    c.turn *= 0.97;
    c.heading += c.turn * dt;
  }
  /** Turns a creature back towards the middle of its area before it leaves (not while it is leaving). */
  function keepIn(c, box, margin, dt) {
    if (c.leaving) return;
    if (c.x < box.x0 + margin || c.x > box.x1 - margin || c.y < box.y0 + margin || c.y > box.y1 - margin) {
      steer(c, (box.x0 + box.x1) / 2 + rand(-80, 80), (box.y0 + box.y1) / 2 + rand(-60, 60), 2.2, dt);
    }
  }
  function moveForward(c, dt) {
    c.x += Math.cos(c.heading) * c.speed * dt;
    c.y += Math.sin(c.heading) * c.speed * dt;
  }
  function flee(c, x, y, r, power) {
    const d = Math.hypot(c.x - x, c.y - y);
    if (d > r) return false;
    c.heading = Math.atan2(c.y - y, c.x - x) + rand(-0.4, 0.4);
    c.boost = power * (1 - d / r) + power * 0.4;
    return true;
  }

  // ---------- The seven creatures ----------
  const KOI_KINDS = [
    { name: 'kohaku', base: '#f4efe6', patch: '#ea4a2e', patch2: null },
    { name: 'showa', base: '#f2ede4', patch: '#e2452a', patch2: '#5a5e6c' },
    { name: 'ogon', base: '#f2b632', patch: '#ffd66b', patch2: null },
    { name: 'asagi', base: '#7f9bb8', patch: '#e9783d', patch2: null },
    { name: 'tancho', base: '#f6f2ea', patch: '#f6f2ea', patch2: null, crown: true },
  ];

  const CREATURES = {
    koi: {
      label: 'Koi',
      layer: 1,
      create(box) {
        const variety = pick(KOI_KINDS);
        return { L: rand(100, 150), variety, seed: Math.floor(rand(1, 9999)), speed: rand(32, 52), base: 0 };
      },
      update(c, world, dt) {
        const food = world.nearestFood(c.x, c.y, 420);
        if (food) {
          steer(c, food.x, food.y, 2.4, dt);
          c.base = 78;
          const hx = c.x + Math.cos(c.heading) * c.L * 0.45;
          const hy = c.y + Math.sin(c.heading) * c.L * 0.45;
          if (Math.hypot(food.x - hx, food.y - hy) < 16) world.eat(food, hx, hy);
        } else if (c.school) {
          // In a school: head for its own place in the group, faster when it has fallen behind.
          const s = c.school;
          const cos = Math.cos(s.h);
          const sin = Math.sin(s.h);
          const tx = s.x + c.slotX * cos - c.slotY * sin + cos * 40;
          const ty = s.y + c.slotX * sin + c.slotY * cos + sin * 40;
          steer(c, tx, ty, 2.6, dt);
          wander(c, 0.6, dt);
          const behind = (tx - c.x) * cos + (ty - c.y) * sin - 40;
          c.base = s.speed * clamp(1 + behind / 70, 0.6, 2.2);
        } else {
          wander(c, 1.6, dt);
          c.base = c.cruise;
        }
        c.speed += ((c.base || c.cruise) + c.boost - c.speed) * Math.min(1, dt * 2);
        c.boost *= Math.pow(0.25, dt);
        c.phase += dt * (2.2 + c.speed / 22);
        if (Math.random() < dt * 8) pen.wake(world.grid, c.x - Math.cos(c.heading) * c.L * 0.5, c.y - Math.sin(c.heading) * c.L * 0.5, 0.35);
      },
      draw(c, world) {
        const L = c.L;
        const k = c.variety;
        const base = col(k.base);
        const patch = col(k.patch);
        const patch2 = k.patch2 ? col(k.patch2) : 0;
        const fin = col(k.name === 'ogon' ? '#ffe08a' : k.name === 'asagi' ? '#a9bfd4' : '#f7f1e8');
        const eye = col('#24262e');
        const s0 = c.seed;
        pen.shape(world.grid, c.x, c.y, c.heading, L * 0.6, L * 0.36, 1, (u, v) => {
          const s = u / L;
          if (s > 0.52 || s < -0.58) return 0;
          const off = L * 0.07 * Math.sin(s * 5.2 - c.phase) * (0.55 - s);
          const vs = v - off;
          if (s >= -0.36) {
            let w = L * (0.035 + 0.12 * Math.sqrt(Math.max(0, 1 - ((s - 0.12) / 0.42) ** 2)));
            if (s > 0.4) w *= Math.sqrt(Math.max(0, 1 - ((s - 0.4) / 0.125) ** 2));
            const a = Math.abs(vs);
            if (a < w) {
              if (s > 0.36 && s < 0.43 && a > w * 0.42 && a < w * 0.78) {
                pen.c = eye;
                pen.ch = ch('o');
                return 1;
              }
              if (k.crown && ell(s, vs / L, 0.3, 0, 0.07, 0.05) < 1) {
                pen.c = col('#ea4a2e');
                return 1;
              }
              const n = noise(s * 7 + s0, (vs / L) * 9 + s0 * 0.3, s0);
              pen.c = n > 0.62 ? patch : patch2 && n < 0.2 ? patch2 : base;
              return 0.72 + 0.28 * (1 - a / w);
            }
            // Pectoral fins, sweeping
            const pw = L * (0.035 + 0.12 * Math.sqrt(Math.max(0, 1 - ((0.17 - 0.12) / 0.42) ** 2)));
            const flap = 0.75 + 0.25 * Math.sin(c.phase * 0.5);
            if (ell(s * L, a, L * 0.14, pw + L * 0.06 * flap, L * 0.07, L * 0.055 * flap) < 1) {
              pen.c = fin;
              return 0.5;
            }
            return 0;
          }
          // Tail fin: a forked fan
          const t = (-0.34 - s) / 0.24;
          const fw = L * (0.03 + 0.2 * t);
          const a = Math.abs(vs);
          if (a < fw && !(t > 0.55 && a < fw * 0.5 * ((t - 0.55) / 0.45))) {
            pen.c = fin;
            return 0.55 - 0.2 * t;
          }
          return 0;
        });
      },
    },

    butterfly: {
      label: 'Butterflies',
      layer: 3,
      create() {
        const pal = pick([
          { wing: '#3d8bff', edge: '#1d4fb8', spot: '#e6f0ff' },
          { wing: '#ff8a1f', edge: '#a8460f', spot: '#fff1dc' },
          { wing: '#c56bff', edge: '#6a2fb0', spot: '#f6e9ff' },
          { wing: '#ffd23d', edge: '#b0801a', spot: '#fff8d6' },
        ]);
        return { L: rand(95, 125), pal, seed: Math.floor(rand(1, 9999)), speed: rand(55, 85), glide: 0 };
      },
      update(c, world, dt) {
        wander(c, 6, dt);
        c.speed += (c.cruise + c.boost - c.speed) * Math.min(1, dt * 3);
        c.boost *= Math.pow(0.3, dt);
        c.glide -= dt;
        if (c.glide <= 0 && Math.random() < dt * 0.25) c.glide = rand(0.4, 0.9);
        if (c.glide <= 0) c.phase += dt * (11 + c.boost / 30);
        c.bob += dt * 3;
      },
      draw(c, world) {
        const L = c.L;
        const f = c.glide > 0 ? 1 : 0.3 + 0.7 * Math.abs(Math.cos(c.phase));
        const wing = col(c.pal.wing);
        const edge = col(c.pal.edge);
        const spot = col(c.pal.spot);
        const body = col('#3a2f2a');
        const y = c.y + Math.sin(c.bob) * 4;
        pen.shape(world.grid, c.x, y, c.heading, L * 0.6, L * 0.6, 3, (u, v) => {
          const a = Math.abs(v);
          if (a < L * 0.035 && u > -L * 0.22 && u < L * 0.18) {
            pen.c = body;
            return 0.95;
          }
          if (u > L * 0.17 && u < L * 0.32 && Math.abs(a - (u - L * 0.17) * 0.7) < 1.6) {
            pen.c = body;
            return 0.5;
          }
          // Wings in polar form around the body: a pointed forewing reaching forward and out, a rounder hindwing
          // behind it, and a notch between them. A flap folds the wings in towards the body (top-down view).
          const ua = u + L * 0.02;
          const out = a / f;
          const r = Math.hypot(ua, out);
          if (r < 2 || r > L * 0.56) return 0;
          const th = Math.atan2(out, ua); // 0 forward, PI/2 straight out, PI back
          const g = (x, m, w) => Math.exp(-(((x - m) / w) ** 2));
          const fore = L * 0.56 * g(th, 1.05, 0.42);
          const hind = L * 0.4 * g(th, 2.15, 0.38);
          const reach = Math.max(fore, hind);
          if (r < reach) {
            const k = r / reach;
            const isFore = fore >= hind;
            const n = noise(ua * 0.2 + c.seed, out * 0.2, c.seed);
            if (k > 0.78) {
              pen.c = k > 0.86 && n > 0.55 ? spot : edge;
              return 0.9;
            }
            if (!isFore && k > 0.45 && k < 0.6 && n > 0.6) {
              pen.c = spot;
              pen.ch = ch('o');
              return 0.9;
            }
            pen.c = wing;
            return 0.62 + 0.3 * (1 - k);
          }
          return 0;
        });
      },
    },

    jellyfish: {
      label: 'Jellyfish',
      layer: 1,
      upright: true,
      create() {
        const pal = pick([
          { bell: '#ff7ad9', arm: '#ffc2ee' },
          { bell: '#7ae4ff', arm: '#c9f4ff' },
          { bell: '#b08bff', arm: '#ddd0ff' },
        ]);
        return { R: rand(26, 40), pal, seed: Math.floor(rand(1, 9999)), speed: 0, vx: rand(-8, 8), vy: -rand(4, 12), pulseAt: rand(0, TAU) };
      },
      update(c, world, dt) {
        c.phase += dt * (2 + c.boost * 0.02);
        const p = Math.sin(c.phase + c.pulseAt);
        if (p > 0.2) c.vy -= (28 + c.boost) * p * dt;
        c.vy *= Math.pow(0.55, dt);
        c.vx += rand(-6, 6) * dt;
        c.vx *= Math.pow(0.7, dt);
        c.boost *= Math.pow(0.3, dt);
        c.x += c.vx * dt;
        c.y += (c.vy + 6) * dt;
        if (!c.leaving) {
          const b = world.box;
          if (c.y < b.y0 - c.R * 3) c.y = b.y1 + c.R * 1.5;
          if (c.x < b.x0 + 20) c.vx += 20 * dt;
          if (c.x > b.x1 - 20) c.vx -= 20 * dt;
        } else c.vy -= 20 * dt;
        c.heading = -Math.PI / 2;
      },
      draw(c, world) {
        const R = c.R;
        const p = Math.max(0, Math.sin(c.phase + c.pulseAt));
        const r = R * (1 - 0.13 * p);
        const h = R * 0.85 * (1 + 0.12 * p);
        const bell = col(c.pal.bell);
        const arm = col(c.pal.arm);
        const t = c.phase;
        if (!c.arms) c.arms = Array.from({ length: 7 }, (_, i) => R * (1.6 + 0.5 * Math.sin(c.seed + i)));
        const arms = c.arms;
        // Drawn in screen axes: u = right, v = down (heading 0).
        pen.shape(world.grid, c.x, c.y + R * 0.9, 0, R * 1.15, R * 1.95, 1, (x, y0) => {
          const y = y0 + R * 0.9;
          if (y < 0 && y > -h) {
            const q = (x / r) ** 2 + (y / h) ** 2;
            if (q < 1) {
              pen.c = bell;
              const dots = noise(x * 0.2 + c.seed, y * 0.2, c.seed) > 0.7 ? 0.25 : 0;
              return 0.35 + 0.6 * q * q * q + dots;
            }
            return 0;
          }
          if (y >= 0 && y < 3 && Math.abs(x) < r) {
            pen.c = bell;
            return 0.75;
          }
          if (y < 0) return 0;
          const armLen = R * 1.4;
          if (y < armLen) {
            const cx = 3 * Math.sin(y * 0.15 - t * 2);
            if (Math.abs(x - cx) < R * 0.2 * (1 - y / armLen) + 2) {
              pen.c = arm;
              return 0.55;
            }
          }
          for (let i = 0; i < 7; i++) {
            const len = arms[i];
            if (y > len) continue;
            const xi = r * (-0.85 + 0.283 * i) + 6 * Math.sin(y * 0.09 - t * 2.4 + i) * (y / len);
            if (Math.abs(x - xi) < 1.5) {
              pen.c = bell;
              return 0.25 + 0.4 * (1 - y / len);
            }
          }
          return 0;
        });
      },
    },

    dragonfly: {
      label: 'Dragonflies',
      layer: 3,
      create() {
        const pal = pick([
          { body: '#29d3a0', eye: '#1aa3ff' },
          { body: '#ff5b6e', eye: '#ffb02e' },
          { body: '#4f7dff', eye: '#7fe7ff' },
        ]);
        return { L: rand(74, 96), pal, speed: 0, hover: rand(0.3, 1.5), target: null };
      },
      update(c, world, dt) {
        c.phase += dt * 40;
        if (c.target) {
          steer(c, c.target.x, c.target.y, 9, dt);
          const d = Math.hypot(c.target.x - c.x, c.target.y - c.y);
          c.speed = Math.min(380 + c.boost, d * 4 + 20);
          if (d < 12) {
            c.target = null;
            c.hover = rand(0.5, 2.2);
          }
        } else {
          c.speed *= Math.pow(0.02, dt);
          c.x += rand(-1, 1) * 18 * dt;
          c.y += rand(-1, 1) * 18 * dt;
          c.hover -= dt;
          if (c.hover <= 0 || c.boost > 50) {
            const b = world.box;
            const dist = rand(120, 320);
            const ang = c.boost > 50 ? c.heading : rand(0, TAU);
            c.target = c.leaving
              ? { x: c.x + Math.cos(c.heading) * 2000, y: c.y + Math.sin(c.heading) * 2000 }
              : { x: clamp(c.x + Math.cos(ang) * dist, b.x0 + 40, b.x1 - 40), y: clamp(c.y + Math.sin(ang) * dist, b.y0 + 40, b.y1 - 40) };
          }
        }
        c.boost *= Math.pow(0.2, dt);
      },
      draw(c, world) {
        const L = c.L;
        const body = col(c.pal.body);
        const eye = col(c.pal.eye);
        const wing = col('#cdeeff');
        const j = Math.sin(c.phase) * 0.09;
        const wings = [
          [L * 0.06, Math.PI / 2 - 0.2 + j],
          [-L * 0.01, Math.PI / 2 + 0.28 - j],
        ];
        pen.shape(world.grid, c.x, c.y, c.heading, L * 0.68, L * 0.56, 3, (u, v) => {
          const a = Math.abs(v);
          if (u < -L * 0.02 && u > -L * 0.64) {
            const w = 2.4 * (1 - 0.35 * (-u / L));
            if (a < w) {
              pen.c = body;
              return Math.floor(-u / 5) % 2 ? 0.7 : 1;
            }
          }
          if (ell(u, v, L * 0.04, 0, L * 0.09, 4.5) < 1) {
            pen.c = body;
            return 1;
          }
          if (ell(u, a, L * 0.16, 3.2, 3.4, 3.2) < 1) {
            pen.c = eye;
            pen.ch = ch('O');
            return 1;
          }
          for (const [ru, ang] of wings) {
            const dx = u - ru;
            const dy = a - 3;
            const along = dx * Math.cos(ang) + dy * Math.sin(ang);
            const across = -dx * Math.sin(ang) + dy * Math.cos(ang);
            const len = L * 0.5;
            if (along > 0 && along < len && Math.abs(across) < 4.6 * Math.sqrt(Math.sin((Math.PI * along) / len))) {
              pen.c = wing;
              return 0.3 + 0.25 * hash2(Math.floor(along / 4), Math.floor(c.phase), 7);
            }
          }
          return 0;
        });
      },
    },

    frog: {
      label: 'Frogs',
      layer: 2,
      create() {
        return { L: rand(42, 56), speed: 0, sit: rand(0.5, 3), jump: null, seed: Math.floor(rand(1, 9999)), z: 1 };
      },
      update(c, world, dt) {
        if (c.jump) {
          c.jump.p += dt / c.jump.time;
          const p = Math.min(1, c.jump.p);
          c.x = c.jump.x0 + (c.jump.x1 - c.jump.x0) * p;
          c.y = c.jump.y0 + (c.jump.y1 - c.jump.y0) * p;
          c.z = 1 + 0.38 * Math.sin(Math.PI * p);
          if (p >= 1) {
            c.jump = null;
            c.z = 1;
            c.sit = rand(0.8, 3.5);
            world.ripple(c.x, c.y, 1);
          }
          return;
        }
        c.sit -= dt;
        if (c.sit <= 0 || c.boost > 40) {
          const b = world.box;
          const dist = rand(80, 170) + c.boost;
          let ang = c.boost > 40 ? c.heading : c.heading + rand(-1.2, 1.2);
          if (c.leaving) ang = c.heading;
          let x1 = c.x + Math.cos(ang) * dist;
          let y1 = c.y + Math.sin(ang) * dist;
          if (!c.leaving && (x1 < b.x0 + 30 || x1 > b.x1 - 30 || y1 < b.y0 + 30 || y1 > b.y1 - 30)) {
            ang = Math.atan2((b.y0 + b.y1) / 2 - c.y, (b.x0 + b.x1) / 2 - c.x) + rand(-0.5, 0.5);
            x1 = c.x + Math.cos(ang) * dist;
            y1 = c.y + Math.sin(ang) * dist;
          }
          c.heading = ang;
          c.jump = { x0: c.x, y0: c.y, x1, y1, p: 0, time: 0.5 + dist / 900 };
          c.boost = 0;
        }
      },
      draw(c, world) {
        const L = c.L * c.z;
        const green = col('#5fd35a');
        const dark = col('#2f8f3f');
        const gold = col('#ffcf3d');
        const pupil = col('#1c1d24');
        const leap = !!c.jump;
        pen.shape(world.grid, c.x, c.y, c.heading, L * (leap ? 1.05 : 0.72), L * 0.56, 2, (u, v) => {
          const a = Math.abs(v);
          if (ell(u, a, L * 0.33, L * 0.24, L * 0.1, L * 0.1) < 1) {
            if (ell(u, a, L * 0.34, L * 0.24, L * 0.045, L * 0.045) < 1) {
              pen.c = pupil;
              pen.ch = ch('o');
              return 1;
            }
            pen.c = gold;
            return 1;
          }
          if (ell(u, v, -L * 0.05, 0, L * 0.42, L * 0.33) < 1 || ell(u, v, L * 0.28, 0, L * 0.22, L * 0.28) < 1) {
            pen.c = noise(u * 0.18 + c.seed, v * 0.18, c.seed) > 0.68 ? dark : green;
            return 0.85 + 0.15 * (1 - a / (L * 0.33));
          }
          // Front legs
          if (seg(u, a, L * 0.1, L * 0.28, L * 0.3, L * 0.44) < L * 0.05) {
            pen.c = green;
            return 0.75;
          }
          if (leap) {
            if (seg(u, a, -L * 0.35, L * 0.2, -L * 0.98, L * 0.28) < L * 0.065) {
              pen.c = green;
              return 0.75;
            }
          } else if (ell(u, a, -L * 0.25, L * 0.36, L * 0.24, L * 0.1) < 1) {
            pen.c = dark;
            return 0.8;
          }
          return 0;
        });
      },
    },

    crane: {
      label: 'Cranes',
      layer: 4,
      create() {
        return { S: rand(190, 250), speed: rand(42, 58) };
      },
      update(c, world, dt) {
        c.phase += dt * 1.7;
        wander(c, 0.35, dt);
        c.speed += (c.cruise + c.boost - c.speed) * Math.min(1, dt);
        c.boost *= Math.pow(0.3, dt);
        if (!c.leaving) {
          const b = world.box;
          const m = c.S * 0.7;
          if (c.x < b.x0 - m) c.x = b.x1 + m * 0.9;
          if (c.x > b.x1 + m) c.x = b.x0 - m * 0.9;
          if (c.y < b.y0 - m) c.y = b.y1 + m * 0.9;
          if (c.y > b.y1 + m) c.y = b.y0 - m * 0.9;
        }
      },
      draw(c, world) {
        const S = c.S;
        const B = S * 0.55;
        const f = 0.55 + 0.45 * (0.5 + 0.5 * Math.cos(c.phase));
        const white = col('#f2f4f7');
        const black = col('#6b7080');
        const red = col('#ff3b3b');
        const leg = col('#8a8f99');
        const span = (S / 2) * f;
        pen.shape(world.grid, c.x, c.y, c.heading, B * 0.72, span + 4, 4, (u, v) => {
          const a = Math.abs(v);
          if (ell(u, a, B * 0.54, 0, B * 0.025, B * 0.022) < 1) {
            pen.c = red;
            return 1;
          }
          if (ell(u, v, B * 0.53, 0, B * 0.045, B * 0.04) < 1) {
            pen.c = white;
            return 1;
          }
          if (u > B * 0.56 && u < B * 0.68 && a < 1.6) {
            pen.c = leg;
            return 0.8;
          }
          if (u > B * 0.18 && u < B * 0.5 && a < B * 0.024) {
            pen.c = black;
            return 0.95;
          }
          if (ell(u, v, 0, 0, B * 0.22, B * 0.07) < 1 || ell(u, v, -B * 0.25, 0, B * 0.09, B * 0.065) < 1) {
            pen.c = white;
            return 1;
          }
          if (u < -B * 0.2 && u > -B * 0.62 && Math.abs(a - B * 0.025) < 1.3) {
            pen.c = leg;
            return 0.7;
          }
          if (a > B * 0.05 && a < span) {
            const w = a / span;
            const cu = -B * 0.01 - w * B * 0.06;
            const half = B * 0.21 * (1 - 0.6 * w * w);
            if (Math.abs(u - cu) < half) {
              const trailing = u < cu - half * 0.2 && w > 0.22 && w < 0.82;
              pen.c = trailing ? black : white;
              return trailing ? 0.95 : 0.8 + 0.2 * (1 - w);
            }
          }
          return 0;
        });
      },
    },

    crab: {
      label: 'Crabs',
      layer: 2,
      upright: true,
      create() {
        return { W: rand(44, 60), pace: rand(45, 75), speed: 0, vx: 0, dir: Math.random() < 0.5 ? -1 : 1, pause: rand(0.2, 1.5), run: 0, seed: Math.floor(rand(1, 9999)) };
      },
      update(c, world, dt) {
        const b = world.box;
        if (c.run > 0) {
          c.run -= dt;
          c.phase += dt * 16;
          const sp = (c.boost > 60 ? 240 : c.pace) * c.dir;
          c.vx += (sp - c.vx) * Math.min(1, dt * 8);
          if (c.run <= 0) c.pause = rand(0.3, 1.8);
        } else {
          c.vx *= Math.pow(0.002, dt);
          c.pause -= dt;
          if (c.pause <= 0) {
            c.run = rand(0.5, 1.8);
            if (!c.leaving && ((c.x < b.x0 + 80 && c.dir < 0) || (c.x > b.x1 - 80 && c.dir > 0) || Math.random() < 0.3)) c.dir *= -1;
          }
        }
        if (c.boost > 60 && c.run <= 0) c.run = 0.8;
        c.boost *= Math.pow(0.25, dt);
        c.x += c.vx * dt;
        c.y += Math.sin(c.phase * 0.3) * 4 * dt;
        c.heading = -Math.PI / 2;
      },
      draw(c, world) {
        const W = c.W;
        const shell = col('#ff5a3c');
        const shade = col('#c23a22');
        const eye = col('#1c1d24');
        const step = Math.sin(c.phase);
        pen.shape(world.grid, c.x, c.y, 0, W * 0.95, W * 0.8, 2, (x, y) => {
          const a = Math.abs(x);
          const side = x < 0 ? -1 : 1;
          if (ell(a, y, W * 0.14, -W * 0.38, W * 0.06, W * 0.06) < 1) {
            pen.c = eye;
            pen.ch = ch('o');
            return 1;
          }
          if (ell(x, y, 0, 0, W * 0.5, W * 0.33) < 1) {
            pen.c = noise(x * 0.2 + c.seed, y * 0.2, c.seed) > 0.66 ? shade : shell;
            return 0.85 + 0.15 * (1 - Math.abs(y) / (W * 0.33));
          }
          if (ell(a, y, W * 0.58, -W * 0.62, W * 0.15, W * 0.12) < 1 && !(y < -W * 0.64 && Math.abs(a - W * 0.58) < W * 0.035)) {
            pen.c = shell;
            return 0.95;
          }
          if (seg(a, y, W * 0.36, -W * 0.2, W * 0.55, -W * 0.5) < W * 0.07) {
            pen.c = shade;
            return 0.85;
          }
          for (let i = 0; i < 4; i++) {
            const y0 = -W * 0.05 + i * W * 0.1;
            const lift = (i % 2 ? 1 : -1) * side * step * W * 0.06;
            const kx = W * 0.64;
            const ky = y0 - W * 0.08 + lift;
            const tx = W * 0.8;
            const ty = y0 + W * 0.2 + lift;
            if (seg(a, y, W * 0.4, y0, kx, ky) < 1.6 || seg(a, y, kx, ky, tx, ty) < 1.4) {
              pen.c = shade;
              return 0.8;
            }
          }
          return 0;
        });
      },
    },
  };
  const ORDER = ['koi', 'butterfly', 'jellyfish', 'dragonfly', 'frog', 'crane', 'crab'];
  const PER_SCREEN = { koi: 9, butterfly: 10, jellyfish: 8, dragonfly: 8, frog: 7, crane: 4, crab: 10 };
  const MIXED = { koi: 3, butterfly: 3, jellyfish: 2, dragonfly: 2, frog: 2, crane: 1, crab: 2 };

  // ---------- The world ----------
  class World {
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.grid = new Grid();
      this.list = [];
      this.schools = [];
      this.food = [];
      this.rings = [];
      this.opts = opts;
      this.theme = opts.theme || 'dark';
      this.box = { x0: 0, y0: 0, x1: 100, y1: 100 };
      this.frames = 0;
      this.last = 0;
      this.acc = 0;
      this.running = false;
      this.resize();
      addEventListener('resize', () => this.resize());
    }
    resize() {
      this.dpr = Math.min(2, devicePixelRatio || 1);
      // zoom draws everything bigger: the pond is laid out on a smaller grid and scaled up.
      this.zoom = this.opts.zoom || 1;
      this.w = innerWidth / this.zoom;
      this.h = innerHeight / this.zoom;
      this.canvas.width = Math.round(innerWidth * this.dpr);
      this.canvas.height = Math.round(innerHeight * this.dpr);
      this.grid.resize(this.w, this.h, CW * this.cellNow(), CH * this.cellNow());
      this.setBox();
    }
    /** The character size in use: opts.cell (1 is the usual; 0.33 is about ten times as many, finer characters),
     * or a little coarser if this device cannot keep up with it. */
    cellNow() {
      const want = this.opts.cell || 1;
      if (!this.cellUsed || this.cellWanted !== want) {
        this.cellUsed = want;
        this.cellWanted = want;
      }
      return this.cellUsed;
    }
    /** Changes the character size (see cellNow). */
    setCell(cell) {
      this.opts.cell = cell;
      this.cellWanted = 0;
      this.cost = 0;
      this.grid.resize(this.w, this.h, CW * this.cellNow(), CH * this.cellNow());
    }
    setBox() {
      const b = this.opts.region;
      this.box = b ? { x0: b[0] * this.w, y0: b[1] * this.h, x1: b[2] * this.w, y1: b[3] * this.h } : { x0: 0, y0: 0, x1: this.w, y1: this.h };
    }
    spawn(kind, n, from) {
      const def = CREATURES[kind];
      for (let i = 0; i < n; i++) {
        const c = Object.assign({ kind, x: 0, y: 0, heading: rand(0, TAU), turn: 0, phase: rand(0, TAU), boost: 0, bob: rand(0, TAU), leaving: false }, def.create(this.box));
        c.cruise = c.speed || 0;
        // Its own colour, for opts.tints: next in turn, so neighbours differ.
        c.tint = TINTS[(this.tintNext = (this.tintNext || 0) + 1) % TINTS.length];
        const b = this.box;
        if (from === 'edge') {
          // Come in from the right-hand edge of the area, a little apart.
          c.x = b.x1 + 60 + i * rand(30, 70);
          c.y = rand(b.y0 + 40, b.y1 - 40);
          c.heading = Math.PI + rand(-0.35, 0.35);
          if (def.upright) c.y = kind === 'crab' ? rand((b.y0 + b.y1) / 2, b.y1 - 30) : rand((b.y0 + b.y1) / 2, b.y1);
          if (kind === 'crab') c.dir = -1;
          if (kind === 'crab') {
            c.run = rand(3, 5);
            c.pace = rand(120, 160);
          }
          if (kind === 'frog') c.sit = rand(0.05, 0.4) + i * 0.15;
          if (kind === 'dragonfly') c.hover = 0;
          if (kind === 'jellyfish') c.x = rand(b.x0 + (b.x1 - b.x0) * 0.4, b.x1 - 40);
          if (kind === 'jellyfish') c.y = b.y1 + 40 + i * 30;
        } else {
          c.x = rand(b.x0 + 40, b.x1 - 40);
          c.y = rand(b.y0 + 40, b.y1 - 40);
          if (kind === 'crab') c.y = rand(b.y0 + (b.y1 - b.y0) * 0.55, b.y1 - 40);
        }
        this.list.push(c);
      }
    }
    populate(choice, countOverride) {
      this.list = [];
      this.schools = [];
      const scale = clamp((this.w * this.h) / (1440 * 900), 0.35, 1.6);
      if (choice === 'mixed') for (const k of ORDER) this.spawn(k, Math.max(1, Math.round(MIXED[k] * scale)));
      else this.spawn(choice, countOverride || Math.max(2, Math.round(PER_SCREEN[choice] * scale)));
    }
    nearestFood(x, y, r) {
      let best = null;
      let bd = r;
      for (const f of this.food) {
        const d = Math.hypot(f.x - x, f.y - y);
        if (d < bd) {
          bd = d;
          best = f;
        }
      }
      return best;
    }
    eat(f, x, y) {
      const i = this.food.indexOf(f);
      if (i >= 0) this.food.splice(i, 1);
      this.eaten = (this.eaten || 0) + 1;
      this.ripple(x, y, 0.6);
    }
    ripple(x, y, size) {
      this.rings.push({ x, y, r: 4, max: 60 * size + 20, life: 1 });
    }
    /** A click: everything nearby scatters; koi get food where you clicked; jellyfish pulse. */
    poke(x, y) {
      x /= this.zoom;
      y /= this.zoom;
      let fed = false;
      for (const c of this.list) {
        if (c.kind === 'koi') {
          if (!fed) {
            for (let i = 0; i < 4; i++) this.food.push({ x: x + rand(-14, 14), y: y + rand(-10, 10), life: 14 });
            fed = true;
          }
          flee(c, x, y, 90, 60);
        } else if (c.kind === 'jellyfish') {
          if (Math.hypot(c.x - x, c.y - y) < 260) c.boost = 70;
        } else if (c.kind === 'crab') {
          if (Math.hypot(c.x - x, c.y - y) < 260) {
            c.dir = c.x < x ? -1 : 1;
            c.boost = 120;
            c.run = 0.9;
          }
        } else flee(c, x, y, 280, c.kind === 'dragonfly' ? 120 : c.kind === 'frog' ? 90 : 140);
      }
      this.ripple(x, y, 0.8);
      this.pokes = (this.pokes || 0) + 1;
    }
    /** Food that follows the pointer: whatever is near swims or flies towards it (for a few seconds after it last
     * moved). Nothing is eaten and nothing is clicked: the page under them works as usual. */
    lure(x, y) {
      this.lureAt = { x: x / this.zoom, y: y / this.zoom, t: performance.now() };
    }
    /**
     * Sends a school of n small koi across the screen on a diagonal, from a bottom corner to the opposite top
     * corner (fromRight picks the corner). They keep together, scatter from a poke or the pointer, and regroup.
     */
    school(n, fromRight) {
      const w = this.w;
      const h = this.h;
      const pad = 90;
      const x = fromRight ? w + pad : -pad;
      const y = h + pad;
      const tx = fromRight ? -pad : w + pad;
      const ty = -pad;
      const s = { x, y, h: Math.atan2(ty - y, tx - x), h0: Math.atan2(ty - y, tx - x), speed: rand(70, 84), t: rand(0, 9), fish: n };
      const radius = 34 + Math.sqrt(n) * 20;
      for (let i = 0; i < n; i++) {
        this.spawn('koi', 1);
        const c = this.list[this.list.length - 1];
        c.L = rand(38, 58);
        // A rounded school, longer than it is wide, with the bigger fish nearer the front.
        const a = Math.sqrt((i + 0.5) / n) * radius;
        const ang = i * 2.39996;
        c.slotX = Math.cos(ang) * a * 1.25;
        c.slotY = Math.sin(ang) * a * 0.8;
        c.school = s;
        c.leaving = true;
        c.x = x + c.slotX * Math.cos(s.h) - c.slotY * Math.sin(s.h);
        c.y = y + c.slotX * Math.sin(s.h) + c.slotY * Math.cos(s.h);
        c.heading = s.h + rand(-0.15, 0.15);
        c.speed = s.speed;
        c.cruise = s.speed;
      }
      this.schools.push(s);
      return s;
    }
    /** Draws a creature towards the pointer's food (see lure). */
    follow(c, dt) {
      const l = this.lureAt;
      if (!l || performance.now() - l.t > 6000) return;
      const d = Math.hypot(l.x - c.x, l.y - c.y);
      if (d > 420) return;
      if (c.kind === 'crab') {
        c.dir = l.x > c.x ? 1 : -1;
        return;
      }
      if (c.kind === 'jellyfish' || c.kind === 'frog') return;
      steer(c, l.x, l.y, 4, dt);
      if (d < 30 && Math.random() < dt * 6) pen.wake(this.grid, l.x, l.y, 0.4);
    }
    step(dt) {
      if (this.opts.frozen) {
        // Showcase: creatures hold still and only animate (wings, fins, legs).
        for (const c of this.list) c.phase += dt * (c.kind === 'dragonfly' ? 40 : c.kind === 'butterfly' ? 6 : 2.5);
        return;
      }
      for (const s of this.schools) {
        // The school's path bends gently either way as it goes.
        s.t += dt;
        s.h = s.h0 + 0.22 * Math.sin(s.t * 0.45) + 0.08 * Math.sin(s.t * 1.3);
        s.x += Math.cos(s.h) * s.speed * dt;
        s.y += Math.sin(s.h) * s.speed * dt;
      }
      for (const c of this.list) {
        const def = CREATURES[c.kind];
        def.update(c, this, dt);
        this.follow(c, dt);
        // Jellyfish, crabs and frogs move themselves; the rest swim or fly along their heading.
        if (c.kind === 'jellyfish' || c.kind === 'crab' || c.kind === 'frog') continue;
        if (c.kind !== 'dragonfly') keepIn(c, this.box, c.kind === 'crane' ? -200 : 50, dt);
        moveForward(c, dt);
      }
      // Separation among the same kind so they do not stack.
      for (let i = 0; i < this.list.length; i++) {
        const a = this.list[i];
        for (let j = i + 1; j < this.list.length; j++) {
          const b = this.list[j];
          if (a.kind !== b.kind) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          const min = (a.L || a.R * 2 || a.S * 0.5 || a.W || 40) * 0.8;
          if (d > 0 && d < min) {
            const push = ((min - d) / min) * 30 * dt;
            a.x -= (dx / d) * push;
            a.y -= (dy / d) * push;
            b.x += (dx / d) * push;
            b.y += (dy / d) * push;
          }
        }
      }
      // Leaving: drop creatures once they are well off screen.
      // A big school starts further out, so its fish get more room before they count as gone.
      this.list = this.list.filter((c) => {
        const m = c.school ? 560 : 300;
        return !c.leaving || (c.x > -m && c.x < this.w + m && c.y > -m && c.y < this.h + m);
      });
      if (this.schools.length) {
        const live = new Set(this.list.map((c) => c.school).filter(Boolean));
        this.schools = this.schools.filter((s) => live.has(s));
      }
      for (const f of this.food) {
        f.life -= dt;
        f.y += 3 * dt;
      }
      this.food = this.food.filter((f) => f.life > 0);
      for (const r of this.rings) {
        r.r += 70 * dt;
        r.life = 1 - r.r / r.max;
        const n = Math.ceil((r.r * TAU) / 10);
        for (let k = 0; k < n; k++) {
          const a = (k / n) * TAU;
          pen.wake(this.grid, r.x + Math.cos(a) * r.r, r.y + Math.sin(a) * r.r * 0.7, 0.5 * r.life);
        }
      }
      this.rings = this.rings.filter((r) => r.life > 0);
      // The disturbance field fades and spreads a little.
      const g = this.grid;
      const e = g.energy;
      const fade = Math.pow(0.18, dt);
      for (let i = 0; i < e.length; i++) e[i] *= fade;
    }
    render() {
      const ctx = this.ctx;
      const g = this.grid;
      const th = THEMES[this.theme];
      const k = this.dpr * this.zoom;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      if (this.opts.transparent) ctx.clearRect(0, 0, this.w, this.h);
      else {
        ctx.fillStyle = th.bg;
        ctx.fillRect(0, 0, this.w, this.h);
      }
      g.clear();
      const order = this.list.slice().sort((a, b) => CREATURES[a.kind].layer - CREATURES[b.kind].layer);
      for (const c of order) {
        pen.tint = this.opts.tints && c.tint ? col(c.tint) : -1;
        CREATURES[c.kind].draw(c, this);
      }
      pen.tint = -1;
      if (g.fine) return this.renderFine(th);
      const CW = g.cellW;
      const CH = g.cellH;
      ctx.font = g.cellH === 10 ? FONT : FONT.replace('10px', g.cellH.toFixed(2) + 'px');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const ox = CW / 2;
      const oy = CH / 2;
      // Disturbance in the water: dim dots and waves where nothing else is drawn.
      ctx.fillStyle = th.dim;
      for (let i = 0; i < g.energy.length; i++) {
        const en = g.energy[i];
        if (en < 0.08 || g.cov[i] > 0.05) continue;
        ctx.globalAlpha = Math.min(1, en * 1.6);
        ctx.fillText(en > 0.35 ? '~' : '.', (i % g.cols) * CW + ox, ((i / g.cols) | 0) * CH + oy);
      }
      // Food
      ctx.globalAlpha = 1;
      ctx.fillStyle = themed('#ffe7b0', this.theme);
      for (const f of this.food) ctx.fillText('o', f.x, f.y);
      // Creatures, grouped by colour so the colour is set once per group.
      if (this.colorsFor !== this.theme || this.colorCount !== COLORS.length) {
        this.colors = COLORS.map((h) => themed(h, this.theme));
        this.colorsFor = this.theme;
        this.colorCount = COLORS.length;
        this.buckets = COLORS.map(() => []);
      }
      const buckets = this.buckets;
      for (const bk of buckets) bk.length = 0;
      for (let i = 0; i < g.cov.length; i++) if (g.cov[i] >= 0.07) buckets[g.col[i]].push(i);
      let drawn = 0;
      for (let b = 0; b < buckets.length; b++) {
        const bk = buckets[b];
        if (!bk.length) continue;
        // One colour for every creature when asked (opts.mono), else each its own.
        ctx.fillStyle = this.opts.mono || this.colors[b];
        for (let n = 0; n < bk.length; n++) {
          const i = bk[n];
          const cov = g.cov[i];
          const c = i % g.cols;
          const r = (i / g.cols) | 0;
          const glyph = g.ch[i] ? String.fromCharCode(g.ch[i]) : RAMP[Math.min(RAMP.length - 1, Math.floor(cov * (RAMP.length - 0.01) * (0.85 + 0.3 * hash2(c, r, 3))))];
          ctx.globalAlpha = 0.35 + 0.65 * Math.min(1, cov * 1.5);
          ctx.fillText(glyph, c * CW + ox, r * CH + oy);
        }
        drawn += bk.length;
      }
      ctx.globalAlpha = 1;
      this.drawn = drawn;
    }
    /**
     * Fine characters (a few pixels each) are too many to draw as text every frame, so each character is drawn once
     * into a small alpha mask and frames are built by writing the masks straight into one image. Only the area that
     * had or has something in it is cleared and sent to the screen.
     */
    renderFine(th) {
      const g = this.grid;
      const ctx = this.ctx;
      const W = this.canvas.width;
      const H = this.canvas.height;
      const dev = this.dpr * this.zoom;
      const cw = g.cellW * dev;
      const chh = g.cellH * dev;
      const clear = !!this.opts.transparent;
      if (!this.img || this.img.width !== W || this.img.height !== H || this.imgClear !== clear) {
        this.img = ctx.createImageData(W, H);
        this.px32 = new Uint32Array(this.img.data.buffer);
        this.imgClear = clear;
        this.dirty = [0, 0, W, H];
      }
      if (this.maskFor !== chh) {
        this.masks = new Map();
        this.maskFor = chh;
      }
      const px = this.px32;
      const bgRgb = rgbOf(th.bg);
      const bg32 = clear ? 0 : (255 << 24) | (bgRgb[2] << 16) | (bgRgb[1] << 8) | bgRgb[0];
      // Wipe what was drawn last frame.
      const [dx0, dy0, dx1, dy1] = this.dirty || [0, 0, W, H];
      for (let y = dy0; y < dy1; y++) px.fill(bg32, y * W + dx0, y * W + dx1);
      let bx0 = W;
      let by0 = H;
      let bx1 = 0;
      let by1 = 0;
      const mask = (code) => {
        let m = this.masks.get(code);
        if (m) return m;
        const mw = Math.ceil(cw) + 2;
        const mh = Math.ceil(chh) + 2;
        const cv = document.createElement('canvas');
        cv.width = mw;
        cv.height = mh;
        const x = cv.getContext('2d', { willReadFrequently: true });
        x.font = FONT.replace('10px', (chh * 1.05).toFixed(2) + 'px');
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillStyle = '#fff';
        x.fillText(String.fromCharCode(code), mw / 2, mh / 2);
        const d = x.getImageData(0, 0, mw, mh).data;
        // Only the lit pixels, as [offset, alpha] pairs, so drawing skips the empty ones.
        const pts = [];
        for (let yy = 0; yy < mh; yy++) for (let xx = 0; xx < mw; xx++) {
          const v = d[(yy * mw + xx) * 4 + 3];
          if (v > 8) pts.push(xx, yy, v);
        }
        m = { w: mw, h: mh, pts: Int16Array.from(pts) };
        this.masks.set(code, m);
        return m;
      };
      const put = (code, col, row, rgb, alpha) => {
        const m = mask(code);
        const x0 = Math.round(col * cw + cw / 2 - m.w / 2);
        const y0 = Math.round(row * chh + chh / 2 - m.h / 2);
        if (x0 < 0 || y0 < 0 || x0 + m.w > W || y0 + m.h > H) return;
        if (x0 < bx0) bx0 = x0;
        if (y0 < by0) by0 = y0;
        if (x0 + m.w > bx1) bx1 = x0 + m.w;
        if (y0 + m.h > by1) by1 = y0 + m.h;
        const p = m.pts;
        const r = rgb[0];
        const gg = rgb[1];
        const b = rgb[2];
        for (let k = 0; k < p.length; k += 3) {
          const o = (y0 + p[k + 1]) * W + x0 + p[k];
          const a = (p[k + 2] * alpha) | 0;
          if (clear) {
            if (a > px[o] >>> 24) px[o] = (a << 24) | (b << 16) | (gg << 8) | r;
          } else {
            const q = px[o];
            const f = a / 255;
            const pr = q & 255;
            const pg = (q >> 8) & 255;
            const pb = (q >> 16) & 255;
            px[o] = (255 << 24) | ((pb + (b - pb) * f) << 16) | ((pg + (gg - pg) * f) << 8) | (pr + (r - pr) * f);
          }
        }
      };
      // Disturbance in the water.
      const dim = rgbOf(th.dim);
      const dimA = dim[3] ?? 0.25;
      for (let i = 0; i < g.energy.length; i++) {
        const en = g.energy[i];
        if (en < 0.08 || g.cov[i] > 0.05) continue;
        put(en > 0.35 ? 126 : 46, i % g.cols, (i / g.cols) | 0, dim, Math.min(1, en * 1.6) * dimA);
      }
      // Creatures.
      if (this.colorsFor !== this.theme || this.colorCount !== COLORS.length || !this.rgbs) {
        this.colors = COLORS.map((h) => themed(h, this.theme));
        this.rgbs = this.colors.map(rgbOf);
        this.colorsFor = this.theme;
        this.colorCount = COLORS.length;
        this.buckets = COLORS.map(() => []);
      }
      const mono = this.opts.mono ? rgbOf(this.opts.mono) : null;
      let drawn = 0;
      for (let i = 0; i < g.cov.length; i++) {
        const cov = g.cov[i];
        if (cov < 0.07) continue;
        const c = i % g.cols;
        const r = (i / g.cols) | 0;
        const code = g.ch[i] || RAMP.charCodeAt(Math.min(RAMP.length - 1, Math.floor(cov * (RAMP.length - 0.01) * (0.85 + 0.3 * hash2(c, r, 3)))));
        put(code, c, r, mono || this.rgbs[g.col[i]], 0.35 + 0.65 * Math.min(1, cov * 1.5));
        drawn++;
      }
      // Send the changed area (last frame's and this frame's) to the screen.
      const ux0 = Math.min(dx0, bx0);
      const uy0 = Math.min(dy0, by0);
      const ux1 = Math.max(dx1, bx1);
      const uy1 = Math.max(dy1, by1);
      if (ux1 > ux0 && uy1 > uy0) ctx.putImageData(this.img, 0, 0, ux0, uy0, ux1 - ux0, uy1 - uy0);
      this.dirty = bx1 > bx0 ? [bx0, by0, bx1, by1] : [0, 0, 0, 0];
      // Food, on top, as ordinary text (it is wiped with the rest next frame).
      if (this.food.length) {
        const k = this.dpr * this.zoom;
        ctx.setTransform(k, 0, 0, k, 0, 0);
        ctx.font = FONT.replace('10px', Math.max(4, g.cellH * 1.6).toFixed(2) + 'px');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.globalAlpha = 1;
        ctx.fillStyle = this.opts.mono || themed('#ffe7b0', this.theme);
        for (const f of this.food) ctx.fillText('o', f.x, f.y);
        this.dirty = [0, 0, W, H];
      }
      this.drawn = drawn;
    }
    start() {
      if (this.running) return;
      this.running = true;
      this.last = performance.now();
      const loop = (now) => {
        if (!this.running) return;
        // Fixed 60 steps a second, so speed does not depend on the screen's refresh rate.
        this.acc += Math.min(0.25, (now - this.last) / 1000);
        this.last = now;
        let steps = 0;
        while (this.acc >= 1 / 60 && steps < 6) {
          this.step(1 / 60);
          this.acc -= 1 / 60;
          steps++;
        }
        this.render();
        this.frames++;
        // Fine characters cost more: when a frame takes too long, draw slightly bigger ones until it keeps up, and go
        // back to the finer size when there is room again.
        const spent = performance.now() - now;
        this.cost = this.cost ? this.cost * 0.9 + spent * 0.1 : spent;
        if (this.frames % 30 === 0 && (this.opts.cell || 1) < 1) {
          const used = this.cellNow();
          const next = this.cost > 18 && used < 0.7 ? used * 1.15 : this.cost < 7 && used > this.opts.cell ? Math.max(this.opts.cell, used / 1.15) : used;
          if (next !== used) {
            this.cellUsed = next;
            this.grid.resize(this.w, this.h, CW * next, CH * next);
          }
        }
        if (this.onFrame) this.onFrame();
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }
    stop() {
      this.running = false;
    }
  }

  window.AsciiPond = { World, CREATURES, ORDER, THEMES };
})();
