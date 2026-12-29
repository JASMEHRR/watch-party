// Box It: draw a line between two dots; whoever closes a box keeps it and goes again. Rules and computer, no drawing.
export const SIDE = 5;
const ACROSS = SIDE * (SIDE + 1);
export const LINES = ACROSS * 2;
/** Lines 0 to ACROSS-1 lie flat (row by row), the rest stand (row by row). */
export const flat = (line: number): boolean => line < ACROSS;
export function place(line: number): { x: number; y: number } {
  return flat(line) ? { x: line % SIDE, y: (line / SIDE) | 0 } : { x: (line - ACROSS) % (SIDE + 1), y: ((line - ACROSS) / (SIDE + 1)) | 0 };
}
/** The four lines around a box: top, bottom, left, right. */
export function around(box: number): number[] {
  const x = box % SIDE;
  const y = (box / SIDE) | 0;
  return [y * SIDE + x, (y + 1) * SIDE + x, ACROSS + y * (SIDE + 1) + x, ACROSS + y * (SIDE + 1) + x + 1];
}
const BOXES = SIDE * SIDE;
const AROUND = Array.from({ length: BOXES }, (_, b) => around(b));
const TOUCH = Array.from({ length: LINES }, (_, l) => AROUND.flatMap((a, b) => (a.includes(l) ? [b] : [])));

export class Boxes {
  drawn = new Uint8Array(LINES);
  owner = new Int8Array(BOXES).fill(-1);
  turn: 0 | 1 = 0;
  count: [number, number] = [0, 0];
  get over(): boolean {
    return this.count[0] + this.count[1] === BOXES;
  }
  get winner(): 0 | 1 | null {
    return this.over ? (this.count[0] > this.count[1] ? 0 : 1) : null;
  }
  legal(l: unknown): l is number {
    return typeof l === 'number' && Number.isInteger(l) && l >= 0 && l < LINES && !this.drawn[l];
  }
  /** Draws a line and says which boxes it closed. */
  play(l: number): number[] {
    this.drawn[l] = this.turn + 1;
    const won = TOUCH[l].filter((b) => AROUND[b].every((x) => this.drawn[x]));
    for (const b of won) this.owner[b] = this.turn;
    this.count[this.turn] += won.length;
    if (!won.length) this.turn = (1 - this.turn) as 0 | 1;
    return won;
  }
}
const sides = (drawn: Uint8Array, b: number): number => AROUND[b].reduce((n, l) => n + (drawn[l] ? 1 : 0), 0);
/** How many boxes the other one could take in a row after this line. */
function gives(drawn: Uint8Array, l: number): number {
  const d = drawn.slice();
  d[l] = 1;
  let n = 0;
  for (let go = true; go; ) {
    go = false;
    for (let b = 0; b < BOXES; b++)
      if (sides(d, b) === 3) {
        for (const x of AROUND[b]) d[x] = 1;
        n++;
        go = true;
      }
  }
  return n;
}
export type Level = 'easy' | 'normal' | 'hard';
export function think(g: Boxes, level: Level, random: () => number = Math.random): number {
  const open = Array.from({ length: LINES }, (_, l) => l).filter((l) => !g.drawn[l]);
  const any = (list: number[]) => list[Math.floor(random() * list.length)];
  const closing = open.filter((l) => TOUCH[l].some((b) => sides(g.drawn, b) === 3));
  if (closing.length && (level !== 'easy' || random() < 0.7)) {
    // Hard: near the end, leave the last two boxes of a row so the other side has to open the next one
    if (level === 'hard' && closing.length === 1) {
      const rest = gives(g.drawn, -1);
      const safe = open.some((l) => !closing.includes(l) && TOUCH[l].every((b) => sides(g.drawn, b) < 2));
      const left = BOXES - g.count[0] - g.count[1];
      if (rest === 2 && !safe && left > 2) {
        const box = TOUCH[closing[0]].find((b) => sides(g.drawn, b) === 3)!;
        const next = TOUCH[closing[0]].find((b) => b !== box);
        const far = next === undefined ? undefined : AROUND[next].find((l) => !g.drawn[l] && l !== closing[0]);
        if (far !== undefined && sides(g.drawn, next!) === 2) return far;
      }
    }
    return any(closing);
  }
  const safe = open.filter((l) => TOUCH[l].every((b) => sides(g.drawn, b) < 2));
  if (safe.length && (level !== 'easy' || random() < 0.6)) return any(safe);
  if (level === 'easy') return any(open);
  // Something has to be given away: as little as possible
  const cost = open.map((l) => gives(g.drawn, l));
  const least = Math.min(...cost);
  return any(open.filter((_, i) => cost[i] === least));
}
