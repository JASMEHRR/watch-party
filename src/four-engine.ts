// Four in a Row: the board, who won, and the computer player. No drawing, so tests can run it in Node.
export const COLS = 7;
export const ROWS = 6;
/** Row 0 is the bottom. 0 is empty, 1 and 2 are the seats. */
export type Cells = Uint8Array;
const at = (c: number, r: number) => c * ROWS + r;

/** Every line of four, as cell numbers. */
export const LINES: number[][] = [];
for (let c = 0; c < COLS; c++)
  for (let r = 0; r < ROWS; r++)
    for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const ec = c + dc * 3;
      const er = r + dr * 3;
      if (ec < COLS && er >= 0 && er < ROWS) LINES.push([0, 1, 2, 3].map((i) => at(c + dc * i, r + dr * i)));
    }
const THROUGH: number[][][] = Array.from({ length: COLS * ROWS }, (_, i) => LINES.filter((l) => l.includes(i)));

export class Four {
  cells: Cells = new Uint8Array(COLS * ROWS);
  tall = new Uint8Array(COLS);
  turn: 0 | 1 = 0;
  winner: 0 | 1 | null = null;
  line: number[] | null = null;
  count = 0;

  get over(): boolean {
    return this.winner !== null || this.count === COLS * ROWS;
  }
  legal(c: unknown): c is number {
    return typeof c === 'number' && Number.isInteger(c) && c >= 0 && c < COLS && this.tall[c] < ROWS && !this.over;
  }
  /** Drops a coin and says which row it landed on. */
  drop(c: number): number {
    const r = this.tall[c]++;
    const i = at(c, r);
    this.cells[i] = this.turn + 1;
    this.count++;
    const line = THROUGH[i].find((l) => l.every((x) => this.cells[x] === this.turn + 1));
    if (line) {
      this.winner = this.turn;
      this.line = line;
    } else this.turn = (1 - this.turn) as 0 | 1;
    return r;
  }
}

const ORDER = [3, 2, 4, 1, 5, 0, 6];
const WORTH = [0, 1, 6, 34];
function score(cells: Cells, me: number): number {
  let s = 0;
  for (const l of LINES) {
    let mine = 0;
    let theirs = 0;
    for (const i of l) {
      if (cells[i] === me) mine++;
      else if (cells[i]) theirs++;
    }
    if (!theirs) s += WORTH[mine];
    else if (!mine) s -= WORTH[theirs];
  }
  return s;
}
function search(cells: Cells, tall: Uint8Array, me: number, depth: number, alpha: number, beta: number, count: number): number {
  if (count === COLS * ROWS) return 0;
  if (!depth) return score(cells, me);
  for (const c of ORDER) {
    if (tall[c] >= ROWS) continue;
    const i = at(c, tall[c]);
    cells[i] = me;
    tall[c]++;
    const won = THROUGH[i].some((l) => l.every((x) => cells[x] === me));
    const v = won ? 10000 + depth : -search(cells, tall, 3 - me, depth - 1, -beta, -alpha, count + 1);
    cells[i] = 0;
    tall[c]--;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return alpha;
}
export type Level = 'easy' | 'normal' | 'hard';
const DEPTH: Record<Level, number> = { easy: 1, normal: 4, hard: 7 };
/** The computer's column. Easy still takes a win and blocks one, most of the time. */
export function think(g: Four, level: Level, random: () => number = Math.random): number {
  const open = ORDER.filter((c) => g.legal(c));
  const keys = Array.from({ length: COLS }, (_, c) => Math.abs(c - 3) + random() * 1.6);
  if (level === 'easy' && random() < 0.3) return open[Math.floor(random() * open.length)];
  // The middle first; near columns change places now and then, so games differ.
  open.sort((a, b) => keys[a] - keys[b]);
  const cells = g.cells.slice();
  const tall = g.tall.slice();
  const me = g.turn + 1;
  let best = open[0];
  let top = -Infinity;
  for (const c of open) {
    const i = at(c, tall[c]);
    cells[i] = me;
    tall[c]++;
    const won = THROUGH[i].some((l) => l.every((x) => cells[x] === me));
    const v = won ? 99999 : -search(cells, tall, 3 - me, DEPTH[level] - 1, -Infinity, -top, g.count + 1);
    cells[i] = 0;
    tall[c]--;
    if (v > top) {
      top = v;
      best = c;
    }
  }
  return best;
}
