// A deck page for the days between calls: daily habits (some only open after another), what they earn, what that buys,
// and things left for the other one to find when they come in first. Kept as a log on both devices and joined when
// both are at the table; what each has earned is worked out from the log, the same on both screens. Works alone too.
import { choices, steps, type Page, type Steps } from './deck-steps';
import { $, bad, clink, good, load, save } from './gamekit';
import type { DeckGame } from './deck-table';
import type { GameLink } from './gamelink';
import { isVoice, record, VOICE_MAX } from './deck-voice';

export interface Habit {
  id: string;
  slot: string;
  t: string;
  pay: number;
  proof: string;
  after?: string | null;
  /** Minutes of a timer that must have run first. */
  mins?: number;
  /** Counts only up to this set time. */
  by?: 'wake' | 'bed';
}
export interface Ware {
  id: string;
  kind: string;
  t: string;
  cost: number;
  /** Days in a row needed first. */
  need?: number | null;
}
export interface DaysGame extends DeckGame {
  habits: Habit[];
  shop: Ware[];
  slots: { id: string; name: string }[];
  kinds: { id: string; name: string }[];
  places: string[];
  ideas: string[];
  /** The habits lit for someone who has not picked yet. */
  easy?: string[];
  pay: { early: number; full: number; fullAt: number; week: number; streakAt: number; callMins: number; callCap: number };
  words: Record<string, string>;
}
interface Op {
  id: string;
  at: number;
  by: string;
  k: 'tick' | 'ok' | 'no' | 'buy' | 'given' | 'set' | 'left' | 'open' | 'did' | 'time';
  [f: string]: unknown;
}
const KEEP = 'deck-days';
const KINDS = ['tick', 'ok', 'no', 'buy', 'given', 'set', 'left', 'open', 'did', 'time'];
const MAX = 3000;
const newId = (): string => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
const text = (v: unknown, n: number): v is string => typeof v === 'string' && v.length <= n;
const isOp = (v: unknown): v is Op => {
  const o = v as Op;
  return !!o && typeof o === 'object' && text(o.id, 24) && /^[0-9a-f]+$/.test(o.id) && Number.isFinite(o.at) && text(o.by, 24) && KINDS.includes(o.k) && Object.entries(o).every(([f, x]) => (f === 'voice' ? isVoice(x) : x === null || typeof x === 'number' || typeof x === 'boolean' || text(x, 400)));
};
const dayOf = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const clockOf = (hm: string): string => new Date(`2026-01-01T${hm}`).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
const minsOf = (hm: string): number => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));

/** Minutes spent at any deck table with someone else, counted here and turned into pay on this page. */
export function countTime(link: GameLink): void {
  window.setInterval(() => {
    if (!link.mates.length || document.hidden) return;
    const day = dayOf(Date.now());
    const was = load<{ day: string; n: number } | null>('deck-mins', null);
    save('deck-mins', { day, n: (was?.day === day ? was.n : 0) + 1 });
  }, 60_000);
}
/** How many things wait to be opened on this device. */
export const waiting = (): number => {
  const me = load<string>('deck-id', '');
  const ops = load<{ ops?: Op[] } | null>(KEEP, null)?.ops ?? [];
  const opened = new Set(ops.filter((o) => o.k === 'open').map((o) => o.of));
  return ops.filter((o) => o.k === 'left' && o.by !== me && !opened.has(o.id)).length;
};

export function run(raw: DeckGame, link: GameLink, _far: boolean): void {
  const game = raw as DaysGame;
  const w = (k: string): string => game.words[k] ?? k;
  let me = load<string>('deck-id', '');
  if (!me) save('deck-id', (me = newId()));
  const kept = load<{ pid?: string; ops?: unknown[] } | null>(KEEP, null);
  let pid = text(kept?.pid, 24) ? kept!.pid! : '';
  let ops: Op[] = (kept?.ops ?? []).filter(isOp);
  let stranger = '';
  let tab = waiting() ? 'left' : 'today';
  let runs = load<Record<string, number>>('deck-runs', {});
  const box = $('days');
  const them = (): string => link.mates[0]?.name ?? w('them');

  const keep = (): void => save(KEEP, { pid, ops });
  /** Adds what is new. A voice note goes from the log once it was opened, on both sides. */
  function take(fresh: unknown[]): boolean {
    const known = new Set(ops.map((o) => o.id));
    const add = fresh.filter((o): o is Op => isOp(o) && !known.has(o.id));
    if (!add.length) return false;
    ops = [...ops, ...add].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(-MAX);
    const opened = new Set(ops.filter((o) => o.k === 'open').map((o) => o.of));
    ops = ops.map((o) => (o.voice && opened.has(o.id) ? { ...o, voice: null } : o));
    keep();
    return true;
  }
  function act(k: Op['k'], f: Record<string, unknown> = {}): void {
    if (!pid) pid = newId();
    const op = { id: newId(), at: Date.now(), by: me, k, ...f } as Op;
    if (!take([op])) return;
    link.send({ t: 'days', pid, ops: [op] });
    render();
  }
  const have = (to?: string) => link.send({ t: 'days-have', pid, ids: ops.map((o) => o.id) }, to);
  const gave = new Map<string, number>();
  link.onMessage((d, from) => {
    const m = d as { t?: unknown; pid?: unknown; ids?: unknown; ops?: unknown } | null;
    if (!m || !text(m.pid, 24)) return;
    if (m.t !== 'days-have' && m.t !== 'days') return;
    if (m.pid && pid && m.pid !== pid) {
      stranger = m.pid;
      return render();
    }
    if (m.pid && !pid) pid = m.pid;
    if (m.t === 'days' && Array.isArray(m.ops) && take(m.ops)) {
      clink(0.25);
      render();
    } else if (m.t === 'days-have' && Array.isArray(m.ids)) {
      const ids = new Set(m.ids);
      if (!pid && ops.length) pid = newId();
      for (const o of ops) if (!ids.has(o.id)) link.send({ t: 'days', pid, ops: [o] }, from);
      const mine = new Set(ops.map((o) => o.id));
      if ([...ids].some((x) => !mine.has(x as string)) && Date.now() - (gave.get(from) ?? 0) > 2000) {
        gave.set(from, Date.now());
        have(from);
      }
    }
  });
  link.onMates(() => {
    stranger = '';
    have();
    render();
  });

  // ---------- Worked out from the log ----------
  const habit = (id: unknown) => game.habits.find((h) => h.id === id);
  const setting = (k: 'wake' | 'bed', or: string): string => String(ops.filter((o) => o.k === 'set' && o.what === k && /^\d\d:\d\d$/.test(String(o.v))).at(-1)?.v ?? or);
  const wake = () => setting('wake', '07:30');
  const bed = () => setting('bed', '23:30');
  const judged = (id: string) => ops.find((o) => (o.k === 'ok' || o.k === 'no') && o.of === id && o.by !== ops.find((x) => x.id === id)?.by)?.k ?? null;
  /** A plain tick counts at once; anything with proof counts when the other one has seen it. */
  const counts = (o: Op) => judged(o.id) === 'ok' || (habit(o.h)?.proof === 'tick' && judged(o.id) !== 'no');
  function purse(who: string): { n: number; row: number } {
    const ticks = new Map<string, Op>();
    for (const o of ops) if (o.k === 'tick' && o.by === who && habit(o.h) && counts(o)) ticks.set(`${o.day}:${o.h}`, o);
    const days = new Map<string, number>();
    let n = 0;
    for (const o of ticks.values()) {
      n += habit(o.h)!.pay + (o.early ? game.pay.early : 0);
      days.set(String(o.day), (days.get(String(o.day)) ?? 0) + 1);
    }
    // A full day is all of a short list, though never fewer than three
    const full = who === me && own.length ? Math.min(game.pay.fullAt, Math.max(3, own.length)) : game.pay.fullAt;
    for (const k of days.values()) if (k >= full) n += game.pay.full;
    // Days in a row, up to today or yesterday; every seventh pays
    let row = 0;
    let last = '';
    for (const day of [...days].filter(([, k]) => k >= Math.min(game.pay.streakAt, full)).map(([d]) => d).sort()) {
      row = last && dayOf(new Date(`${last}T12:00`).getTime() + 86_400_000) === day ? row + 1 : 1;
      if (row % 7 === 0) n += game.pay.week;
      last = day;
    }
    if (last && last < dayOf(Date.now() - 86_400_000)) row = 0;
    const time = new Map<string, number>();
    for (const o of ops) if (o.k === 'time' && o.by === who && typeof o.n === 'number') time.set(String(o.day), Math.min(game.pay.callCap, Math.max(time.get(String(o.day)) ?? 0, o.n)));
    for (const k of time.values()) n += k;
    for (const o of ops) {
      if (o.k === 'did' && o.by === who && judged(o.id) !== 'no') n += 2;
      if (o.k === 'buy' && o.by === who) n -= game.shop.find((s) => s.id === o.ware)?.cost ?? 0;
    }
    return { n: Math.max(0, n), row };
  }

  // ---------- Drawing ----------
  const el = (tag: string, cls = '', t = ''): HTMLElement => Object.assign(document.createElement(tag), { className: cls, textContent: t });
  const btn = (t: string, on: () => void, cls = '', off = false): HTMLButtonElement => {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: cls, textContent: t, disabled: off });
    b.addEventListener('click', on);
    return b;
  };
  const line = (main: string, small: string, ...tools: (Node | null)[]) => {
    const li = el('li');
    const s = el('span', '', main);
    if (small) s.append(el('small', '', small));
    li.append(s, ...tools.filter((x): x is Node => !!x));
    return li;
  };
  const list = (title: string, items: HTMLElement[], none = '') => {
    const s = el('section', 'days-box');
    const ul = el('ul');
    ul.append(...(items.length ? items : [el('li', 'said', none)]));
    s.append(el('h3', '', title), ul);
    return s;
  };
  const places = (): HTMLSelectElement => {
    const s = document.createElement('select');
    s.ariaLabel = w('where');
    for (const p of game.places) s.append(new Option(p));
    s.value = load<string>('deck-place', game.places[0]);
    s.addEventListener('change', () => save('deck-place', s.value));
    return s;
  };

  // A short list of one's own: twenty habits on the first day is a wall, three is a start
  let own = (load<string[]>('deck-own', []) ?? []).filter((x) => !!habit(x));
  let picking: Steps | null = null;
  function choose(): HTMLElement {
    const root = el('section', 'steps days-box');
    root.id = 'days-pick';
    let on = own.length ? own : (game.easy ?? []);
    const at = { wake: wake(), bed: bed() };
    const mineAll = () => game.habits.filter((h) => on.includes(h.id));
    const pages = (): Page[] => [
      ...game.slots.map((slot) => ({
        title: slot.name,
        why: w(`pick-${slot.id}`),
        body: () => {
          const here = game.habits.filter((h) => h.slot === slot.id);
          return choices(here.map((h) => ({ id: h.id, name: h.t, small: `+${h.pay}` })), on.filter((x) => here.some((h) => h.id === x)), true, (now) => (on = [...on.filter((x) => !here.some((h) => h.id === x)), ...now]));
        },
      })),
      {
        title: w('times'),
        why: w('pick-times'),
        next: w('pick-go'),
        ok: () => mineAll().length > 0,
        body: () => {
          const box = el('div', 'pick-times');
          for (const k of ['wake', 'bed'] as const) {
            const l = el('label', '', w(k));
            const i = Object.assign(document.createElement('input'), { type: 'time', value: at[k] });
            i.addEventListener('change', () => /^\d\d:\d\d$/.test(i.value) && (at[k] = i.value));
            l.append(i);
            box.append(l);
          }
          box.append(el('p', 'said', mineAll().length ? w('pick-sum').replace('{n}', String(mineAll().length)).replace('{p}', String(mineAll().reduce((n, h) => n + h.pay, 0))) : w('pick-none')));
          return box;
        },
      },
    ];
    picking = steps(root, {}, pages, () => {
      own = mineAll().map((h) => h.id);
      save('deck-own', own);
      for (const k of ['wake', 'bed'] as const) if (at[k] !== (k === 'wake' ? wake() : bed())) act('set', { what: k, v: at[k] });
      picking = null;
      render();
    });
    return root;
  }
  function todayTab(): HTMLElement[] {
    if (!own.length) return [choose()];
    const now = Date.now();
    const day = dayOf(now);
    const mins = new Date().getHours() * 60 + new Date().getMinutes();
    const done = new Map(ops.filter((o) => o.k === 'tick' && o.by === me && o.day === day && judged(o.id) !== 'no').map((o) => [o.h, o]));
    const out = game.slots.map((slot) =>
      list(
        slot.name,
        game.habits
          .filter((h) => h.slot === slot.id && own.includes(h.id))
          .map((h) => {
            const o = done.get(h.id);
            const pay = `+${h.pay}`;
            if (o) return Object.assign(line(h.t, counts(o) ? pay : w('waits').replace('{n}', them()), el('b', 'yes', '✓')), { className: 'done' });
            const after = h.after && own.includes(h.after) && !done.has(h.after) ? habit(h.after) : null;
            if (after) return Object.assign(line(h.t, `${w('after')} ${after.t}`), { className: 'shut' });
            // Up and in bed: from three hours before the set time until half an hour after
            const set = h.by ? minsOf(h.by === 'wake' ? wake() : bed()) : 0;
            const by = h.by ? clockOf(h.by === 'wake' ? wake() : bed()) : '';
            const since = (mins - set + 180 + 1440) % 1440;
            if (h.by && since > 210) return Object.assign(line(h.t, `${by} · ${w('window')}`), { className: 'shut' });
            const start = runs[h.id];
            const left = h.mins && start ? Math.ceil((start + h.mins * 60_000 - now) / 60_000) : 0;
            if (h.mins && (!start || now - start > 12 * 3_600_000))
              return line(h.t, `${h.mins} ${w('min')} · ${pay}`, btn(w('start'), () => {
                save('deck-runs', (runs = { ...runs, [h.id]: Date.now() }));
                render();
              }));
            if (left > 0) return line(h.t, `${left} ${w('minleft')}`, btn(w('cancel'), () => {
              delete runs[h.id];
              save('deck-runs', runs);
              render();
            }));
            const where = h.proof === 'tick' || h.proof === 'timer' ? null : places();
            return line(h.t, [by, where ? w(`proof-${h.proof}`) : '', pay].filter(Boolean).join(' · '), where, btn(w('did'), () => {
              delete runs[h.id];
              save('deck-runs', runs);
              good();
              act('tick', { h: h.id, day, where: where?.value ?? null, early: h.by === 'wake' && since <= 150 });
            }, 'go'));
          }),
      ),
    );
    const times = el('section', 'days-box times');
    times.append(el('h3', '', w('times')));
    for (const [k, v] of [['wake', wake()], ['bed', bed()]] as const) {
      const l = el('label', '', w(k));
      const i = Object.assign(document.createElement('input'), { type: 'time', value: v });
      i.addEventListener('change', () => /^\d\d:\d\d$/.test(i.value) && act('set', { what: k, v: i.value }));
      l.append(i);
      times.append(l);
    }
    times.append(btn(w('change'), () => {
      own = [];
      render();
    }));
    return [...out.filter((x) => x.querySelector('li:not(.said)')), times];
  }
  function seenTab(): HTMLElement[] {
    const wait = ops.filter((o) => (o.k === 'tick' || o.k === 'did') && o.by !== me && !judged(o.id) && (o.k === 'did' || habit(o.h)?.proof !== 'tick')).slice(-40);
    const owed = ops.filter((o) => o.k === 'buy' && !ops.some((x) => x.k === 'given' && x.of === o.id));
    const name = (o: Op) => (o.k === 'tick' ? (habit(o.h)?.t ?? '') : String(ops.find((x) => x.id === o.of)?.text ?? w('task')));
    const ware = (o: Op) => game.shop.find((s) => s.id === o.ware)?.t ?? '';
    return [
      list(w('check'), wait.map((o) => line(name(o), [String(o.day ?? ''), o.where ? `${w('sent')} ${o.where}` : ''].filter(Boolean).join(' · '), btn(w('ok'), () => act('ok', { of: o.id }), 'go'), btn(w('no'), () => act('no', { of: o.id })))), w('nocheck')),
      list(w('owe'), owed.filter((o) => o.by !== me).map((o) => line(ware(o), '', btn(w('given'), () => act('given', { of: o.id }), 'go'))), w('noowe')),
      list(w('mine'), owed.filter((o) => o.by === me).map((o) => line(ware(o), '')), w('nomine')),
    ];
  }
  function shopTab(): HTMLElement[] {
    const p = purse(me);
    return game.kinds.map((k) =>
      list(k.name, game.shop.filter((s) => s.kind === k.id).map((s) => {
        const short = !!s.need && p.row < s.need;
        return line(s.t, short ? w('needrow').replace('{n}', String(s.need)) : '', btn(`${s.cost}`, () => {
          clink(0.4);
          act('buy', { ware: s.id });
        }, 'price', short || p.n < s.cost));
      })),
    );
  }
  let rec: { stop: () => void } | null = null;
  function leftTab(): HTMLElement[] {
    const opened = new Set(ops.filter((o) => o.k === 'open').map((o) => o.of));
    const did = new Set(ops.filter((o) => o.k === 'did').map((o) => o.of));
    const forMe = ops.filter((o) => o.k === 'left' && o.by !== me);
    const items = forMe.filter((o) => !opened.has(o.id)).map((o) => {
      const at = Number(o.from) || 0;
      if (at > Date.now()) return Object.assign(line(w('sealed'), new Date(at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit', hour12: true })), { className: 'shut' });
      if (o.voice) {
        const a = Object.assign(document.createElement('audio'), { src: String(o.voice), controls: true });
        a.addEventListener('ended', () => act('open', { of: o.id }));
        return line(w('voice'), w('once'), a);
      }
      return line(w(o.task ? 'task' : 'note'), '', btn(w('open'), () => act('open', { of: o.id }), 'go'));
    });
    const tasks = forMe.filter((o) => opened.has(o.id) && !o.voice && o.text && (o.task ? !did.has(o.id) : Date.now() - (ops.find((x) => x.k === 'open' && x.of === o.id)?.at ?? 0) < 86_400_000)).map((o) => {
      if (!o.task) return line(String(o.text), '');
      const where = places();
      return line(String(o.text), w('proofhow'), where, btn(w('did'), () => {
        good();
        act('did', { of: o.id, where: where.value, day: dayOf(Date.now()) });
      }, 'go'));
    });
    // Leaving something
    const form = el('form', 'days-box leave') as HTMLFormElement;
    form.id = 'leave';
    const t = Object.assign(document.createElement('textarea'), { maxLength: 380, rows: 3, placeholder: w('write'), ariaLabel: w('write'), value: draft });
    t.addEventListener('input', () => (draft = t.value));
    const idea = btn(w('idea'), () => {
      draft = t.value = game.ideas[(ideaAt = (ideaAt + 1) % game.ideas.length)];
    });
    const when = document.createElement('select');
    when.ariaLabel = w('when');
    when.append(new Option(w('now'), 'now'), new Option(w('tonight'), 'tonight'), new Option(w('morning'), 'morning'));
    const from = (): number => {
      const d = new Date();
      if (when.value === 'tonight') d.setHours(21, 0, 0, 0);
      else if (when.value === 'morning') {
        d.setDate(d.getDate() + 1);
        d.setHours(8, 0, 0, 0);
      } else return 0;
      return d.getTime();
    };
    const send = (task: boolean) => {
      if (!t.value.trim()) return;
      const x = t.value.trim();
      draft = '';
      act('left', { text: x, task, from: from() });
    };
    const mic = btn(rec ? w('stoprec') : `${w('rec')} (${VOICE_MAX} s)`, async () => {
      if (rec) return rec.stop();
      try {
        const start = from();
        const r = await record();
        rec = r;
        render();
        const note = await r.note;
        rec = null;
        if (note && isVoice(note)) act('left', { voice: note, task: false, from: start });
        else {
          render();
          $('days-say').textContent = w('empty');
        }
      } catch {
        rec = null;
        bad();
        render();
        $('days-say').textContent = w('nomic');
      }
    }, rec ? 'go' : '');
    const foot = el('div', 'modes');
    foot.append(btn(w('leavetask'), () => send(true), 'go'), btn(w('leavenote'), () => send(false)), mic, idea, when);
    form.append(el('h3', '', w('leave').replace('{n}', them())), t, foot, el('p', 'said', w('travel')));
    form.addEventListener('submit', (e) => e.preventDefault());
    const sent = ops.filter((o) => o.k === 'left' && o.by === me).slice(-12).reverse().map((o) => line(o.voice || o.voice === null ? w('voice') : String(o.text), did.has(o.id) ? w('isdone') : opened.has(o.id) ? w('isopen') : w('iswaiting')));
    return [list(w('foryou'), [...items, ...tasks], w('nothing')), form, ...(sent.length ? [list(w('yousent'), sent)] : [])];
  }
  let draft = '';
  let ideaAt = -1;

  function render(): void {
    const busy = document.activeElement;
    const typing = busy instanceof HTMLTextAreaElement ? [busy.selectionStart, busy.selectionEnd] : null;
    if (box.querySelector('audio') && [...box.querySelectorAll('audio')].some((a) => !a.paused)) return; // never over a note that is playing
    if (picking && tab === 'today' && box.querySelector('#days-pick')) return; // never under someone's fingers
    picking = null;
    const p = purse(me);
    $('turn').textContent = `${p.n} ${w('coins')} · ${p.row} ${w('row')}`;
    const tabs = el('div', 'heat');
    tabs.setAttribute('role', 'group');
    tabs.id = 'days-tabs';
    const need = { today: 0, left: waitingNow(), seen: ops.filter((o) => (o.k === 'tick' || o.k === 'did') && o.by !== me && !judged(o.id) && (o.k === 'did' || habit(o.h)?.proof !== 'tick')).length, shop: 0 };
    for (const k of ['today', 'left', 'seen', 'shop'] as const) {
      const b = btn(need[k] ? `${w(`tab-${k}`)} (${need[k]})` : w(`tab-${k}`), () => {
        tab = k;
        render();
      });
      b.dataset.tab = k;
      b.setAttribute('aria-pressed', String(tab === k));
      tabs.append(b);
    }
    const say = Object.assign(el('p', 'said', ''), { id: 'days-say' });
    const kids: HTMLElement[] = [tabs, say];
    if (stranger) {
      const s = el('section', 'days-box');
      const theirs = stranger;
      s.append(el('p', '', w('other')), btn(w('join'), () => {
        ops = [];
        pid = theirs;
        stranger = '';
        keep();
        have();
        render();
      }));
      kids.push(s);
    }
    kids.push(...(tab === 'today' ? todayTab() : tab === 'left' ? leftTab() : tab === 'seen' ? seenTab() : shopTab()));
    box.replaceChildren(...kids);
    if (typing) {
      const t = box.querySelector('textarea');
      t?.focus();
      t?.setSelectionRange(typing[0], typing[1]);
    }
  }
  const waitingNow = (): number => waiting();
  // Time together since this page last looked
  function payTime(): void {
    const m = load<{ day: string; n: number } | null>('deck-mins', null);
    const n = m ? Math.min(game.pay.callCap, Math.floor(m.n / game.pay.callMins)) : 0;
    if (m && n && !ops.some((o) => o.k === 'time' && o.by === me && o.day === m.day && Number(o.n) >= n)) act('time', { day: m.day, n });
  }
  payTime();
  have();
  render();
  window.setInterval(() => {
    payTime();
    if (tab === 'today' && !(document.activeElement instanceof HTMLInputElement) && !(document.activeElement instanceof HTMLSelectElement)) render();
  }, 30_000);
  (window as unknown as { opiGame: unknown }).opiGame = { room: () => link, state: () => ({ open: true, ops, purse: purse(me) }) };
}
