// What the deck games share. Everyone with the page open sits at one table; turns go round in the same order on every
// screen. Every change carries a number, and the highest number wins, so two taps at once settle the same everywhere.
import { $, load, save } from './gamekit';
import type { GameLink } from './gamelink';
import { dropped, type MeForm } from './deck-me';
import type { CareWords } from './deck-safe';
import type { Roles } from './deck-roles';

export interface Heat {
  id: string;
  name: string;
}
export interface DeckGame {
  id: string;
  type: 'cards' | 'dice' | 'wheel' | 'match' | 'likely' | 'pact' | 'lead' | 'rows' | 'days' | 'flow';
  title: string;
  tag: string;
  text: string;
  colors: [string, string];
  how: { goal: string; steps: string[] };
  heats?: Heat[];
  start?: string;
  modes?: { id: string; name: string; one?: boolean; ask?: string[] | 'either'; hint?: string; do?: { you: string; them: string } }[];
  cards?: Record<string, Record<string, string[]>>;
  faces?: string[];
  dice?: Record<string, string[][]>;
  reroll?: boolean;
  wheel?: Record<string, string[]>;
  sets?: { id: string; name: string; items: string[] }[];
  note?: string;
  qs?: Record<string, string[]>;
  /** Cards for people who are not in one room: done on camera or by voice. */
  far?: Partial<DeckGame>;
  /** A sheet: answers are kept on this device, and what not everyone wanted is left out of the other games. Item to pattern. */
  tags?: Record<string, string>;
  words?: Record<string, string>;
  /** Cards that name two parts: the table asks who is who first. */
  roles?: Roles;
  /** A round is won at this many points; the winner picks one of three prizes. */
  goal?: number;
  prizes?: string[];
  /** Dice: which places go with which action (patterns), and lines that never go together. */
  pairs?: Record<string, string>;
  clash?: string[];
  /** Kinds of card, or slices of a wheel, that are a treat: nothing to chicken out of. */
  treats?: string[];
}
export interface Deck {
  v: number;
  filter: string;
  confirm: string;
  on: string;
  off: string;
  hide: string;
  looks?: string[];
  sketch: { id: string; name: string; words: string[] }[];
  /** Words for Slow and Stop, the form about you, and the sheet game to fill in before the others open. */
  care?: CareWords;
  me?: MeForm;
  sheet?: { id: string; text: string; go: string; steps?: string[]; next?: { id: string; why: string }[]; nextTitle?: string };
  /** Words for the switch that lets a game play itself. */
  auto?: { on: string; hint: string; stay: string; read: string; pace?: number };
  games: DeckGame[];
}
export interface Base {
  seq: number;
  by: string;
  turn: string;
}
export interface Table<T extends Base> {
  link: GameLink;
  me: string;
  readonly table: T;
  players(): string[];
  whose(): string;
  mine(): boolean;
  next(): string;
  nameOf(id: string): string;
  share(change: Partial<T>): void;
  send(d: unknown, to?: string): void;
}
interface Options<T extends Base> {
  start: Omit<T, 'seq' | 'by' | 'turn'>;
  valid: (t: Record<string, unknown>) => boolean;
  /** Draws the table. was is the table before this change, null on the first draw. */
  show: (g: Table<T>, was: T | null) => void;
  hear?: (g: Table<T>, m: Record<string, unknown>, from: string) => void;
}
const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

export function sitDown<T extends Base>(link: GameLink, o: Options<T>): Table<T> {
  const me = link.self.id;
  const seats = new Set<string>([me]);
  let table = { ...o.start, seq: 0, by: '', turn: '' } as T;
  const players = () => [...seats].filter((id) => id === me || link.mates.some((m) => m.id === id)).sort();
  const whose = () => (players().includes(table.turn) ? table.turn : (players()[0] ?? me));
  const g: Table<T> = {
    link,
    me,
    get table() {
      return table;
    },
    players,
    whose,
    mine: () => whose() === me,
    next() {
      const p = players();
      return p[(p.indexOf(whose()) + 1) % p.length] ?? me;
    },
    nameOf: (id) => (id === me ? 'You' : link.nameOf(id)),
    share(change) {
      const was = table;
      table = { ...table, ...change, seq: table.seq + 1, by: me };
      link.send({ t: 'table', table });
      o.show(g, was);
    },
    send: (d, to) => link.send(d, to),
  };
  link.onMessage((raw, from) => {
    const m = raw as Record<string, unknown> | null;
    if (!m || typeof m !== 'object') return;
    seats.add(from);
    if (m.t === 'hi') link.send({ t: 'table', table }, from);
    const t = m.table as Record<string, unknown> | undefined;
    if ((m.t === 'table' || m.t === 'hi') && t && typeof t === 'object' && whole(t.seq) && typeof t.by === 'string' && typeof t.turn === 'string' && o.valid(t)) {
      if (t.seq > table.seq || (t.seq === table.seq && t.by > table.by)) {
        const was = table;
        table = t as unknown as T;
        o.show(g, was);
        return;
      }
    } else if (m.t !== 'hi' && m.t !== 'table') o.hear?.(g, m, from);
    o.show(g, table);
  });
  link.onMates(() => o.show(g, table));
  link.send({ t: 'hi', table });
  o.show(g, null);
  (window as unknown as { opiGame: unknown }).opiGame = { room: () => link, state: () => ({ open: !$('table').hidden, table, seats: players(), turn: whose() }) };
  return g;
}
export function turnLine<T extends Base>(g: Table<T>): void {
  $('turn').textContent = g.players().length > 1 ? (g.mine() ? 'Your turn' : `${g.nameOf(g.whose())}'s turn`) : '';
}
/** A random whole number below n, from the crypto source so no one can guess the next one. */
export const pick = (n: number): number => (n > 0 ? crypto.getRandomValues(new Uint32Array(1))[0] % n : 0);
/** Cards already shown at this table, kept in the table itself, so nobody sees a repeat until a pile is used up. */
export const isSeen = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 4000 && v.every((s) => typeof s === 'string' && s.length < 80);
/** An unseen card of a pile of n, and the seen list with it added. A used-up pile starts again, without the last card. */
export function unseen(seen: string[], tag: string, n: number, ok: (i: number) => boolean = () => true): { i: number; seen: string[] } {
  const every = [...Array(Math.max(0, n)).keys()];
  const fit = every.filter(ok);
  const all = fit.length ? fit : every;
  const had = seen.filter((s) => s.startsWith(`${tag}:`));
  let rest = seen;
  let left = all.filter((i) => !had.includes(`${tag}:${i}`));
  if (!left.length) {
    const last = had.at(-1);
    rest = seen.filter((s) => !s.startsWith(`${tag}:`));
    left = all.filter((i) => `${tag}:${i}` !== last);
    if (!left.length) left = all;
  }
  const i = left[pick(left.length)] ?? 0;
  return { i, seen: [...rest, `${tag}:${i}`] };
}
/** What the sheet left out, as patterns: a card that matches one is not dealt. Kept on this device. */
export function sheetOut(): RegExp[] {
  const s = load<{ no?: unknown } | null>('deck-agreed', null);
  if (!s || !Array.isArray(s.no)) return [];
  return s.no
    .filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length < 200)
    .flatMap((x) => {
      try {
        return [new RegExp(x, 'i')];
      } catch {
        return [];
      }
    });
}
export const fits = (text: string | undefined, out: RegExp[]): boolean => !dropped(text) && !out.some((r) => r.test(text ?? ''));
/** The heat buttons: set from the deck, pressed for the table's heat, only for whoever has the turn. */
export function heatButtons<T extends Base>(g: Table<T>, heat: string): void {
  for (const b of $('heat').querySelectorAll<HTMLButtonElement>('button')) {
    b.setAttribute('aria-pressed', String(b.dataset.heat === heat));
    b.disabled = !g.mine();
  }
  // A few cards at one level: the next one glows, so a night does not stay where it started
  const t = g.table as Base & { seen?: string[]; far?: boolean };
  const n = (t.seen ?? []).filter((s) => s.includes(`${heat}:${t.far}`)).length;
  const on = $('heat').querySelector<HTMLElement>('[aria-pressed="true"]');
  for (const b of $('heat').querySelectorAll('button')) b.classList.toggle('nudge', n >= 6 && b === on?.nextElementSibling);
}
/** Opens another deck game in this frame. */
export const openGame = (id: string): void => window.parent.postMessage({ opi: 'game-open', game: `deck.html#${id}` }, location.origin);
/** The Long distance / Next to me switch: anyone at the table can flip it, and it starts the card or round over. */
export function farButtons(far: boolean): void {
  for (const b of document.getElementById('far')?.querySelectorAll<HTMLButtonElement>('button') ?? []) b.setAttribute('aria-pressed', String((b.dataset.far === '1') === far));
}
export function onFar<T extends Base & { far: boolean }>(g: Table<T>, reset: Partial<T> | (() => Partial<T>)): void {
  document.getElementById('far')?.addEventListener('click', (e) => {
    const v = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.far;
    if (v === undefined || (v === '1') === g.table.far) return;
    save('deck-far', v === '1');
    g.share({ ...(typeof reset === 'function' ? reset() : reset), far: v === '1' });
  });
}
export const heatName = (game: DeckGame, id: string): string => game.heats?.find((h) => h.id === id)?.name ?? '';
