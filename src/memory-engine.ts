// Memory: the deal, whose turn it is, and how well the computer remembers. No drawing, so tests can run it in Node.
import { rng } from './pool-engine.ts';

/** Cards across and down (turned around on an upright phone). */
export const SIZES: [number, number][] = [[4, 3], [6, 4], [8, 6]];

export class Pairs {
  cards: number[];
  /** Who has each card: -1 for nobody yet. */
  owner: number[];
  up: number[] = [];
  found: [number, number] = [0, 0];
  tries = 0;
  turn: 0 | 1 = 0;
  readonly size: number;
  readonly two: boolean;
  constructor(seed: number, size: number, two: boolean) {
    this.size = size;
    this.two = two;
    const n = SIZES[size][0] * SIZES[size][1];
    const random = rng(seed);
    const mix = <T>(a: T[]): T[] => {
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    const faces = mix(Array.from({ length: 24 }, (_, i) => i)).slice(0, n / 2);
    this.cards = mix([...faces, ...faces]);
    this.owner = this.cards.map(() => -1);
  }
  get over(): boolean {
    return this.owner.every((o) => o >= 0);
  }
  legal(i: unknown): i is number {
    return typeof i === 'number' && Number.isInteger(i) && this.owner[i] === -1 && this.up.length < 2 && !this.up.includes(i);
  }
  flip(i: number): 'first' | 'pair' | 'miss' {
    this.up.push(i);
    if (this.up.length === 1) return 'first';
    this.tries++;
    const [a, b] = this.up;
    if (this.cards[a] !== this.cards[b]) return 'miss';
    this.owner[a] = this.owner[b] = this.turn;
    this.found[this.turn]++;
    this.up = [];
    return 'pair';
  }
  /** Turns two wrong cards back and passes the turn. */
  close(): void {
    this.up = [];
    if (this.two) this.turn = (1 - this.turn) as 0 | 1;
  }
}

export type Level = 'easy' | 'normal' | 'hard';
const KEEPS: Record<Level, number> = { easy: 0.35, normal: 0.7, hard: 1 };
/** What the computer remembers of the cards it saw. It only knows cards that were turned over for everyone. */
export class Recall {
  private readonly seen = new Map<number, number>();
  private readonly level: Level;
  private readonly random: () => number;
  constructor(level: Level, random: () => number = Math.random) {
    this.level = level;
    this.random = random;
  }
  see(i: number, face: number): void {
    if (this.random() < KEEPS[this.level]) this.seen.set(i, face);
  }
  pick(g: Pairs): number {
    const open = g.cards.map((_, i) => i).filter((i) => g.legal(i));
    const known = [...this.seen].filter(([i]) => open.includes(i));
    if (g.up.length) {
      const want = g.cards[g.up[0]]; // this one lies face up
      const mate = known.find(([, f]) => f === want);
      if (mate) return mate[0];
    } else for (const [i, f] of known) if (known.some(([j, o]) => j !== i && o === f)) return i;
    const fresh = open.filter((i) => !this.seen.has(i));
    const from = fresh.length ? fresh : open;
    return from[Math.floor(this.random() * from.length)];
  }
}
