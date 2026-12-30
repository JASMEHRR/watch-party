// The running score of every game between you and each person (and the computer). The games write it, the games panel
// shows it. Kept on this device only.
import { cheer } from './cheer';

export type GamePage = 'play.html' | 'pool.html' | 'four.html' | 'memory.html' | 'race.html' | 'land.html' | 'worms.html' | 'chess.html' | 'sketch.html' | 'snakes.html' | 'flip.html' | 'boxes.html';
/** Won, lost, drawn. */
export type Score = [number, number, number];
export interface Rival {
  id: string;
  name: string;
  games: Map<string, Score>;
  /** Above zero: won this many in a row. Below: lost this many. */
  run: number;
  at: number;
}
export const COMPUTER = 'computer';
const KEY = 'opi-tally';
const POOL = 'pool-record';
const MOST = 60;

const count = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? Math.min(v, 9999) : 0);
function read(key: string): [string, Record<string, unknown>][] {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    return all && typeof all === 'object' ? Object.entries(all).filter((e): e is [string, Record<string, unknown>] => !!e[1] && typeof e[1] === 'object') : [];
  } catch {
    return [];
  }
}
function write(key: string, all: [string, unknown][]): void {
  try {
    localStorage.setItem(key, JSON.stringify(Object.fromEntries(all)));
  } catch {
    // Storage is full or blocked: the score lasts as long as this page.
  }
}

/** Everyone you have a score with, the one you played last first. */
export function rivals(): Rival[] {
  const all = new Map<string, Rival>();
  for (const [id, r] of read(KEY)) {
    const games = new Map<string, Score>();
    for (const [g, s] of Object.entries((r.games ?? {}) as Record<string, unknown>)) if (Array.isArray(s)) games.set(g, [count(s[0]), count(s[1]), count(s[2])]);
    all.set(id, { id, name: typeof r.name === 'string' ? r.name.slice(0, 40) : '', games, run: Number.isInteger(r.run) ? (r.run as number) : 0, at: Number(r.at) || 0 });
  }
  // Eight Ball against someone keeps its own score, which both sides agree on, so that one counts.
  for (const [id, p] of read(POOL)) {
    const r: Rival = all.get(id) ?? { id, name: '', games: new Map(), run: 0, at: Number(p.at) || 0 };
    r.games.set('pool.html', [count(p.me), count(p.them), 0]);
    all.set(id, r);
  }
  return [...all.values()].sort((a, b) => b.at - a.at);
}
function keep(all: Rival[]): void {
  write(
    KEY,
    all
      .sort((a, b) => b.at - a.at)
      .slice(0, MOST)
      .map((r) => [r.id, { name: r.name, games: Object.fromEntries(r.games), run: r.run, at: r.at }]),
  );
}
/** One finished game: 1 I won, -1 they won, 0 a draw. With undo, that game is taken back. */
export function record(game: GamePage, id: string, name: string, result: 1 | -1 | 0, undo = false): void {
  if (result === 1 && !undo) cheer();
  const all = rivals();
  let r = all.find((x) => x.id === id);
  if (!r) {
    if (undo) return;
    all.push((r = { id, name, games: new Map(), run: 0, at: 0 }));
  }
  if (name && name !== 'Someone') r.name = name;
  const s: Score = [...(r.games.get(game) ?? [0, 0, 0])];
  const i = result === 1 ? 0 : result === -1 ? 1 : 2;
  s[i] = Math.max(0, Math.min(9999, s[i] + (undo ? -1 : 1)));
  r.games.set(game, s);
  if (undo) r.run -= Math.sign(r.run) === result ? result : 0;
  else r.run = result === 0 ? 0 : Math.sign(r.run) === result ? r.run + result : result;
  r.at = Date.now();
  keep(all);
}
export const scoreWith = (game: GamePage, id: string): Score => rivals().find((r) => r.id === id)?.games.get(game) ?? [0, 0, 0];
/** Back to nothing against this person, in every game. */
export function forget(id: string): void {
  write(POOL, read(POOL).filter(([x]) => x !== id));
  keep(rivals().filter((r) => r.id !== id));
}
/** The score of all games together. */
export function total(r: Rival): Score {
  const t: Score = [0, 0, 0];
  for (const s of r.games.values()) s.forEach((n, i) => (t[i] += n));
  return t;
}
