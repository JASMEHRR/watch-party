// Chess: every rule of the game, and a computer player. No drawing, so tests can run it in Node.
// Squares go 0 to 63 from a8 to h1. White pieces are positive, black negative: pawn 1, knight 2, bishop 3, rook 4, queen 5, king 6.

export type Side = 1 | -1;
export interface Move {
  from: number;
  to: number;
  /** The piece a pawn turns into (2 to 5). */
  promo?: number;
  castle?: boolean;
  enPassant?: boolean;
}
export const sq = (name: string): number => (8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0]);
export const nameOf = (i: number): string => 'abcdefgh'[i & 7] + (8 - (i >> 3));
export const uci = (m: Move): string => nameOf(m.from) + nameOf(m.to) + (m.promo ? ' nbrq'[m.promo - 1] : '');
const LETTERS = ' pnbrqk';
export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const ALL = [...DIAG, ...STRAIGHT];
const rays = (dirs: number[][], far: number): number[][][] =>
  Array.from({ length: 64 }, (_, i) =>
    dirs
      .map(([dx, dy]) => {
        const line: number[] = [];
        for (let x = (i & 7) + dx, y = (i >> 3) + dy, n = 0; x >= 0 && x < 8 && y >= 0 && y < 8 && n < far; x += dx, y += dy, n++) line.push(y * 8 + x);
        return line;
      })
      .filter((l) => l.length),
  );
const HOP = rays(KNIGHT, 1);
const NEAR = rays(ALL, 1);
const SLIDE: Record<number, number[][][]> = { 3: rays(DIAG, 8), 4: rays(STRAIGHT, 8), 5: rays(ALL, 8) };

interface Undo {
  piece: number;
  took: number;
  tookAt: number;
  castling: number;
  ep: number;
  quiet: number;
}

export class Chess {
  board = new Int8Array(64);
  turn: Side = 1;
  /** Bits: 1 white short, 2 white long, 4 black short, 8 black long. */
  castling = 0;
  ep = -1;
  /** Half moves since a pawn moved or something was taken. */
  quiet = 0;
  private seen: string[] = [];
  history: Move[] = [];

  constructor(fen = START) {
    const [rows, side, castle = '-', ep = '-', quiet = '0'] = fen.split(' ');
    let i = 0;
    for (const c of rows) {
      if (c === '/') continue;
      if (c >= '1' && c <= '8') i += Number(c);
      else this.board[i++] = LETTERS.indexOf(c.toLowerCase()) * (c === c.toLowerCase() ? -1 : 1);
    }
    this.turn = side === 'b' ? -1 : 1;
    for (const [bit, c] of [[1, 'K'], [2, 'Q'], [4, 'k'], [8, 'q']] as const) if (castle.includes(c)) this.castling |= bit;
    this.ep = ep === '-' ? -1 : sq(ep);
    this.quiet = Number(quiet) || 0;
    this.seen.push(this.key());
  }
  key(): string {
    return `${this.board.join('')}${this.turn}${this.castling}${this.ep}`;
  }
  king(side: Side): number {
    return this.board.indexOf(6 * side);
  }
  /** Whether this side attacks a square. */
  attacked(i: number, by: Side): boolean {
    const b = this.board;
    for (const [t] of HOP[i]) if (b[t] === 2 * by) return true;
    for (const [t] of NEAR[i]) if (b[t] === 6 * by) return true;
    const x = i & 7;
    const row = i + 8 * by; // the pawns that hit this square stand one row towards their own side
    if (row >= 0 && row < 64 && ((x > 0 && b[row - 1] === by) || (x < 7 && b[row + 1] === by))) return true;
    for (const kind of [3, 4])
      for (const line of SLIDE[kind][i])
        for (const t of line) {
          if (!b[t]) continue;
          if (b[t] === kind * by || b[t] === 5 * by) return true;
          break;
        }
    return false;
  }
  inCheck(side: Side = this.turn): boolean {
    const k = this.king(side);
    return k >= 0 && this.attacked(k, -side as Side);
  }

  private rough(only: 'all' | 'takes'): Move[] {
    const out: Move[] = [];
    const { board: b, turn: s } = this;
    const add = (from: number, to: number) => {
      if (only === 'all' || b[to]) out.push({ from, to });
    };
    for (let i = 0; i < 64; i++) {
      const p = b[i] * s;
      if (p <= 0) continue;
      if (p === 1) {
        const step = -8 * s;
        const last = s > 0 ? 0 : 7;
        const go = (to: number, more?: Partial<Move>) => {
          if (to >> 3 === last) for (const promo of [5, 4, 3, 2]) out.push({ from: i, to, promo });
          else out.push({ from: i, to, ...more });
        };
        if (i + step < 0 || i + step > 63) continue;
        if (!b[i + step] && (only === 'all' || (i + step) >> 3 === last)) {
          go(i + step);
          if (i >> 3 === (s > 0 ? 6 : 1) && !b[i + 2 * step]) go(i + 2 * step);
        }
        for (const d of [-1, 1]) {
          const x = (i & 7) + d;
          if (x < 0 || x > 7) continue;
          const to = i + step + d;
          if (b[to] * s < 0) go(to);
          else if (to === this.ep) go(to, { enPassant: true });
        }
      } else if (p === 2) {
        for (const [t] of HOP[i]) if (b[t] * s <= 0) add(i, t);
      } else if (p === 6) {
        for (const [t] of NEAR[i]) if (b[t] * s <= 0) add(i, t);
        if (only === 'all' && i === (s > 0 ? 60 : 4) && !this.inCheck()) {
          const may = this.castling >> (s > 0 ? 0 : 2);
          const no = -s as Side;
          if (may & 1 && b[i + 3] === 4 * s && !b[i + 1] && !b[i + 2] && !this.attacked(i + 1, no)) out.push({ from: i, to: i + 2, castle: true });
          if (may & 2 && b[i - 4] === 4 * s && !b[i - 1] && !b[i - 2] && !b[i - 3] && !this.attacked(i - 1, no)) out.push({ from: i, to: i - 2, castle: true });
        }
      } else
        for (const line of SLIDE[p][i])
          for (const t of line) {
            if (b[t] * s <= 0) add(i, t);
            if (b[t]) break;
          }
    }
    return out;
  }
  make(m: Move): Undo {
    const b = this.board;
    const s = this.turn;
    const piece = b[m.from];
    const tookAt = m.enPassant ? m.to + 8 * s : m.to;
    const u: Undo = { piece, took: b[tookAt], tookAt, castling: this.castling, ep: this.ep, quiet: this.quiet };
    b[tookAt] = 0;
    b[m.from] = 0;
    b[m.to] = m.promo ? m.promo * s : piece;
    if (m.castle) {
      const short = m.to > m.from;
      b[short ? m.from + 1 : m.from - 1] = 4 * s;
      b[short ? m.from + 3 : m.from - 4] = 0;
    }
    for (const [i, bits] of [[60, 3], [4, 12], [63, 1], [56, 2], [7, 4], [0, 8]]) if (m.from === i || m.to === i) this.castling &= ~bits;
    this.ep = Math.abs(piece) === 1 && Math.abs(m.to - m.from) === 16 ? (m.from + m.to) / 2 : -1;
    this.quiet = Math.abs(piece) === 1 || u.took ? 0 : this.quiet + 1;
    this.turn = -s as Side;
    return u;
  }
  unmake(m: Move, u: Undo): void {
    const b = this.board;
    this.turn = -this.turn as Side;
    if (m.castle) {
      const short = m.to > m.from;
      b[short ? m.from + 1 : m.from - 1] = 0;
      b[short ? m.from + 3 : m.from - 4] = 4 * this.turn;
    }
    b[m.to] = 0;
    b[u.tookAt] = u.took;
    b[m.from] = u.piece;
    this.castling = u.castling;
    this.ep = u.ep;
    this.quiet = u.quiet;
  }
  /** The moves that do not leave the own king in check. */
  moves(only: 'all' | 'takes' = 'all'): Move[] {
    const s = this.turn;
    return this.rough(only).filter((m) => {
      const u = this.make(m);
      const ok = !this.inCheck(s);
      this.unmake(m, u);
      return ok;
    });
  }
  find(name: string): Move | undefined {
    return this.moves().find((m) => uci(m) === name);
  }
  /** Plays a move for good. Returns what was taken. */
  play(m: Move): number {
    const u = this.make(m);
    this.history.push(m);
    this.seen.push(this.key());
    return u.took;
  }
  /** Why the game is over, or null. */
  end(): 'mate' | 'stalemate' | 'repeat' | 'fifty' | 'bare' | null {
    if (!this.moves().length) return this.inCheck() ? 'mate' : 'stalemate';
    const now = this.seen[this.seen.length - 1];
    if (this.seen.filter((k) => k === now).length >= 3) return 'repeat';
    if (this.quiet >= 100) return 'fifty';
    const rest = [...this.board].filter((p) => p && Math.abs(p) !== 6).map(Math.abs);
    return !rest.length || (rest.length === 1 && (rest[0] === 2 || rest[0] === 3)) ? 'bare' : null;
  }
}

// ---------- The computer ----------
export const WORTH = [0, 100, 310, 325, 500, 900, 0];
/** How good each square is for a piece, seen from white, in small steps. */
const place = (kind: number, i: number, late: boolean): number => {
  const x = i & 7;
  const y = i >> 3; // 0 is the far side
  const mid = 3.5 - Math.max(Math.abs(x - 3.5), Math.abs(y - 3.5)); // 0 at the edge, 3 in the middle
  if (kind === 1) return (late ? (6 - y) * 14 : (6 - y) * 5) + (x > 1 && x < 6 && y < 5 ? 6 + (x > 2 && x < 5 ? 10 : 0) : 0);
  if (kind === 2) return mid * 14 - 18;
  if (kind === 3) return mid * 8 - (y === 7 ? 12 : 0);
  if (kind === 4) return y === 1 ? 18 : x > 2 && x < 5 ? 5 : 0;
  if (kind === 5) return mid * 3;
  return late ? mid * 12 : y === 7 ? (x === 6 || x === 2 ? 28 : x === 4 ? 4 : 8) : -24 * (7 - y);
};
const TABLE = [false, true].map((late) => [0, 1, 2, 3, 4, 5, 6].map((k) => Int16Array.from({ length: 64 }, (_, i) => (k ? place(k, i, late) : 0))));

function judge(g: Chess): number {
  let heavy = 0;
  for (const p of g.board) if (p && Math.abs(p) !== 6 && Math.abs(p) !== 1) heavy += WORTH[Math.abs(p)];
  const t = TABLE[heavy < 2600 ? 1 : 0];
  let s = 0;
  for (let i = 0; i < 64; i++) {
    const p = g.board[i];
    if (p > 0) s += WORTH[p] + t[p][i];
    else if (p < 0) s -= WORTH[-p] + t[-p][i ^ 56];
  }
  return s * g.turn;
}
const order = (g: Chess, ms: Move[]): Move[] => {
  const v = (m: Move) => (g.board[m.to] ? 10 * WORTH[Math.abs(g.board[m.to])] - WORTH[Math.abs(g.board[m.from])] + 5000 : 0) + (m.promo === 5 ? 4000 : 0);
  return ms.map((m) => ({ m, v: v(m) })).sort((a, b) => b.v - a.v).map((x) => x.m);
};
/** Goes on taking until it is quiet, so it never stops halfway through a trade. */
function calm(g: Chess, alpha: number, beta: number, left: number): number {
  const now = judge(g);
  if (now >= beta || !left) return now;
  let best = now;
  if (best > alpha) alpha = best;
  for (const m of order(g, g.moves('takes'))) {
    const u = g.make(m);
    const v = -calm(g, -beta, -alpha, left - 1);
    g.unmake(m, u);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}
function look(g: Chess, depth: number, alpha: number, beta: number): number {
  if (depth <= 0) return calm(g, alpha, beta, 5);
  const ms = g.moves();
  if (!ms.length) return g.inCheck() ? -100000 - depth : 0;
  if (g.quiet >= 100) return 0;
  let best = -Infinity;
  for (const m of order(g, ms)) {
    const u = g.make(m);
    const v = -look(g, depth - 1, -beta, -alpha);
    g.unmake(m, u);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}
export type Level = 'easy' | 'normal' | 'hard';
const DEPTH: Record<Level, number> = { easy: 1, normal: 2, hard: 3 };
const SLIP: Record<Level, number> = { easy: 130, normal: 30, hard: 6 };

/** Thinks one root move at a time, so the page can draw in between. The last value is the move. */
export function* thinking(game: Chess, level: Level, random: () => number = Math.random): Generator<void, Move> {
  const g = new Chess();
  g.board = game.board.slice();
  g.turn = game.turn;
  g.castling = game.castling;
  g.ep = game.ep;
  g.quiet = game.quiet;
  let best: Move | null = null;
  let top = -Infinity;
  for (const m of order(g, g.moves())) {
    const u = g.make(m);
    // A little luck in each score makes the easy one slip and keeps every game different
    const luck = random() * SLIP[level];
    const v = -look(g, DEPTH[level] - 1, -Infinity, -(top - luck)) + luck;
    g.unmake(m, u);
    if (v > top) {
      top = v;
      best = m;
    }
    yield;
  }
  return best!;
}
export function choose(game: Chess, level: Level, random?: () => number): Move {
  const work = thinking(game, level, random);
  for (;;) {
    const r = work.next();
    if (r.done) return r.value;
  }
}

/** Counts the positions some moves deep: the usual way to prove the rules are right. */
export function perft(g: Chess, depth: number): number {
  const ms = g.moves();
  if (depth <= 1) return ms.length;
  let n = 0;
  for (const m of ms) {
    const u = g.make(m);
    n += perft(g, depth - 1);
    g.unmake(m, u);
  }
  return n;
}
