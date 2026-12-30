// A deck pact: one person leads, the other follows, every day, together or apart.
// Everything that happens is one entry in a log, kept on each device. When both are in a room the two logs are joined
// (nothing is ever lost, and two people changing things at once both count), and every screen works the pact out from
// the log the same way: tasks, misses, what is owed, points, streaks, the journal. Every word comes from the deck.
import { likesToLead } from './deck-roles';
import { $, clink, knock, load, save } from './gamekit';
import type { DeckGame } from './deck-table';
import type { GameLink } from './gamelink';

type ListKind = 'rules' | 'tasks' | 'rewards' | 'owe';
const LISTS: ListKind[] = ['rules', 'tasks', 'rewards', 'owe'];
interface Item {
  id: string;
  text: string;
  pts?: number;
}
/** One thing that happened. at is when (ms), by is the name of who did it. */
interface Op {
  id: string;
  at: number;
  by: string;
  k: string;
  [field: string]: unknown;
}
interface Log {
  pid: string;
  ops: Op[];
}
type St = 'wait' | 'ok' | 'no';
interface Done {
  id: string;
  task: string;
  day: string;
  note: string;
  st: St;
  why: string;
}
interface Owed {
  id: string;
  text: string;
  why: string;
  day: string;
  st: 'open' | 'wait' | 'done' | 'gone';
  note: string;
}
interface Ask {
  id: string;
  reward: string;
  day: string;
  st: St;
}
interface Slip {
  id: string;
  rule: string;
  note: string;
  day: string;
  st: 'wait' | 'set';
}
export interface Pact {
  pid: string;
  start: string;
  lead: string;
  sub: string;
  titleLead: string;
  titleSub: string;
  safe: string;
  auto: boolean;
  tz: number | null;
  lists: Record<ListKind, Item[]>;
  added: Record<string, string>;
  done: Done[];
  owed: Owed[];
  asks: Ask[];
  slips: Slip[];
  checks: Record<string, { am?: number; pm?: number }>;
  journal: Record<string, { text: string; reply: string }>;
  timer: { label: string; secs: number; at: number } | null;
  red: { by: string; at: number } | null;
  pts: number;
  earned: number;
  /** Plain lines of what happened, newest last. */
  story: { at: number; text: string }[];
}
const KEEP = 'deck-pact-log';
const MAX_OPS = 6000;
const str = (v: unknown, n: number): v is string => typeof v === 'string' && v.length <= n;
const int = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v);
const opt = (ok: (v: unknown) => boolean) => (v: unknown): boolean => v === undefined || ok(v);
const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(36).padStart(2, '0')).join('');
/** The fields each kind of entry may carry, and how to check them. */
const SHAPES: Record<string, Record<string, (v: unknown) => boolean>> = {
  setup: { lead: opt((v) => str(v, 60)), sub: opt((v) => str(v, 60)), titleLead: opt((v) => str(v, 40)), titleSub: opt((v) => str(v, 40)), safe: opt((v) => str(v, 60)), auto: opt((v) => typeof v === 'boolean') },
  swap: {},
  reset: {},
  tz: { mins: (v) => int(v, -900, 900) },
  add: { l: (v) => LISTS.includes(v as ListKind), text: (v) => str(v, 300) && (v as string).trim().length > 0, pts: opt((v) => int(v, 0, 500)) },
  drop: { l: (v) => LISTS.includes(v as ListKind), ref: (v) => str(v, 24) },
  done: { ref: (v) => str(v, 24), day: isDay, note: opt((v) => str(v, 300)) },
  judge: { ref: (v) => str(v, 60), ok: (v) => typeof v === 'boolean', note: opt((v) => str(v, 300)) },
  served: { ref: (v) => str(v, 60), note: opt((v) => str(v, 300)) },
  forgive: { ref: (v) => str(v, 60) },
  slip: { ref: (v) => str(v, 24), note: opt((v) => str(v, 300)), day: isDay },
  owe: { text: (v) => str(v, 300) && (v as string).trim().length > 0, ref: opt((v) => str(v, 24)), day: isDay },
  ask: { ref: (v) => str(v, 24), day: isDay },
  bonus: { pts: (v) => int(v, -50, 50) && v !== 0, why: opt((v) => str(v, 200)) },
  check: { when: (v) => v === 'am' || v === 'pm', day: isDay },
  journal: { day: isDay, text: (v) => str(v, 2000) },
  reply: { day: isDay, text: (v) => str(v, 1000) },
  timer: { label: (v) => str(v, 60), secs: (v) => int(v, 0, 7200) },
  red: {},
  okay: {},
};
export function isOp(v: unknown): v is Op {
  const o = v as Op;
  if (!o || typeof o !== 'object' || !str(o.id, 24) || !int(o.at, 0, 9e15) || !str(o.by, 60) || typeof o.k !== 'string') return false;
  const shape = SHAPES[o.k];
  if (!shape) return false;
  return Object.keys(o).every((f) => ['id', 'at', 'by', 'k'].includes(f) || f in shape) && Object.entries(shape).every(([f, ok]) => ok(o[f]));
}
/** The calendar day of a moment, in the given minutes from UTC (or this device's own). */
export const dayOf = (ms: number, tz: number | null): string => new Date(ms + (tz ?? -new Date(ms).getTimezoneOffset()) * 60000).toISOString().slice(0, 10);
const dayBefore = (day: string, n = 1): string => new Date(Date.parse(`${day}T12:00:00Z`) - n * 864e5).toISOString().slice(0, 10);
/** The same number for the same words on every screen, so an owed thing picked for a miss matches everywhere. */
const hash = (s: string): number => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

/** Works the pact out from the log. The same log gives the same pact on every screen. */
export function work(log: Log, w: (k: string) => string, now: number): Pact {
  const p: Pact = { pid: log.pid, start: '', lead: '', sub: '', titleLead: '', titleSub: '', safe: '', auto: true, tz: null, lists: { rules: [], tasks: [], rewards: [], owe: [] }, added: {}, done: [], owed: [], asks: [], slips: [], checks: {}, journal: {}, timer: null, red: null, pts: 0, earned: 0, story: [] };
  const all = [...log.ops].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  const ops = all.slice(all.map((o) => o.k).lastIndexOf('reset') + 1);
  const tell = (at: number, text: string): void => void p.story.push({ at, text });
  const find = <T extends { id: string }>(xs: T[], id: unknown): T | undefined => xs.find((x) => x.id === id);
  // Misses are worked out from the days, so their owed things are made first, and what happened to them below
  const misses = (upTo: number): void => {
    if (!p.auto || !p.start) return;
    const today = dayOf(upTo, p.tz);
    const menu = p.lists.owe.length ? p.lists.owe.map((x) => x.text) : [w('owe-default')];
    for (const t of p.lists.tasks) {
      const from = [p.added[t.id] ?? p.start, p.start, dayBefore(today, 14)].sort().at(-1)!;
      for (let d = dayBefore(today); d >= from; d = dayBefore(d)) {
        const id = `m:${t.id}:${d}`;
        if (p.owed.some((x) => x.id === id) || p.done.some((x) => x.task === t.id && x.day === d && x.st !== 'no')) continue;
        p.owed.push({ id, text: menu[hash(id) % menu.length], why: `${w('missed')} · ${t.text}`, day: d, st: 'open', note: '' });
      }
    }
  };
  for (const o of ops) {
    const day = dayOf(o.at, p.tz);
    p.start ||= day;
    // Set up alone, the pact learns who follows from the first thing anyone else does in it
    if (p.lead && !p.sub && o.by !== p.lead && o.k !== 'setup') p.sub = o.by;
    if (typeof o.ref === 'string' && o.ref.startsWith('m:')) misses(o.at);
    switch (o.k) {
      case 'setup':
        for (const f of ['lead', 'sub', 'titleLead', 'titleSub', 'safe'] as const) if (typeof o[f] === 'string') p[f] = (o[f] as string).trim();
        if (typeof o.auto === 'boolean') p.auto = o.auto;
        if (typeof o.lead === 'string') tell(o.at, `${w('leads-is')} ${p.lead}`);
        break;
      case 'swap':
        [p.lead, p.sub] = [p.sub, p.lead];
        tell(o.at, `${w('leads-is')} ${p.lead}`);
        break;
      case 'tz':
        if (o.by === p.sub) p.tz = o.mins as number;
        break;
      case 'add': {
        const l = o.l as ListKind;
        const text = (o.text as string).trim();
        if (o.by !== p.lead || p.lists[l].length >= 100 || p.lists[l].some((x) => x.text === text)) break;
        p.lists[l].push({ id: o.id, text, ...(typeof o.pts === 'number' ? { pts: o.pts } : {}) });
        p.added[o.id] = day;
        break;
      }
      case 'drop':
        if (o.by === p.lead) p.lists[o.l as ListKind] = p.lists[o.l as ListKind].filter((x) => x.id !== o.ref);
        break;
      case 'done': {
        const task = find(p.lists.tasks, o.ref);
        if (!task || p.done.some((d) => d.task === task.id && d.day === o.day && d.st !== 'no')) break;
        p.done.push({ id: o.id, task: task.id, day: o.day as string, note: (o.note as string) ?? '', st: 'wait', why: '' });
        tell(o.at, `${o.by}: ${w('done')} · ${task.text}`);
        break;
      }
      case 'judge': {
        if (o.by !== p.lead) break;
        const ok = o.ok as boolean;
        const d = find(p.done, o.ref);
        const a = find(p.asks, o.ref);
        const s = find(p.owed, o.ref);
        if (d && d.st === 'wait') {
          d.st = ok ? 'ok' : 'no';
          d.why = (o.note as string) ?? '';
          const pts = find(p.lists.tasks, d.task)?.pts ?? 1;
          if (ok) [p.pts, p.earned] = [p.pts + pts, p.earned + pts];
          tell(o.at, `${ok ? w('approved') : w('refused')} · ${find(p.lists.tasks, d.task)?.text ?? ''}`);
        } else if (a && a.st === 'wait') {
          const r = find(p.lists.rewards, a.reward);
          a.st = ok && p.pts >= (r?.pts ?? 0) ? 'ok' : 'no';
          if (a.st === 'ok') p.pts -= r?.pts ?? 0;
          tell(o.at, `${a.st === 'ok' ? w('granted') : w('refused')} · ${r?.text ?? ''}`);
        } else if (s && s.st === 'wait') {
          s.st = ok ? 'done' : 'open';
          tell(o.at, `${ok ? w('paid') : w('not-paid')} · ${s.text}`);
        }
        break;
      }
      case 'served': {
        const s = find(p.owed, o.ref);
        if (s && s.st === 'open') {
          [s.st, s.note] = ['wait', (o.note as string) ?? ''];
          tell(o.at, `${o.by}: ${w('served')} · ${s.text}`);
        }
        break;
      }
      case 'forgive': {
        const s = find(p.owed, o.ref);
        if (s && o.by === p.lead && (s.st === 'open' || s.st === 'wait')) {
          s.st = 'gone';
          tell(o.at, `${w('forgiven')} · ${s.text}`);
        }
        break;
      }
      case 'slip': {
        const r = find(p.lists.rules, o.ref);
        if (!r) break;
        p.slips.push({ id: o.id, rule: r.id, note: (o.note as string) ?? '', day: o.day as string, st: 'wait' });
        tell(o.at, `${o.by}: ${w('slipped')} · ${r.text}`);
        break;
      }
      case 'owe': {
        if (o.by !== p.lead) break;
        const slip = find(p.slips, o.ref);
        if (slip) slip.st = 'set';
        const r = slip ? find(p.lists.rules, slip.rule) : undefined;
        p.owed.push({ id: o.id, text: (o.text as string).trim(), why: r ? r.text : w('because-said'), day: o.day as string, st: 'open', note: '' });
        tell(o.at, `${w('owed')} · ${(o.text as string).trim()}`);
        break;
      }
      case 'ask': {
        const r = find(p.lists.rewards, o.ref);
        if (!r || p.asks.some((a) => a.reward === r.id && a.st === 'wait')) break;
        p.asks.push({ id: o.id, reward: r.id, day: o.day as string, st: 'wait' });
        tell(o.at, `${o.by}: ${w('asked-for')} · ${r.text}`);
        break;
      }
      case 'bonus':
        if (o.by !== p.lead) break;
        p.pts = Math.max(0, p.pts + (o.pts as number));
        if ((o.pts as number) > 0) p.earned += o.pts as number;
        tell(o.at, `${(o.pts as number) > 0 ? '+' : ''}${o.pts} ${w('points')}${o.why ? ` · ${o.why}` : ''}`);
        break;
      case 'check':
        p.checks[o.day as string] = { ...p.checks[o.day as string], [o.when as string]: o.at };
        tell(o.at, `${o.by}: ${w(o.when === 'am' ? 'check-am' : 'check-pm')}`);
        break;
      case 'journal':
        p.journal[o.day as string] = { text: o.text as string, reply: p.journal[o.day as string]?.reply ?? '' };
        tell(o.at, `${o.by}: ${w('journal')}`);
        break;
      case 'reply':
        if (p.journal[o.day as string] && o.by === p.lead) p.journal[o.day as string].reply = o.text as string;
        break;
      case 'timer':
        p.timer = (o.secs as number) > 0 ? { label: o.label as string, secs: o.secs as number, at: o.at } : null;
        if ((o.secs as number) > 0) tell(o.at, `${o.by}: ${o.label}`);
        break;
      case 'red':
        p.red = { by: o.by, at: o.at };
        tell(o.at, `${o.by}: ${p.safe || w('red')}`);
        break;
      case 'okay':
        p.red = null;
        break;
    }
  }
  misses(now);
  p.owed.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  if (p.timer && now > p.timer.at + p.timer.secs * 1000 + 60000) p.timer = null;
  return p;
}
/** Days in a row, back from today, when every daily task was approved, and the most ever. */
export function streak(p: Pact, today: string): { now: number; best: number } {
  if (!p.lists.tasks.length || !p.start) return { now: 0, best: 0 };
  const full = (d: string): boolean => {
    const need = p.lists.tasks.filter((t) => (p.added[t.id] ?? p.start) <= d);
    return need.length > 0 && need.every((t) => p.done.some((x) => x.task === t.id && x.day === d && x.st === 'ok'));
  };
  let now = 0;
  for (let d = full(today) ? today : dayBefore(today); d >= p.start && full(d); d = dayBefore(d)) now++;
  let best = 0;
  let run = 0;
  for (let d = p.start; d <= today; d = dayBefore(d, -1)) [run, best] = full(d) ? [run + 1, Math.max(best, run + 1)] : [0, best];
  return { now, best };
}

type Suggest = Partial<Record<ListKind, (string | [string, number])[]>>;
interface PactGame extends DeckGame {
  suggest?: Suggest;
  ranks?: [number, string][];
  timers?: [string, number][];
  far?: Partial<DeckGame> & { suggest?: Suggest; timers?: [string, number][] };
}

export function run(game: PactGame, link: GameLink, far0: boolean): void {
  const w = (k: string): string => game.words?.[k] ?? k;
  let far = far0;
  let tab = 'today';
  let log: Log = (() => {
    const k = load<Log | null>(KEEP, null);
    return k && str(k.pid, 24) && Array.isArray(k.ops) ? { pid: k.pid, ops: k.ops.filter(isOp) } : { pid: '', ops: [] };
  })();
  let other: { from: string; pid: string } | null = null;
  const myName = (): string => load<string>('deck-pact-name', '') || link.self.name;
  let p = work(log, w, Date.now());
  const today = (): string => dayOf(Date.now(), p.tz);
  const role = (): 'lead' | 'sub' | null => (!p.lead ? null : myName() === p.lead ? 'lead' : myName() === p.sub || !p.sub ? 'sub' : null);

  // Joining logs: each side says which entries it has, and gets sent what it lacks
  const send = (d: unknown, to?: string): void => link.send(d, to);
  const have = (to?: string): void => send({ t: 'pact-have', pid: log.pid, ids: log.ops.map((o) => o.id) }, to);
  const persist = (): void => save(KEEP, log);
  const take = (ops: Op[]): boolean => {
    const known = new Set(log.ops.map((o) => o.id));
    const fresh = ops.filter((o) => isOp(o) && !known.has(o.id));
    if (!fresh.length) return false;
    log = { pid: log.pid, ops: [...log.ops, ...fresh].sort((a, b) => a.at - b.at).slice(-MAX_OPS) };
    persist();
    return true;
  };
  const act = (k: string, fields: Record<string, unknown> = {}): void => {
    if (!log.pid) log.pid = newId();
    const op = { id: newId(), at: Date.now(), by: myName(), k, ...fields } as Op;
    if (!isOp(op)) return;
    take([op]);
    send({ t: 'pact-ops', pid: log.pid, ops: [op] });
    clink(0.2, 1.2);
    redraw();
  };
  const asked = new Map<string, number>();
  link.onMessage((raw, from) => {
    const m = raw as { t?: unknown; pid?: unknown; ids?: unknown; ops?: unknown } | null;
    if (!m || typeof m !== 'object' || !str(m.pid, 24)) return;
    if (m.t === 'pact-have' && Array.isArray(m.ids)) {
      const ids = new Set(m.ids.filter((x): x is string => typeof x === 'string'));
      if (m.pid && log.pid && m.pid !== log.pid) {
        if (log.ops.length) {
          other = ids.size ? { from, pid: m.pid } : null;
          return redraw();
        }
        log.pid = m.pid;
      }
      if (!log.pid) log.pid = m.pid;
      const missing = log.ops.filter((o) => !ids.has(o.id));
      for (let i = 0; i < missing.length; i += 150) send({ t: 'pact-ops', pid: log.pid, ops: missing.slice(i, i + 150) }, from);
      // They have entries this side lacks: say what this side has, and they send the rest (once in a while per person)
      const mine = new Set(log.ops.map((o) => o.id));
      if ([...ids].some((id) => !mine.has(id)) && Date.now() - (asked.get(from) ?? 0) > 1500) {
        asked.set(from, Date.now());
        have(from);
      }
    } else if (m.t === 'pact-ops' && Array.isArray(m.ops)) {
      if (!log.pid && !log.ops.length) log.pid = m.pid;
      if (m.pid !== log.pid) return;
      const was = !!p.red;
      if (take(m.ops as Op[])) {
        redraw();
        if (p.red && !was) knock(0.5, 300, 0.2);
        else knock(0.25, 900, 0.05);
      }
    }
  });
  link.onMates(() => {
    have();
    redraw();
  });
  have();

  // Drawing
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    if (text) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const btn = (text: string, on: () => void, cls = ''): HTMLButtonElement => {
    const b = el('button', text, cls);
    b.type = 'button';
    b.addEventListener('click', on);
    return b;
  };
  const box = (title: string, ...kids: (Node | null | false)[]): HTMLElement => {
    const s = el('section', '', 'pact-box');
    s.append(el('h2', title), ...kids.filter((k): k is Node => !!k));
    return s;
  };
  const ul = (rows: HTMLElement[], empty = w('empty')): HTMLElement => {
    const u = el('ul', '', 'pact-list');
    u.append(...(rows.length ? rows : [el('li', empty, 'pact-empty')]));
    return u;
  };
  const li = (...kids: (Node | string | null | false)[]): HTMLLIElement => {
    const l = el('li');
    for (const k of kids) if (k) l.append(typeof k === 'string' ? el('span', k) : k);
    return l;
  };
  const input = (place: string, key: string, max = 300): HTMLInputElement => {
    const i = el('input');
    i.placeholder = place;
    i.maxLength = max;
    i.dataset.key = key;
    return i;
  };
  const noted = (i: HTMLInputElement): { note?: string } => (i.value.trim() ? { note: i.value.trim() } : {});
  const form = (place: string, key: string, go: (v: string, n?: number) => void, pts?: number[]): HTMLFormElement => {
    const f = el('form', '', 'pact-add');
    const i = input(place, key);
    let sel: HTMLSelectElement | null = null;
    if (pts) {
      sel = el('select');
      for (const n of pts) sel.append(new Option(`${n} ${w('points')}`, String(n)));
    }
    const b = el('button', w('add'));
    b.type = 'submit';
    f.append(i, ...(sel ? [sel] : []), b);
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = i.value.trim();
      if (!v) return;
      i.value = '';
      go(v, sel ? Number(sel.value) : undefined);
    });
    return f;
  };
  const ideas = (kind: ListKind): HTMLElement | null => {
    const pool = ((far ? game.far?.suggest?.[kind] : undefined) ?? game.suggest?.[kind] ?? []).filter((x) => !p.lists[kind].some((y) => y.text === (Array.isArray(x) ? x[0] : x)));
    if (!pool.length) return null;
    const d = el('details', '', 'pact-more');
    const row = el('div', '', 'pact-ideas');
    for (const x of pool) {
      const [text, pts] = Array.isArray(x) ? x : [x, undefined];
      row.append(btn(pts === undefined ? text : `${text} · ${pts}`, () => act('add', { l: kind, text, ...(pts === undefined ? {} : { pts }) })));
    }
    d.append(el('summary', w('ideas')), row);
    return d;
  };
  const yesNo = (ref: string): HTMLElement[] => [btn('✓', () => act('judge', { ref, ok: true }), 'pact-ok'), btn('✗', () => act('judge', { ref, ok: false }), 'pact-no')];
  const status = (st: string): HTMLElement => el('span', w(`st-${st}`), `pact-st ${st}`);
  const quote = (s: string): HTMLElement | '' => (s ? el('span', `“${s}”`, 'pact-note') : '');
  const timers = (): [string, number][] => (far ? game.far?.timers : undefined) ?? game.timers ?? [];
  const taskName = (id: string): string => p.lists.tasks.find((t) => t.id === id)?.text ?? '';
  const pending = () => ({ done: p.done.filter((d) => d.st === 'wait'), owed: p.owed.filter((s) => s.st === 'wait'), asks: p.asks.filter((a) => a.st === 'wait'), slips: p.slips.filter((s) => s.st === 'wait') });

  function whoLeads(root: HTMLElement): void {
    const names = [myName(), ...link.mates.map((m) => m.name)];
    const row = el('div', '', 'modes');
    // The likely one is lit, from what each said about themselves
    const best = likesToLead(link, [link.self.id, ...link.mates.map((m) => m.id)]);
    const lit = best === link.self.id ? myName() : link.mates.find((m) => m.id === best)?.name;
    for (const n of names) row.append(btn(n === myName() ? `${n} (${w('you')})` : n, () => act('setup', { lead: n, sub: names.find((y) => y !== n) ?? '' }), n === lit ? 'go' : ''));
    root.append(el('h2', w('who-leads'), 'pact-title'), el('p', w('who-leads-note'), 'said'), row);
    if (names.length < 2) root.append(el('p', w('alone-note'), 'said'));
  }
  function head(): HTMLElement {
    const h = el('div', '', 'pact-head');
    const s = streak(p, today());
    const ranks = game.ranks ?? [];
    const rank = ranks.filter(([n]) => p.earned >= n).at(-1)?.[1];
    const next = ranks.find(([n]) => p.earned < n);
    h.append(el('b', String(p.pts), 'pact-score'), el('span', w('points-held')));
    if (s.now) h.append(el('span', `${s.now} ${w('streak')}`, 'pact-chip hot'));
    if (rank) h.append(el('span', rank, 'pact-chip'));
    if (next) h.append(el('span', `${next[0] - p.earned} ${w('to-rank')} ${next[1]}`, 'pact-chip dim'));
    h.append(btn(p.safe || w('red'), () => act('red'), 'pact-red'));
    return h;
  }
  function timerBox(): HTMLElement | null {
    const list = timers();
    const t = p.timer;
    if (!list.length && !t) return null;
    const row = el('div', '', 'pact-ideas');
    for (const [label, secs] of list) row.append(btn(label, () => act('timer', { label, secs })));
    const clock = el('div', '', 'pact-clock');
    clock.id = 'pact-clock';
    if (t) clock.append(el('b', '', 'pact-time'), el('span', t.label), btn(w('stop'), () => act('timer', { label: t.label, secs: 0 }), 'pact-x'));
    return box(w('timers'), t ? clock : null, row);
  }
  function todaySub(): HTMLElement[] {
    const d = today();
    const c = p.checks[d] ?? {};
    const checks = el('div', '', 'pact-ideas');
    for (const when of ['am', 'pm'] as const) {
      const at = c[when];
      const b = btn(at ? `${w(`check-${when}`)} · ${new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : w(`check-${when}`), () => act('check', { when, day: d }));
      b.disabled = !!at;
      b.setAttribute('aria-pressed', String(!!at));
      checks.append(b);
    }
    const tasks = p.lists.tasks.map((t) => {
      const mine = p.done.filter((x) => x.task === t.id && x.day === d);
      const now = mine.find((x) => x.st !== 'no') ?? mine.at(-1);
      const row = li(t.text, el('span', `${t.pts ?? 1} ${w('points')}`, 'pact-pts'));
      if (now && now.st !== 'no') row.append(status(now.st));
      else {
        if (now) row.append(status('no'), quote(now.why));
        const note = input(w(far ? 'proof' : 'note'), `n-${t.id}`);
        row.append(note, btn(w('done'), () => act('done', { ref: t.id, day: d, ...noted(note) }), 'pact-go'));
      }
      return row;
    });
    const owed = p.owed
      .filter((s) => s.st === 'open' || s.st === 'wait')
      .map((s) => {
        const row = li(s.text, el('span', s.why, 'pact-note'));
        if (s.st === 'wait') return row.append(status('wait')), row;
        const note = input(w(far ? 'proof' : 'note'), `o-${s.id}`);
        row.append(note, btn(w('served'), () => act('served', { ref: s.id, ...noted(note) }), 'pact-go'));
        return row;
      });
    return [box(w('check-in'), checks), box(w('tab-tasks'), ul(tasks, w('no-tasks'))), box(w('owed'), ul(owed, w('nothing-owed'))), timerBox()].filter((b): b is HTMLElement => !!b);
  }
  function todayLead(): HTMLElement[] {
    const d = today();
    const q = pending();
    const rows: HTMLElement[] = [
      ...q.done.map((x) => li(taskName(x.task), quote(x.note), x.day === d ? '' : el('span', x.day, 'pact-note'), ...yesNo(x.id))),
      ...q.owed.map((s) => li(`${w('served')}: ${s.text}`, quote(s.note), ...yesNo(s.id))),
      ...q.asks.map((a) => {
        const r = p.lists.rewards.find((y) => y.id === a.reward);
        return li(`${w('asked-for')}: ${r?.text ?? ''}`, el('span', `${r?.pts ?? 0} ${w('points')}`, 'pact-pts'), ...yesNo(a.id));
      }),
      ...q.slips.map((s) => {
        const row = li(`${w('slipped')}: ${p.lists.rules.find((y) => y.id === s.rule)?.text ?? ''}`, quote(s.note));
        const menu = el('div', '', 'pact-ideas');
        const pool = p.lists.owe.length ? p.lists.owe.map((o) => o.text) : [w('owe-default')];
        for (const t of pool.slice(0, 6)) menu.append(btn(t, () => act('owe', { text: t, ref: s.id, day: d })));
        menu.append(btn(w('warning-only'), () => act('owe', { text: w('a-warning'), ref: s.id, day: d }), 'pact-x'));
        row.append(menu);
        return row;
      }),
    ];
    const c = p.checks[d] ?? {};
    const progress = p.lists.tasks.map((t) => {
      const x = p.done.filter((y) => y.task === t.id && y.day === d).find((y) => y.st !== 'no');
      return li(t.text, x ? status(x.st) : el('span', w('not-yet'), 'pact-st'));
    });
    const praise = el('form', '', 'pact-add');
    const why = input(w('why'), 'praise', 200);
    praise.append(why);
    for (const n of [1, 3, 5, -2, -5]) praise.append(btn(n > 0 ? `+${n}` : String(n), () => act('bonus', { pts: n, ...(why.value.trim() ? { why: why.value.trim() } : {}) }), n > 0 ? 'pact-ok' : 'pact-no'));
    praise.addEventListener('submit', (e) => e.preventDefault());
    const quick = el('div', '', 'pact-ideas');
    for (const o of p.lists.owe.slice(0, 8)) quick.append(btn(o.text, () => act('owe', { text: o.text, day: d })));
    return [
      box(`${w('to-judge')}${rows.length ? ` · ${rows.length}` : ''}`, ul(rows, w('nothing-waiting'))),
      box(`${p.sub || w('them')} · ${w('today')}`, el('p', `${w('check-am')} ${c.am ? '✓' : '·'}    ${w('check-pm')} ${c.pm ? '✓' : '·'}`, 'pact-note'), ul(progress, w('no-tasks-lead'))),
      box(w('praise'), praise),
      box(w('owe-now'), form(w('owe-now'), 'owe-now', (t) => act('owe', { text: t, day: d })), quick),
      timerBox(),
    ].filter((b): b is HTMLElement => !!b);
  }
  function listTab(kind: ListKind, pts?: number[]): HTMLElement[] {
    const lead = role() === 'lead';
    const d = today();
    const rows = p.lists[kind].map((it) => {
      const row = li(it.text, it.pts !== undefined ? el('span', `${it.pts} ${w('points')}`, 'pact-pts') : '');
      if (kind === 'rules' && !lead) {
        const note = input(w('what-happened'), `s-${it.id}`);
        row.append(note, btn(w('i-slipped'), () => act('slip', { ref: it.id, day: d, ...noted(note) }), 'pact-no'));
      }
      if (kind === 'rewards' && !lead) {
        const asked = p.asks.some((a) => a.reward === it.id && a.st === 'wait');
        const b = btn(asked ? w('st-wait') : w('ask'), () => act('ask', { ref: it.id, day: d }), 'pact-go');
        b.disabled = asked || p.pts < (it.pts ?? 0);
        row.append(b);
      }
      if (lead) row.append(btn('×', () => act('drop', { l: kind, ref: it.id }), 'pact-x'));
      return row;
    });
    const out = [box(w(`tab-${kind}`), w(`about-${kind}`) !== `about-${kind}` ? el('p', w(`about-${kind}`), 'pact-note') : null, ul(rows), lead && form(w(`add-${kind}`), `a-${kind}`, (t, n) => act('add', { l: kind, text: t, ...(n === undefined ? {} : { pts: n }) }), pts), lead && ideas(kind))];
    if (kind === 'rewards') out.push(box(w('history'), ul(p.asks.filter((a) => a.st !== 'wait').slice(-12).reverse().map((a) => li(p.lists.rewards.find((r) => r.id === a.reward)?.text ?? '', status(a.st), el('span', a.day, 'pact-note'))))));
    return out;
  }
  function owedTab(): HTMLElement[] {
    const lead = role() === 'lead';
    const now = p.owed.filter((s) => s.st === 'open' || s.st === 'wait').map((s) => li(s.text, el('span', `${s.why} · ${s.day}`, 'pact-note'), status(s.st), lead && btn(w('forgive'), () => act('forgive', { ref: s.id }), 'pact-x')));
    const past = p.owed.filter((s) => s.st === 'done' || s.st === 'gone').slice(-15).reverse().map((s) => li(s.text, el('span', s.day, 'pact-note'), status(s.st)));
    return [box(w('owed'), ul(now, w('nothing-owed'))), ...listTab('owe'), box(w('history'), ul(past))];
  }
  function journalTab(): HTMLElement[] {
    const lead = role() === 'lead';
    const d = today();
    const out: HTMLElement[] = [];
    if (!lead) {
      const t = el('textarea');
      t.maxLength = 2000;
      t.rows = 4;
      t.placeholder = w('journal-ask');
      t.dataset.key = 'journal';
      t.value = p.journal[d]?.text ?? '';
      const f = el('form', '', 'pact-write');
      const b = el('button', w('save'));
      b.type = 'submit';
      f.append(t, b);
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        if (t.value.trim()) act('journal', { day: d, text: t.value.trim() });
      });
      out.push(box(`${w('journal')} · ${d}`, f));
    }
    const rows = Object.keys(p.journal)
      .sort()
      .reverse()
      .slice(0, 21)
      .map((day) => {
        const j = p.journal[day];
        const row = li(el('b', day), el('p', j.text, 'pact-entry'));
        if (j.reply) row.append(el('p', `${p.titleLead || p.lead}: ${j.reply}`, 'pact-reply'));
        else if (lead) {
          const r = input(w('reply'), `r-${day}`, 1000);
          row.append(r, btn(w('send'), () => r.value.trim() && act('reply', { day, text: r.value.trim() }), 'pact-go'));
        }
        return row;
      });
    out.push(box(w('journal'), ul(rows, w('journal-empty'))));
    return out;
  }
  function statsTab(): HTMLElement[] {
    const d = today();
    const strip = el('div', '', 'pact-strip');
    for (let i = 13; i >= 0; i--) {
      const day = dayBefore(d, i);
      const need = p.lists.tasks.filter((t) => (p.added[t.id] ?? p.start) <= day && day >= p.start);
      const got = need.filter((t) => p.done.some((x) => x.task === t.id && x.day === day && x.st === 'ok')).length;
      const cell = el('span', '', 'pact-day');
      cell.style.setProperty('--fill', String(need.length ? got / need.length : 0));
      cell.title = `${day}: ${got}/${need.length}`;
      cell.append(el('i', day.slice(8)), el('b', need.length ? `${got}/${need.length}` : '·'));
      strip.append(cell);
    }
    const s = streak(p, d);
    const count = (xs: { st: string }[], st: string): number => xs.filter((y) => y.st === st).length;
    const totals = el('div', '', 'pact-totals');
    for (const [label, v] of [
      ['streak-now', s.now],
      ['streak-best', s.best],
      ['total-done', count(p.done, 'ok')],
      ['total-missed', p.owed.filter((o) => o.id.startsWith('m:')).length],
      ['total-slips', p.slips.length],
      ['total-paid', count(p.owed, 'done')],
      ['total-rewards', count(p.asks, 'ok')],
      ['total-points', p.earned],
    ] as [string, number][]) {
      const cell = el('span', '', 'pact-total');
      cell.append(el('b', String(v)), el('span', w(label)));
      totals.append(cell);
    }
    const story = p.story
      .slice(-40)
      .reverse()
      .map((e) => li(e.text, el('span', new Date(e.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), 'pact-note')));
    return [box(w('last-14'), strip), box(w('totals'), totals), box(w('history'), ul(story))];
  }
  function setupTab(): HTMLElement[] {
    const lead = role() === 'lead';
    const out: HTMLElement[] = [];
    const who = el('div', '', 'pact-ideas');
    for (const n of [p.lead, p.sub].filter(Boolean)) {
      const b = btn(n, () => {
        save('deck-pact-name', n);
        redraw();
      });
      b.setAttribute('aria-pressed', String(myName() === n));
      who.append(b);
    }
    out.push(box(w('this-is-me'), el('p', w('this-is-me-note'), 'pact-note'), who));
    const field = (key: 'titleLead' | 'titleSub' | 'safe', label: string, note = ''): HTMLElement => {
      const f = el('form', '', 'pact-add');
      const i = input(label, `set-${key}`, key === 'safe' ? 60 : 40);
      i.value = p[key];
      const b = el('button', w('save'));
      b.type = 'submit';
      f.append(i, b);
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        act('setup', { [key]: i.value.trim() });
      });
      return box(label, note ? el('p', note, 'pact-note') : null, f);
    };
    out.push(field('safe', w('safe-word'), w('safe-note')));
    if (lead) {
      out.push(field('titleLead', w('title-lead')), field('titleSub', w('title-sub')));
      const auto = btn(p.auto ? w('auto-on') : w('auto-off'), () => act('setup', { auto: !p.auto }));
      auto.setAttribute('aria-pressed', String(p.auto));
      out.push(box(w('auto'), el('p', w('auto-note'), 'pact-note'), auto));
    }
    const row = el('div', '', 'pact-ideas');
    row.append(btn(w('swap'), () => act('swap')), btn(w('reset'), () => confirm(w('reset-sure')) && act('reset'), 'pact-no'));
    out.push(box(w('pact'), el('p', `${w('leads-is')} ${p.lead}${p.titleLead ? ` (${p.titleLead})` : ''} · ${p.sub}${p.titleSub ? ` (${p.titleSub})` : ''}`, 'pact-note'), row));
    return out;
  }

  function redraw(): void {
    p = work(log, w, Date.now());
    const root = $('pact');
    // Keep what was half typed, and where the cursor was, across a redraw
    const typed = new Map([...root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-key]')].map((i) => [i.dataset.key!, i.value]));
    const focused = (document.activeElement as HTMLElement | null)?.dataset?.key;
    stop.hidden = !p.red;
    stop.querySelector('.pact-said')!.textContent = p.red ? `${p.red.by}: ${p.safe || w('red')}` : '';
    const body: HTMLElement[] = [];
    if (other) {
      const o = other;
      const row = el('div', '', 'pact-ideas');
      row.append(
        btn(w('use-theirs'), () => {
          save(`${KEEP}-old`, log);
          log = { pid: o.pid, ops: [] };
          persist();
          other = null;
          have(o.from);
          redraw();
        }),
        btn(w('keep-mine'), () => ((other = null), redraw()), 'pact-x'),
      );
      body.push(box(w('other-pact'), el('p', w('other-pact-note'), 'pact-note'), row));
    }
    if (!p.lead) {
      root.replaceChildren(...body);
      whoLeads(root);
      return;
    }
    // The pact's days are the follower's days, wherever the one in charge is
    if (role() === 'sub' && p.tz !== -new Date().getTimezoneOffset()) queueMicrotask(() => act('tz', { mins: -new Date().getTimezoneOffset() }));
    if (!role()) tab = 'setup';
    const lead = role() === 'lead';
    const q = pending();
    const waiting = q.done.length + q.owed.length + q.asks.length + q.slips.length;
    const open = p.owed.filter((s) => s.st === 'open').length;
    const tabs = el('div', '', 'pact-tabs');
    for (const t of ['today', 'rules', 'tasks', 'owed', 'rewards', 'journal', 'stats', 'setup']) {
      const count = t === 'today' && lead ? waiting : t === 'owed' && !lead ? open : 0;
      const b = btn(w(`tab-${t}`) + (count ? ` · ${count}` : ''), () => ((tab = t), redraw()));
      b.setAttribute('aria-pressed', String(tab === t));
      b.dataset.tab = t;
      tabs.append(b);
    }
    const named = (n: string, title: string): string => (n ? ` ${n}${title ? ` (${title})` : ''}` : '');
    const who = el('p', lead ? `${w('you-lead')}${named(p.sub, p.titleSub)}` : role() === 'sub' ? `${w('you-follow')}${named(p.lead, p.titleLead)}` : w('who-are-you'), 'pact-who');
    body.push(head(), who, tabs);
    if (tab === 'today') body.push(...(lead ? todayLead() : todaySub()));
    else if (tab === 'rules') body.push(...listTab('rules'));
    else if (tab === 'tasks') body.push(...listTab('tasks', [1, 2, 3, 5, 10]));
    else if (tab === 'owed') body.push(...owedTab());
    else if (tab === 'rewards') body.push(...listTab('rewards', [3, 5, 10, 15, 25, 50]));
    else if (tab === 'journal') body.push(...journalTab());
    else if (tab === 'stats') body.push(...statsTab());
    else body.push(...setupTab());
    root.replaceChildren(...body);
    for (const i of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-key]')) {
      const v = typed.get(i.dataset.key!);
      if (v && !i.value) i.value = v;
      if (i.dataset.key === focused) i.focus();
    }
    tick();
  }
  // The clock on a running timer, the same on both screens, with a chime at the end
  let rang = '';
  function tick(): void {
    const t = p.timer;
    const c = document.querySelector<HTMLElement>('#pact-clock .pact-time');
    if (!t || !c) return;
    const left = Math.max(0, Math.ceil((t.at + t.secs * 1000 - Date.now()) / 1000));
    c.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    if (!left && rang !== `${t.at}`) {
      rang = `${t.at}`;
      clink(0.5, 1.5);
      window.setTimeout(() => clink(0.5, 2), 220);
    }
  }
  window.setInterval(tick, 500);
  // A new day rolls over even with the page left open
  let day = today();
  window.setInterval(() => {
    if (today() !== day) {
      day = today();
      redraw();
    }
  }, 30000);

  const stop = el('div', '', 'pact-stop');
  stop.id = 'pact-stop';
  stop.hidden = true;
  stop.append(el('h2', w('red-title')), el('p', '', 'pact-said'), el('p', w('red-note'), 'pact-note'), btn(w('okay'), () => act('okay'), 'pact-ok'));
  document.body.append(stop);

  const farShow = (): void => {
    for (const b of document.querySelectorAll<HTMLButtonElement>('#far button')) b.setAttribute('aria-pressed', String((b.dataset.far === '1') === far));
  };
  document.getElementById('far')?.addEventListener('click', (e) => {
    const v = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.far;
    if (v === undefined) return;
    far = v === '1';
    save('deck-far', far);
    farShow();
    redraw();
  });
  farShow();
  (window as unknown as { opiGame: unknown }).opiGame = { room: () => link, state: () => ({ open: true, pact: p, ops: log.ops.length, role: role() }) };
  redraw();
}
