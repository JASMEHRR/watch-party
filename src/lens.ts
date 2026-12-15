/**
 * Real refraction on the glass, ported from JasMehr's portfolio (src/glass/liquidLens.ts there).
 *
 * Frosted glass only blurs what is behind it. Liquid glass bends it: near the rim the backdrop is
 * pulled inward, like light through the curved edge of a lens. That is an SVG displacement filter,
 * fed a map computed for each element's size and corner radius, used as its backdrop-filter.
 *
 * Chromium only (the one engine that runs SVG filters inside backdrop-filter); other browsers keep
 * the frosted blur from styles.css. In a room it is limited to the top bar and the call bar, and only
 * on computers with a mouse and more than four cores, because a displacement filter over a moving
 * movie costs far more than a blur and the calls need that time.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const CHROMIUM = /\b(Chrome|Chromium)\//.test(navigator.userAgent);

/** Where the lens goes: the start page's card and theme buttons, and the room's two bars. */
// Only on things that sit still: on the bars over a playing movie it redraws every frame and stutters.
const LENS_SELECTOR = '.lobby-card, .theme-pick button';

function strongDevice(): boolean {
  const cores = navigator.hardwareConcurrency || 4;
  return cores > 4 && window.matchMedia('(pointer: fine) and (hover: hover)').matches;
}

/**
 * A displacement map for a w x h rounded rectangle, as a PNG data URL. Red and green carry the x and
 * y pull (128 is none). Inside a band along the rim, pixels pull toward the centre, hardest at the
 * edge and falling off with the square of the distance; the middle stays clear.
 */
function lensMap(w: number, h: number, radius: number, bezel: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(w, h);
  const data = img.data;
  new Uint32Array(data.buffer).fill(0xff808080);

  const hx = w / 2;
  const hy = h / 2;
  const r = Math.min(radius, hx, hy);
  const sd = (x: number, y: number): number => {
    const qx = Math.abs(x - hx) - (hx - r);
    const qy = Math.abs(y - hy) - (hy - r);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  };
  const put = (x: number, y: number, vx: number, vy: number): void => {
    const i = (y * w + x) * 4;
    data[i] = Math.round(128 + vx * 127);
    data[i + 1] = Math.round(128 + vy * 127);
  };

  // Only the four corners need the distance field; along the straight edges the pull is straight in.
  const band = Math.ceil(bezel + r);
  const bx = Math.min(band, Math.ceil(hx));
  const by = Math.min(band, Math.ceil(hy));
  for (const [y0, y1] of [
    [0, by],
    [h - by, h],
  ]) {
    for (const [x0, x1] of [
      [0, bx],
      [w - bx, w],
    ]) {
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const px = x + 0.5;
          const py = y + 0.5;
          const d = -sd(px, py);
          if (d <= 0 || d >= bezel) continue;
          const gx = sd(px + 1, py) - sd(px - 1, py);
          const gy = sd(px, py + 1) - sd(px, py - 1);
          const len = Math.hypot(gx, gy) || 1;
          const t = 1 - d / bezel;
          put(x, y, (-gx / len) * t * t, (-gy / len) * t * t);
        }
      }
    }
  }
  const edge = Math.ceil(bezel);
  for (let y = 0; y < Math.min(edge, by); y++) {
    for (const row of y === h - 1 - y ? [y] : [y, h - 1 - y]) {
      const d = Math.min(row + 0.5, h - row - 0.5);
      if (d >= bezel) continue;
      const t = 1 - d / bezel;
      for (let x = bx; x < w - bx; x++) put(x, row, 0, (row < hy ? 1 : -1) * t * t);
    }
  }
  for (let x = 0; x < Math.min(edge, bx); x++) {
    for (const col of x === w - 1 - x ? [x] : [x, w - 1 - x]) {
      const d = Math.min(col + 0.5, w - col - 0.5);
      if (d >= bezel) continue;
      const t = 1 - d / bezel;
      for (let y = by; y < h - by; y++) put(col, y, (col < hx ? 1 : -1) * t * t, 0);
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

interface Lens {
  image: SVGFEImageElement;
  key: string;
}

/** Turns the lens on for the glass that should have it. Safe to call once at start-up. */
export function startLens(): void {
  if (!CHROMIUM || !('ResizeObserver' in window) || !('requestIdleCallback' in window)) return;
  if (!strongDevice()) return;

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  document.body.appendChild(svg);

  const lenses = new Map<HTMLElement, Lens>();
  let seq = 0;

  const build = (el: HTMLElement): void => {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (w < 40 || h < 30) return; // hidden, or too small for a bend to read
    const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
    const key = `${w}x${h}x${radius}`;
    let lens = lenses.get(el);
    if (lens?.key === key) return;

    const small = h < 60;
    const bezel = Math.max(6, Math.min(small ? 18 : 26, h * 0.42, w * 0.2));
    const shift = small ? 16 : 14;

    if (!lens) {
      const id = `opi-lens-${seq++}`;
      const filter = document.createElementNS(SVG_NS, 'filter');
      filter.setAttribute('id', id);
      filter.setAttribute('x', '0');
      filter.setAttribute('y', '0');
      filter.setAttribute('width', '100%');
      filter.setAttribute('height', '100%');
      filter.setAttribute('color-interpolation-filters', 'sRGB');
      const image = document.createElementNS(SVG_NS, 'feImage');
      image.setAttribute('x', '0');
      image.setAttribute('y', '0');
      image.setAttribute('preserveAspectRatio', 'none');
      image.setAttribute('result', 'map');
      const displace = document.createElementNS(SVG_NS, 'feDisplacementMap');
      displace.setAttribute('in', 'SourceGraphic');
      displace.setAttribute('in2', 'map');
      displace.setAttribute('scale', String(shift * 2));
      displace.setAttribute('xChannelSelector', 'R');
      displace.setAttribute('yChannelSelector', 'G');
      filter.append(image, displace);
      svg.appendChild(filter);
      // The bend first, then the same frosting and colour lift as the rest of the glass.
      el.style.setProperty('backdrop-filter', `url(#${id}) blur(${small ? 3 : 6}px) saturate(1.8) brightness(1.06)`);
      lens = { image, key: '' };
      lenses.set(el, lens);
    }
    lens.image.setAttribute('width', String(w));
    lens.image.setAttribute('height', String(h));
    lens.image.setAttribute('href', lensMap(w, h, radius, bezel));
    lens.key = key;
  };

  // Maps are built in idle time, a few at a time, so opening a room never stalls on them.
  const queue = new Set<HTMLElement>();
  let idle = 0;
  const pump = (deadline: IdleDeadline): void => {
    idle = 0;
    for (const el of queue) {
      queue.delete(el);
      build(el);
      if (deadline.timeRemaining() < 4) break;
    }
    if (queue.size > 0) idle = requestIdleCallback(pump, { timeout: 300 });
  };
  const enqueue = (el: HTMLElement): void => {
    queue.add(el);
    if (!idle) idle = requestIdleCallback(pump, { timeout: 300 });
  };
  const resize = new ResizeObserver((entries) => {
    for (const e of entries) enqueue(e.target as HTMLElement);
  });
  for (const el of document.querySelectorAll<HTMLElement>(LENS_SELECTOR)) {
    resize.observe(el);
    enqueue(el);
  }
}
