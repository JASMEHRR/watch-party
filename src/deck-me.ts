// Who you are at the deck's tables: asked once, kept on this device, changed any time from the bar. The words all come
// from the deck. Also what each of you ticked on the "have" list, and which cards you liked.
import { load, save } from './gamekit';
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
  who: { label: string; items: string[] };
  side: { label: string; items: { id: string; name: string }[] };
  up: { label: string; items: string[] };
  down: { label: string; items: string[] };
  have: { label: string; items: string[] };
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

/** The first choice means the name they use in the call, kept as nothing. */
const plainName = (v: unknown, items: string[]): string => (v === items[0] ? '' : String(v ?? ''));

/** Shows the form; resolves once it is saved. */
export function askMe(f: MeForm): Promise<Me> {
  return new Promise((done) => {
    const was = myself();
    const form = document.createElement('form');
    form.className = 'me';
    form.id = 'me';
    form.append(Object.assign(document.createElement('h2'), { textContent: f.title }), Object.assign(document.createElement('p'), { className: 'said', textContent: f.text }));
    const group = (label: string, name: string, type: 'radio' | 'checkbox', items: { id: string; name: string }[], on: string[]) => {
      const set = document.createElement('fieldset');
      set.append(Object.assign(document.createElement('legend'), { textContent: label }));
      for (const it of items) {
        const l = document.createElement('label');
        const i = Object.assign(document.createElement('input'), { type, name, value: it.id, checked: on.includes(it.id), required: type === 'radio' });
        l.append(i, Object.assign(document.createElement('span'), { textContent: it.name }));
        set.append(l);
      }
      form.append(set);
    };
    const plain = (xs: string[]) => xs.map((x) => ({ id: x, name: x }));
    group(f.who.label, 'who', 'radio', plain(f.who.items), [was?.who ?? '']);
    group(f.side.label, 'side', 'radio', f.side.items, [was?.side ?? '']);
    group(f.up.label, 'up', 'radio', plain(f.up.items), [was?.up || f.up.items[0]]);
    group(f.down.label, 'down', 'radio', plain(f.down.items), [was?.down || f.down.items[0]]);
    group(f.have.label, 'have', 'checkbox', plain(f.have.items), was?.have ?? []);
    form.append(Object.assign(document.createElement('button'), { type: 'submit', className: 'go', textContent: f.save }));
    const wipe = Object.assign(document.createElement('button'), { type: 'button', className: 'skip', textContent: f.forget });
    wipe.addEventListener('click', () => {
      // Everything the deck keeps on this device: answers, points, promises, likes and this form
      for (const k of Object.keys(localStorage)) if (k.startsWith('deck-')) localStorage.removeItem(k);
      location.reload();
    });
    form.append(wipe);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const d = new FormData(form);
      const me: Me = { who: String(d.get('who') ?? ''), side: String(d.get('side') ?? ''), up: plainName(d.get('up'), f.up.items), down: plainName(d.get('down'), f.down.items), have: d.getAll('have').map(String) };
      save(KEY, me);
      form.remove();
      done(me);
    });
    document.body.append(form);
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
