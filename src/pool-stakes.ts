// What a game of Eight Ball is played for, and what is remembered after it: the score between the same two people,
// pretend coins, and the wishes and dares somebody still owes. Everything is kept on this device only.

/** What one person puts up. For a dare the text is what they want if they win; empty means they say it after. A wish has no text: it is only counted. */
export type Stake = { k: 'fun' } | { k: 'coins'; n: number } | { k: 'wish' | 'dare'; t: string };
/** What both agreed to. The two texts go by seat: t[0] is what seat 0 gets for winning. */
export type Deal = { k: 'fun' } | { k: 'coins'; n: number } | { k: 'wish' | 'dare'; t: [string, string] };
export type Tally = [number, number];

export const FUN = { k: 'fun' } as const;
export const COIN_STEPS = [50, 100, 250, 500] as const;
export const WORDS_MAX = 120;
const FIRST_COINS = 1000;
const MORE_COINS = 500;
const COINS_MAX = 9_999_999;

const isCount = (v: unknown, most: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= most;
/** Words from the other person: one line, not too long. They are only ever shown as plain text. */
export const words = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, WORDS_MAX) : '');

/** Reads a stake that came from someone else. Anything odd counts as playing for fun. */
export function readStake(v: unknown): Stake {
  const s = v as { k?: unknown; n?: unknown; t?: unknown } | null;
  if (s?.k === 'coins' && isCount(s.n, COINS_MAX) && s.n > 0) return { k: 'coins', n: s.n };
  if (s?.k === 'wish' || s?.k === 'dare') return { k: s.k, t: s.k === 'dare' ? words(s.t) : '' };
  return FUN;
}
export function readDeal(v: unknown): Deal {
  const s = v as { k?: unknown; n?: unknown; t?: unknown } | null;
  if (s?.k === 'coins' && isCount(s.n, COINS_MAX) && s.n > 0) return { k: 'coins', n: s.n };
  if ((s?.k === 'wish' || s?.k === 'dare') && Array.isArray(s.t)) return { k: s.k, t: s.k === 'dare' ? [words(s.t[0]), words(s.t[1])] : ['', ''] };
  return FUN;
}
export function readTally(v: unknown): Tally {
  return Array.isArray(v) && v.length === 2 && isCount(v[0], 9999) && isCount(v[1], 9999) ? [v[0], v[1]] : [0, 0];
}
export const same = (a: Stake, b: Stake): boolean => a.k === b.k && (a.k !== 'coins' || a.n === (b as { n: number }).n);

/** Puts two stakes together, first the one for seat 0. If either plays for fun, or they differ, it is for fun. */
export function agree(a: Stake, b: Stake): Deal {
  if (a.k === 'coins' && b.k === 'coins') return { k: 'coins', n: Math.min(a.n, b.n) };
  if ((a.k === 'wish' || a.k === 'dare') && b.k === a.k) return { k: a.k, t: [a.t, (b as { t: string }).t] };
  return FUN;
}
/** The deal the host sent has to be the one this person said yes to, or the game is for fun. */
export function honest(deal: Deal, seat: 0 | 1, mine: Stake, theirs: Stake): Deal {
  const want = seat === 0 ? agree(mine, theirs) : agree(theirs, mine);
  if (deal.k === 'coins' && want.k === 'coins') return { k: 'coins', n: Math.min(deal.n, want.n) };
  if ((deal.k === 'wish' || deal.k === 'dare') && want.k === deal.k) return want;
  return FUN;
}

const coinWord = (n: number) => `${n.toLocaleString('en-IN')} coins`;
/** "for 100 coins", "for a wish", or nothing. */
export const forWhat = (s: Stake | Deal): string => (s.k === 'coins' ? `for ${coinWord(s.n)}` : s.k === 'fun' ? '' : `for a ${s.k}`);
export { coinWord };

// ---------- Kept on this device ----------
function load<T>(key: string, or: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? or;
  } catch {
    return or;
  }
}
function save(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // Storage is full or blocked: the score lives only as long as this page.
  }
}

export function coins(): number {
  const n = load<unknown>('pool-coins', FIRST_COINS);
  return isCount(n, COINS_MAX) ? n : FIRST_COINS;
}
export function addCoins(by: number): number {
  const n = Math.max(0, Math.min(COINS_MAX, coins() + by));
  save('pool-coins', n);
  return n;
}
/** Too poor for the smallest bet: a few more, on the house. Says whether it happened. */
export function topUp(): boolean {
  if (coins() >= COIN_STEPS[0]) return false;
  addCoins(MORE_COINS);
  return true;
}

interface Rec {
  me: number;
  them: number;
  at: number;
}
/** Games won between you and one person, by their id (it stays the same on their device). */
export function record(id: string): { me: number; them: number } {
  const r = load<Record<string, Rec>>('pool-record', {})[id];
  return r && isCount(r.me, 9999) && isCount(r.them, 9999) ? { me: r.me, them: r.them } : { me: 0, them: 0 };
}
export function saveRecord(id: string, me: number, them: number): void {
  const all = load<Record<string, Rec>>('pool-record', {});
  all[id] = { me, them, at: Date.now() };
  // Only the 60 people played last, so this never grows without end.
  const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at);
  save('pool-record', Object.fromEntries(keep.slice(0, 60)));
}

export interface Owed {
  id: string;
  k: 'wish' | 'dare';
  /** What was asked for; empty until the winner says it. Wishes stay empty (some older ones still have words). */
  t: string;
  /** The other person. */
  who: string;
  name: string;
  /** True when you lost and owe it to them. */
  mine: boolean;
  done?: boolean;
  at: number;
}
const isOwed = (o: Owed): boolean => !!o && typeof o.id === 'string' && (o.k === 'wish' || o.k === 'dare') && typeof o.who === 'string';
export function owed(): Owed[] {
  const list = load<Owed[]>('pool-owed', []);
  return Array.isArray(list) ? list.filter(isOwed) : [];
}
/** How many wishes are open between me and this person: the ones I owe (mine), or the ones owed to me. */
export const wishes = (who: string, mine: boolean): number => owed().filter((o) => o.k === 'wish' && !o.t && !o.done && o.who === who && o.mine === mine).length;
export function owe(o: Owed): void {
  const list = owed().filter((x) => x.id !== o.id);
  list.push(o);
  // Open ones are never dropped; of the finished ones the last 30 stay, so the other device can still be told.
  const done = list.filter((x) => x.done).slice(-30);
  save('pool-owed', list.filter((x) => !x.done || done.includes(x)));
}
/** Changes one of the debts between you and this person. Returns it when something changed. */
export function changeOwed(id: string, who: string, to: { t?: string; done?: boolean }): Owed | null {
  const o = owed().find((x) => x.id === id && x.who === who);
  if (!o || o.done || (to.t !== undefined && o.t) || (to.t === '' && !to.done)) return null;
  const next = { ...o, ...to };
  owe(next);
  return next;
}
