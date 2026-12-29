// The tables you can pick for Eight Ball. They only look different: size, pockets and cushions are the same on all.
import { W, H } from './pool-engine';

export interface TableLook {
  id: string;
  name: string;
  /** The room behind the table, top to bottom. */
  room: [string, string];
  /** Cloth from the lit middle to the edge, and the dark bed under it. */
  cloth: [string, string, string];
  bed: string;
  /** Cushion from its nose to the wood, and the thin light on the nose. */
  cushion: [string, string, string];
  nose: string;
  /** Wood from the top edge to the bottom one. */
  wood: [string, string, string, string];
  /** The thin line set into the wood, and the pocket rings. */
  inlay: string;
  metal: [string, string, string];
  /** The faint picture woven into the cloth: its colour, how strong, and how to draw it (0, 0 is the middle). */
  ink: string;
  faint: number;
  motif: (ctx: CanvasRenderingContext2D) => void;
}

const BRASS: [string, string, string] = ['#f3d28a', '#a97a34', '#5d3f16'];
const STEEL: [string, string, string] = ['#eef3f7', '#8d99a5', '#3c454e'];
const ring = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
};
const dot = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
};

function compass(ctx: CanvasRenderingContext2D): void {
  ring(ctx, 0, 0, 92);
  ring(ctx, 0, 0, 84);
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 4);
    ctx.beginPath();
    ctx.moveTo(0, i % 2 ? -50 : -80);
    ctx.lineTo(i % 2 ? 9 : 13, -13);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
/** Two laurel branches around a small diamond. */
function laurel(ctx: CanvasRenderingContext2D): void {
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(0, 0, 78, Math.PI / 2 - side * 0.15, Math.PI / 2 - side * 2.55, side > 0);
    ctx.stroke();
    for (let i = 0; i < 9; i++) {
      const a = Math.PI / 2 - side * (0.35 + i * 0.27);
      for (const out of [-1, 1]) {
        ctx.save();
        ctx.translate(Math.cos(a) * 78, Math.sin(a) * 78);
        ctx.rotate(a - side * (Math.PI / 2 + out * 0.6 * side));
        ctx.beginPath();
        ctx.ellipse(12, 0, 12, 4.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.lineTo(22, 0);
  ctx.lineTo(0, 34);
  ctx.lineTo(-22, 0);
  ctx.closePath();
  ctx.fill();
}
/** Diamond quilting over the whole cloth, like a velvet booth. */
function quilt(ctx: CanvasRenderingContext2D): void {
  for (let x = -W; x <= W; x += 62.5) {
    ctx.beginPath();
    ctx.moveTo(x - H / 2, -H / 2);
    ctx.lineTo(x + H / 2, H / 2);
    ctx.moveTo(x + H / 2, -H / 2);
    ctx.lineTo(x - H / 2, H / 2);
    ctx.stroke();
  }
}
/** A night sky: scattered stars and one constellation. */
function stars(ctx: CanvasRenderingContext2D): void {
  let n = 11;
  const rand = () => ((n = (n * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 150; i++) dot(ctx, (rand() - 0.5) * W * 0.98, (rand() - 0.5) * H * 0.96, 0.7 + rand() ** 3 * 2.6);
  const plough = [[-150, -46], [-88, -62], [-40, -34], [14, -8], [30, 48], [122, 62], [134, -4]];
  ctx.beginPath();
  plough.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.lineTo(14, -8);
  ctx.stroke();
  for (const [x, y] of plough) dot(ctx, x, y, 5);
}
/** One big blossom and petals carried off by the wind. */
function blossom(ctx: CanvasRenderingContext2D): void {
  const petal = (s: number) => {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-34 * s, -26 * s, -26 * s, -78 * s, -7 * s, -82 * s);
    ctx.lineTo(0, -72 * s);
    ctx.lineTo(7 * s, -82 * s);
    ctx.bezierCurveTo(26 * s, -78 * s, 34 * s, -26 * s, 0, 0);
    ctx.fill();
  };
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / 5);
    ctx.translate(0, -9);
    petal(1);
    ctx.restore();
  }
  let n = 5;
  const rand = () => ((n = (n * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) {
    ctx.save();
    ctx.translate((rand() - 0.5) * W * 0.94, (rand() - 0.5) * H * 0.9);
    ctx.rotate(rand() * 6.3);
    petal(0.2 + rand() * 0.14);
    ctx.restore();
  }
}
/** Wind lines in the sand. */
function dunes(ctx: CanvasRenderingContext2D): void {
  for (let i = -9; i <= 9; i++) {
    ctx.beginPath();
    for (let x = -W / 2; x <= W / 2; x += 10) {
      const y = i * 28 + Math.sin(x / 95 + i * 0.55) * 13 + Math.sin(x / 41 + i) * 3;
      if (x === -W / 2) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

export const TABLES: TableLook[] = [
  {
    id: 'lagoon', name: 'Lagoon', room: ['#12273a', '#070d17'],
    cloth: ['#2199a6', '#177a8a', '#0d5464'], bed: '#062c36', cushion: ['#2aa0ad', '#157685', '#0a4350'], nose: 'rgba(190, 245, 250, 0.35)',
    wood: ['#8a5733', '#5f3820', '#4c2b18', '#2f1a0e'], inlay: 'rgba(232, 190, 110, 0.5)', metal: BRASS, ink: '#eafcff', faint: 0.09, motif: compass,
  },
  {
    id: 'club', name: 'Club', room: ['#1d2a22', '#0a0f0c'],
    cloth: ['#2c9a5c', '#1d7a46', '#0f5230'], bed: '#062a18', cushion: ['#34a467', '#1b7543', '#0a4023'], nose: 'rgba(200, 250, 215, 0.35)',
    wood: ['#7c3a24', '#5a2416', '#46190f', '#280d07'], inlay: 'rgba(240, 205, 130, 0.65)', metal: BRASS, ink: '#effff2', faint: 0.1, motif: laurel,
  },
  {
    id: 'velvet', name: 'Velvet', room: ['#2a141b', '#0e0609'],
    cloth: ['#8c2f45', '#6d2135', '#471322'], bed: '#25080f', cushion: ['#97384e', '#671e32', '#380c19'], nose: 'rgba(255, 205, 215, 0.32)',
    wood: ['#3d3431', '#241e1c', '#1a1514', '#0c0a09'], inlay: 'rgba(240, 200, 120, 0.75)', metal: BRASS, ink: '#ffdfe4', faint: 0.085, motif: quilt,
  },
  {
    id: 'midnight', name: 'Midnight', room: ['#151b38', '#060814'],
    cloth: ['#33458f', '#243372', '#151e4a'], bed: '#0a0f29', cushion: ['#4055a6', '#25346f', '#111a40'], nose: 'rgba(200, 215, 255, 0.4)',
    wood: ['#4a5164', '#2b3040', '#20242f', '#101218'], inlay: 'rgba(200, 215, 240, 0.55)', metal: STEEL, ink: '#eef2ff', faint: 0.24, motif: stars,
  },
  {
    id: 'blossom', name: 'Blossom', room: ['#33223a', '#120c16'],
    cloth: ['#b06a8e', '#8f4f74', '#653453'], bed: '#33172a', cushion: ['#bd799b', '#89496e', '#542844'], nose: 'rgba(255, 225, 240, 0.42)',
    wood: ['#e3c9a4', '#c4a27a', '#aa875f', '#745838'], inlay: 'rgba(255, 246, 226, 0.7)', metal: ['#ffe3d2', '#c98f78', '#74483a'], ink: '#fff0f6', faint: 0.12, motif: blossom,
  },
  {
    id: 'desert', name: 'Desert', room: ['#33261b', '#120c08'],
    cloth: ['#b48a5a', '#967045', '#6c4d2d'], bed: '#352413', cushion: ['#c29a6a', '#906a40', '#583d22'], nose: 'rgba(255, 238, 205, 0.4)',
    wood: ['#6f7a78', '#4c5655', '#3b4443', '#222827'], inlay: 'rgba(255, 228, 180, 0.5)', metal: ['#f0c0a0', '#a8643e', '#58301a'], ink: '#fff4dc', faint: 0.13, motif: dunes,
  },
];

/** The picked table, or the first one when what is saved is not a table we have. */
export const tableNamed = (id: string | null): TableLook => TABLES.find((t) => t.id === id) ?? TABLES[0];
