// Who you are at the deck's tables: asked once, kept on this device, changed any time from the bar. The words all come
// from the deck. Also what each of you ticked on the "have" list, and which cards you liked.
import { load, save } from './gamekit';
import { choices, steps, type Page, type Steps, type StepWords } from './deck-steps';
import type { GameLink } from './gamelink';

export interface Me {
  who: string;
  side: string;
  up: string;
  down: string;
  have: string[];
}
export interface MeForm {
  title: string;
  text: string;
  save: string;
  edit: string;
  forget: string;
  /** Asked before everything is wiped. */
  sure?: string;
  nothing?: string;
  steps?: StepWords;
  /** Which names to offer first, by the first answer. */
  names?: Record<string, string[]>;
  who: { label: string; why?: string; items: string[] };
  side: { label: string; why?: string; items: { id: string; name: string; small?: string }[] };
  up: { label: string; why?: string; items: string[] };
  down: { label: string; why?: string; items: string[] };
  have: { label: string; why?: string; items: string[] };
}
const KEY = 'deck-me';
const word = (v: unknown): string => (typeof v === 'string' ? v.trim().slice(0, 40) : '');
const clean = (v: unknown): Me | null => {
  const m = v as Partial<Me> | null;
  if (!m || typeof m !== 'object' || !word(m.side)) return null;
  return { who: word(m.who), side: word(m.side), up: word(m.up), down: word(m.down), have: Array.isArray(m.have) ? m.have.map(word).filter(Boolean).slice(0, 60) : [] };
};
export const myself = (): Me | null => clean(load<unknown>(KEY, null));
const others = new Map<string, Me>();
export const themNow = (id: string): Me | null => others.get(id) ?? null;
const changed: (() => void)[] = [];
export const onPeople = (fn: () => void): void => void changed.push(fn);
export function swapMe(link: GameLink): void {
  const tell = (to?: string) => {
    const me = myself();
    if (me) link.send({ t: 'me', me }, to);
  };
  link.onMessage((raw, from) => {
    const m = raw as { t?: unknown; me?: unknown } | null;
    if (m?.t === 'hi') tell(from);
    if (m?.t !== 'me') return;
    const them = clean(m.me);
    if (!them) return;
    const first = !others.has(from);
    others.set(from, them);
    if (first) tell(from);
    for (const fn of changed) fn();
  });
  tell();
}

/** The form, one question at a time; resolves once it is saved. Opened again, it starts at the overview. */
export function askMe(f: MeForm): Promise<Me> {
  return new Promise((done) => {
    const was = myself();
    const me: Me = was ? { ...was, have: [...was.have] } : { who: '', side: '', up: '', down: '', have: [] };
    const root = document.createElement('section');
    root.className = 'me steps';
    root.id = 'me';
    document.body.append(root);
    const plain = (xs: string[]) => xs.map((x) => ({ id: x, name: x }));
    /** Names that go with their first answer come first; every name stays on the list. */
    const order = (xs: string[]) => {
      const first = f.names?.[me.who] ?? [];
      return plain([xs[0], ...xs.slice(1).filter((x) => first.includes(x)), ...xs.slice(1).filter((x) => !first.includes(x))]);
    };
    const name = (key: 'up' | 'down') => {
      const g = f[key];
      return { title: g.label, why: g.why, body: () => choices(order(g.items), [me[key] || g.items[0]], false, ([x]) => (me[key] = x === g.items[0] ? '' : x)) };
    };
    let back = !!was;
    /** One tap answers a question with one answer, and moves on. */
    const tap = (set: (x: string) => void) => ([x]: string[]) => {
      set(x);
      window.setTimeout(() => (back ? s.to(pages().length - 1) : s.go(1)), 180);
    };
    const pages = (): Page[] => [
      { title: f.who.label, why: f.who.why, ok: () => !!me.who, body: () => choices(plain(f.who.items), [me.who], false, tap((x) => (me.who = x))) },
      { title: f.side.label, why: f.side.why, ok: () => !!me.side, body: () => choices(f.side.items, [me.side], false, tap((x) => (me.side = x))) },
      ...(me.side !== 'down' ? [name('up')] : []),
      ...(me.side !== 'up' ? [name('down')] : []),
      { title: f.have.label, why: f.have.why, body: () => choices(plain(f.have.items), me.have, true, (on) => (me.have = on)) },
      { title: f.title, why: f.text, next: f.save, body: overview },
    ];
    function overview(): HTMLElement {
      back = true;
      const box = document.createElement('div');
      box.className = 'steps-sum';
      const side = f.side.items.find((x) => x.id === me.side)?.name ?? '';
      const all = pages();
      const said = [me.who, side, ...(me.side !== 'down' ? [me.up || f.up.items[0]] : []), ...(me.side !== 'up' ? [me.down || f.down.items[0]] : []), me.have.join(', ') || (f.nothing ?? '')];
      said.forEach((text, i) => {
        const b = Object.assign(document.createElement('button'), { type: 'button' });
        b.append(Object.assign(document.createElement('small'), { textContent: all[i].title }), Object.assign(document.createElement('span'), { textContent: text }));
        b.addEventListener('click', () => s.to(i));
        box.append(b);
      });
      const wipe = Object.assign(document.createElement('button'), { type: 'button', className: 'wipe', textContent: f.forget });
      wipe.addEventListener('click', () => {
        if (f.sure && !confirm(f.sure)) return;
        // Everything the deck keeps on this device: answers, points, promises, likes and this form
        for (const k of Object.keys(localStorage)) if (k.startsWith('deck-')) localStorage.removeItem(k);
        location.reload();
      });
      if (was) box.append(wipe);
      return box;
    }
    const s: Steps = steps(root, f.steps ?? {}, pages, () => {
      if (!me.who || !me.side) return s.to(me.who ? 1 : 0);
      save(KEY, me);
      root.remove();
      done(me);
    }, was ? 99 : 0);
  });
}

// ---------- Liked, disliked and skipped cards ----------
const LIKES = 'deck-likes';
const short = (t: string): string => {
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
  return h.toString(36);
};
let likes: Record<string, number> = load<Record<string, number>>(LIKES, {});
/** +1 liked, -3 disliked, -1 for each skip. At -3 a card is not dealt here any more. */
export function rate(text: string, by: number): void {
  if (!text) return;
  const k = short(text);
  likes[k] = Math.max(-3, Math.min(3, (likes[k] ?? 0) + by));
  save(LIKES, likes);
}
export const dropped = (text: string | undefined): boolean => !!text && (likes[short(text)] ?? 0) <= -3;
export function clearRatings(): void {
  likes = {};
  save(LIKES, likes);
}
/** Two small buttons under a card. read gives the text showing now. */
export function rateBar(read: () => string): HTMLElement {
  const box = document.createElement('div');
  box.className = 'rate';
  for (const [by, label, d] of [
    [1, 'More like this', 'M7 11v9H4v-9zM7 11l4-8c1.5 0 2.5 1 2.5 2.5V9H19a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H7'],
    [-3, 'Never deal this again', 'M17 13V4h3v9zM17 13l-4 8c-1.5 0-2.5-1-2.5-2.5V15H5a2 2 0 0 1-2-2.3l1.2-7A2 2 0 0 1 6.2 4H17'],
  ] as const) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon';
    b.title = b.ariaLabel = label;
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
    b.addEventListener('click', () => {
      rate(read(), by);
      b.classList.add('done');
      window.setTimeout(() => b.classList.remove('done'), 900);
    });
    box.append(b);
  }
  return box;
}
