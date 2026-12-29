// Sun and Moon: coins caught between two of the other side turn over. The rules and the computer, no drawing.
export const N = 8;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
/** 0 is empty, 1 and 2 are the seats. */
export type Cells = Uint8Array;

/** The coins that turn when this side plays here; empty means it may not. */
export function turned(cells: Cells, i: number, me: number): number[] {
  if (cells[i]) return [];
  const out: number[] = [];
  const x0 = i % N;
  const y0 = (i / N) | 0;
  for (const [dx, dy] of DIRS) {
    let x = x0 + dx;
    let y = y0 + dy;
    const run: number[] = [];
    while (x >= 0 && x < N && y >= 0 && y < N && cells[y * N + x] === 3 - me) {
      run.push(y * N + x);
      x += dx;
      y += dy;
    }
    if (run.length && x >= 0 && x < N && y >= 0 && y < N && cells[y * N + x] === me) out.push(...run);
  }
  return out;
}
export const moves = (cells: Cells, me: number): number[] => Array.from({ length: N * N }, (_, i) => i).filter((i) => turned(cells, i, me).length > 0);

export class Flip {
  cells: Cells = new Uint8Array(N * N);
  turn: 0 | 1 = 0;
  over = false;
  /** The last move left the other side with nothing to do, so the same one plays again. */
  passed = false;
  constructor() {
    const m = N / 2;
    this.cells[(m - 1) * N + m] = this.cells[m * N + m - 1] = 1;
    this.cells[(m - 1) * N + m - 1] = this.cells[m * N + m] = 2;
  }
  legal(i: unknown): i is number {
    return typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < N * N && !this.over && turned(this.cells, i, this.turn + 1).length > 0;
  }
  /** Plays, and says which coins turned over. */
  play(i: number): number[] {
    const me = this.turn + 1;
    const flips = turned(this.cells, i, me);
    this.cells[i] = me;
    for (const f of flips) this.cells[f] = me;
    this.passed = false;
    if (moves(this.cells, 3 - me).length) this.turn = (1 - this.turn) as 0 | 1;
    else if (moves(this.cells, me).length) this.passed = true;
    else this.over = true;
    return flips;
  }
  get count(): [number, number] {
    let a = 0;
    let b = 0;
    for (const c of this.cells) if (c === 1) a++;
      else if (c === 2) b++;
    return [a, b];
  }
  get winner(): 0 | 1 | null {
    const [a, b] = this.count;
    return !this.over || a === b ? null : a > b ? 0 : 1;
  }
}

/** Corners are safe for good; the squares next to an empty corner give it away. */
const WORTH = (() => {
  const row = [[100, -22, 9, 7], [-22, -40, -3, -3], [9, -3, 4, 1], [7, -3, 1, 1]];
  return Array.from({ length: N * N }, (_, i) => row[Math.min((i / N) | 0, N - 1 - ((i / N) | 0))][Math.min(i % N, N - 1 - (i % N))]);
})();
function value(cells: Cells, me: number, free: number): number {
  let s = 0;
  let n = 0;
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i]) continue;
    const k = cells[i] === me ? 1 : -1;
    s += k * WORTH[i];
    n += k;
  }
  return s + n * (free < 14 ? 6 : -1);
}
/** When the computer has to have decided; looking further ahead stops there. */
let until = 0;
let late = false;
function search(cells: Cells, me: number, depth: number, a: number, b: number, passed: boolean): number {
  if (late || (depth > 1 && (late = performance.now() > until))) return 0;
  const free = cells.reduce((n, c) => n + (c ? 0 : 1), 0);
  if (!depth) return value(cells, me, free);
  const list = moves(cells, me).sort((x, y) => WORTH[y] - WORTH[x]);
  if (!list.length) {
    if (passed) return cells.reduce((n, c) => n + (c === me ? 1 : c ? -1 : 0), 0) * 1000;
    return -search(cells, 3 - me, depth, -b, -a, true);
  }
  for (const i of list) {
    const flips = turned(cells, i, me);
    cells[i] = me;
    for (const f of flips) cells[f] = me;
    const v = -search(cells, 3 - me, depth - 1, -b, -a, false);
    cells[i] = 0;
    for (const f of flips) cells[f] = 3 - me;
    if (v > a) a = v;
    if (a >= b) break;
  }
  return a;
}
export type Level = 'easy' | 'normal' | 'hard';
const THINK_MS = 220;
export function think(g: Flip, level: Level, random: () => number = Math.random): number {
  const me = g.turn + 1;
  const list = moves(g.cells, me);
  if (level === 'easy' && random() < 0.4) return list[Math.floor(random() * list.length)];
  until = performance.now() + THINK_MS;
  late = false;
  let order = list.map((i) => ({ i, v: 0 }));
  // Hard looks one move further ahead each round, for as long as it may think
  for (const depth of level === 'easy' ? [0] : level === 'normal' ? [2] : [2, 3, 4, 5, 6]) {
    let top = -Infinity;
    const seen = order.map(({ i }) => {
      const cells = g.cells.slice();
      const flips = turned(cells, i, me);
      cells[i] = me;
      for (const f of flips) cells[f] = me;
      // Easy only counts the coins it turns. A little chance, so games differ
      const v = (level === 'easy' ? flips.length : -search(cells, 3 - me, depth, -Infinity, 2 - top, false)) + random() * 0.9;
      top = Math.max(top, v);
      return { i, v };
    });
    if (late) break;
    order = seen.sort((a, b) => b.v - a.v);
  }
  return order[0].i;
}
