// You won: a short burst of paper over the game. Nothing with graphics off or calm motion.
const COLORS = ['#ffd98a', '#ff8f7a', '#7fd6c2', '#8fb8ff', '#c9a2ff', '#ffffff'];
let going = false;
export function cheer(): void {
  if (going || localStorage.getItem('opi-plain') === 'on' || localStorage.getItem('opi-calm') === 'on') return;
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d');
  if (!c) return;
  going = true;
  canvas.className = 'cheer';
  canvas.setAttribute('aria-hidden', 'true');
  const w = (canvas.width = innerWidth);
  const h = (canvas.height = innerHeight);
  document.body.append(canvas);
  const bits = Array.from({ length: Math.min(130, Math.round(w / 8)) }, (_, i) => {
    const left = i % 2 === 0;
    return {
      x: left ? -10 : w + 10,
      y: h * (0.55 + Math.random() * 0.25),
      vx: (left ? 1 : -1) * w * (0.25 + Math.random() * 0.75),
      vy: -h * (0.7 + Math.random() * 0.75),
      turn: Math.random() * 7,
      spin: (Math.random() - 0.5) * 14,
      size: 6 + Math.random() * 7,
      color: COLORS[i % COLORS.length],
    };
  });
  let last = 0;
  const began = performance.now();
  const frame = (now: number): void => {
    const dt = last ? Math.min(0.04, (now - last) / 1000) : 0;
    last = now;
    const age = (now - began) / 1000;
    if (age > 3) {
      canvas.remove();
      going = false;
      return;
    }
    c.clearRect(0, 0, w, h);
    c.globalAlpha = Math.min(1, (3 - age) * 1.6);
    for (const b of bits) {
      b.vy += h * 1.3 * dt;
      b.vx *= 1 - 1.4 * dt;
      b.vy = Math.min(b.vy, h * 0.42); // paper floats down, it does not drop
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.turn += b.spin * dt;
      c.save();
      c.translate(b.x, b.y);
      c.rotate(b.turn);
      c.scale(1, Math.cos(b.turn * 1.7));
      c.fillStyle = b.color;
      c.fillRect(-b.size / 2, -b.size / 3, b.size, b.size * 0.66);
      c.restore();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
