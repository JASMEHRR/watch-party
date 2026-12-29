// Snakes and Ladders: the board, the dice (from the game's seed, so both screens roll the same) and whose turn it is.
export const LAST = 100;
export const LADDERS: Record<number, number> = { 4: 25, 13: 46, 33: 49, 42: 63, 50: 69, 62: 81, 74: 92 };
export const SNAKES: Record<number, number> = { 27: 5, 40: 3, 43: 18, 54: 31, 66: 45, 76: 58, 89: 53, 99: 41 };

export interface Roll {
  seat: 0 | 1;
  die: number;
  from: number;
  /** Where the steps end, before a snake or a ladder. */
  landed: number;
  to: number;
  again: boolean;
}
export class Snakes {
  /** 0 is off the board, before the first square. */
  at: [number, number] = [0, 0];
  turn: 0 | 1 = 0;
  winner: 0 | 1 | null = null;
  rolls = 0;
  private sixes = 0;
  private n: number;
  constructor(seed: number) {
    this.n = (Math.abs(seed) % 2147483646) + 1;
    for (let i = 0; i < 5; i++) this.die();
  }
  private die(): number {
    this.n = (this.n * 16807) % 2147483647;
    return 1 + Math.floor((this.n / 2147483647) * 6);
  }
  get over(): boolean {
    return this.winner !== null;
  }
  legal(m: unknown): m is number {
    return m === 0 && !this.over;
  }
  play(): Roll {
    const seat = this.turn;
    const die = this.die();
    const from = this.at[seat];
    // The last square needs the exact number
    const landed = from + die > LAST ? from : from + die;
    const to = landed === from ? from : (LADDERS[landed] ?? SNAKES[landed] ?? landed);
    this.at[seat] = to;
    this.rolls++;
    if (to === LAST) this.winner = seat;
    // A six rolls again, but not more than twice
    this.sixes = die === 6 ? this.sixes + 1 : 0;
    const again = die === 6 && this.sixes < 3 && !this.over;
    if (!again) {
      this.sixes = 0;
      if (!this.over) this.turn = (1 - this.turn) as 0 | 1;
    }
    return { seat, die, from, landed, to, again };
  }
}
/** Column and row (from the top) of a square; the rows run back and forth, starting at the bottom left. */
export function spot(square: number): { x: number; y: number } {
  const i = Math.max(0, square - 1);
  const row = (i / 10) | 0;
  return { x: row % 2 ? 9 - (i % 10) : i % 10, y: 9 - row };
}
