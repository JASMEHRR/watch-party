// A slowly turning sphere of linked points behind the lobby: many pieces making one whole.
// Same family as Ascend's orb: a fibonacci sphere, nearest-neighbour links, depth-faded cyan.

interface Point {
  x: number;
  y: number;
  z: number;
}

const COUNT = 110;
const LINKS_PER_POINT = 3;

function fibonacciSphere(n: number): Point[] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const pts: Point[] = [];
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const theta = i * golden;
    pts.push({ x: Math.cos(theta) * r, y, z: Math.sin(theta) * r });
  }
  return pts;
}

function nearestLinks(pts: Point[]): Array<[number, number]> {
  const seen = new Set<string>();
  const links: Array<[number, number]> = [];
  pts.forEach((p, i) => {
    pts
      .map((q, j) => ({ j, d: (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2 }))
      .filter((e) => e.j !== i)
      .sort((a, b) => a.d - b.d)
      .slice(0, LINKS_PER_POINT)
      .forEach(({ j }) => {
        const key = i < j ? `${i}-${j}` : `${j}-${i}`;
        if (!seen.has(key)) {
          seen.add(key);
          links.push([i, j]);
        }
      });
  });
  return links;
}

/** Starts drawing on the canvas. Returns a function that stops it. */
export function startOrb(canvas: HTMLCanvasElement, reduced: () => boolean): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => undefined;
  const pts = fibonacciSphere(COUNT);
  const links = nearestLinks(pts);
  let raf = 0;
  let last = performance.now();
  let angle = 0;
  let t = 0;

  const resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const calm = reduced();
    angle += dt * (calm ? 0.025 : 0.11);
    t += dt;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    ctx.clearRect(0, 0, w, h);
    const radius = Math.min(w, h) * 0.36 * (1 + (calm ? 0 : Math.sin(t * 0.7) * 0.018));
    const cx = w / 2;
    const cy = h / 2;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const tilt = 0.42;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const proj = pts.map((p) => {
      const x = p.x * ca - p.z * sa;
      const z0 = p.x * sa + p.z * ca;
      const y = p.y * ct - z0 * st;
      const z = p.y * st + z0 * ct;
      return { x: cx + x * radius, y: cy + y * radius, z };
    });
    ctx.lineWidth = 1;
    for (const [i, j] of links) {
      const a = proj[i];
      const b = proj[j];
      const depth = (a.z + b.z) / 2;
      ctx.strokeStyle = `rgba(103, 232, 249, ${(0.05 + (depth + 1) * 0.085).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (const p of proj) {
      ctx.fillStyle = `rgba(103, 232, 249, ${(0.22 + (p.z + 1) * 0.33).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.1 + (p.z + 1) * 1.05, 0, Math.PI * 2);
      ctx.fill();
    }
    raf = requestAnimationFrame(frame);
  };

  // Draw only while the canvas is on screen: the lobby hides it during the party.
  let running = false;
  const run = (on: boolean) => {
    if (on === running) return;
    running = on;
    if (on) {
      resize();
      last = performance.now();
      raf = requestAnimationFrame(frame);
    } else {
      cancelAnimationFrame(raf);
    }
  };
  const seen = new IntersectionObserver((entries) => run(entries.some((e) => e.isIntersecting)));
  seen.observe(canvas);
  window.addEventListener('resize', resize);
  return () => {
    seen.disconnect();
    run(false);
    window.removeEventListener('resize', resize);
  };
}
