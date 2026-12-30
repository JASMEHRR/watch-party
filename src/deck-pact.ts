// A deck pact: one person leads, the other follows. The lead keeps rules, daily tasks worth points, rewards that cost
// points and things owed for a miss; the other checks tasks off, the lead says yes or no, and points buy rewards.
// The whole pact is one table, kept on each device and merged when both are in the room (the newest change wins).
// Every word the players see comes from the deck.
import { $, clink, knock, load, save } from './gamekit';
import { farButtons, onFar, pick, sitDown, type Base, type DeckGame, type Table } from './deck-table';

interface Item {
  id: string;
  text: string;
  /** Points a task earns, or a reward costs. */
  pts?: number;
}
interface Entry {
  id: string;
  /** The task, reward or owed thing it is about. */
  of: string;
  text: string;
  day: string;
  st: 'wait' | 'ok' | 'no';
  note?: string;
}
interface Pact extends Base {
  far: boolean;
  lead: string;
  safe: string;
  rules: Item[];
  tasks: Item[];
  rewards: Item[];
  owe: Item[];
  /** Check-ins, claims and things owed, newest last. */
  log: Entry[];
  pts: number;
}
type Kind = 'rules' | 'tasks' | 'rewards' | 'owe';
const KINDS: Kind[] = ['rules', 'tasks', 'rewards', 'owe'];
const KEEP = 'deck-pact';
const short = (v: unknown, n: number): v is string => typeof v === 'string' && v.length <= n;
const isItem = (v: unknown): v is Item => {
  const x = v as Item;
  return !!x && short(x.id, 24) && short(x.text, 300) && (x.pts === undefined || (Number.isInteger(x.pts) && x.pts >= 0 && x.pts <= 1000));
};
const isEntry = (v: unknown): v is Entry => {
  const x = v as Entry;
  return !!x && short(x.id, 24) && short(x.of, 24) && short(x.text, 300) && short(x.day, 12) && ['wait', 'ok', 'no'].includes(x.st) && (x.note === undefined || short(x.note, 300));
};
const list = (v: unknown, n: number, ok: (x: unknown) => boolean): boolean => Array.isArray(v) && v.length <= n && v.every(ok);
const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(36).padStart(2, '0')).join('');
const today = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
type Suggest = Partial<Record<Kind, (string | [string, number])[]>>;

export function run(game: DeckGame & { suggest?: Suggest; far?: Partial<DeckGame> & { suggest?: Suggest } }, link: Parameters<typeof sitDown>[0], far: boolean): void {
  const w = (k: string, fallback = ''): string => game.words?.[k] ?? fallback;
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
  let tab = 'today';
  const kept = load<Partial<Pact> | null>(KEEP, null);
  const start: Omit<Pact, 'seq' | 'by' | 'turn'> = { far, lead: '', safe: '', rules: [], tasks: [], rewards: [], owe: [], log: [], pts: 0 };
  const g = sitDown<Pact>(link, {
    start,
    valid: (t) =>
      typeof t.far === 'boolean' &&
      short(t.lead, 80) &&
      short(t.safe, 60) &&
      KINDS.every((k) => list(t[k], 80, isItem)) &&
      list(t.log, 300, isEntry) &&
      Number.isInteger(t.pts) &&
      (t.pts as number) >= 0 &&
      (t.pts as number) <= 100000,
    show: (g2) => {
      save(KEEP, g2.table);
      draw(g2);
    },
  });
  // What this device kept from last time joins in as an older change, so a newer one from the other side wins
  if (kept && typeof kept.seq === 'number' && kept.seq > g.table.seq) {
    const { seq, by, turn, ...rest } = kept as Pact;
    void seq;
    void by;
    void turn;
    g.share(rest as Partial<Pact>);
  }
  onFar(g, {});

  const leads = (): boolean => !!g.table.lead && g.table.lead === link.self.name;
  const change = (c: Partial<Pact>): void => {
    g.share(c);
    clink(0.2, 1.2);
  };
  const add = (kind: Kind, text: string, pts?: number): void => {
    const t = text.trim().slice(0, 300);
    if (!t || g.table[kind].length >= 80 || g.table[kind].some((x) => x.text === t)) return;
    change({ [kind]: [...g.table[kind], { id: newId(), text: t, ...(pts === undefined ? {} : { pts }) }] } as Partial<Pact>);
  };
  const drop = (kind: Kind, id: string): void => change({ [kind]: g.table[kind].filter((x) => x.id !== id) } as Partial<Pact>);
  const log = (e: Omit<Entry, 'id' | 'day'>): void => change({ log: [...g.table.log, { ...e, id: newId(), day: today() }].slice(-300) });
  const settle = (id: string, st: 'ok' | 'no'): void => {
    const t = g.table;
    const e = t.log.find((x) => x.id === id);
    if (!e || e.st !== 'wait') return;
    let pts = t.pts;
    const entries = t.log.map((x) => (x.id === id ? { ...x, st } : x));
    const task = t.tasks.find((x) => x.id === e.of);
    const reward = t.rewards.find((x) => x.id === e.of);
    if (task && st === 'ok') pts += task.pts ?? 1;
    if (reward && st === 'ok') pts = Math.max(0, pts - (reward.pts ?? 0));
    // A missed task hands out something owed, from the lead's list
    if (task && st === 'no' && t.owe.length) {
      const o = t.owe[pick(t.owe.length)];
      entries.push({ id: newId(), of: o.id, text: o.text, day: today(), st: 'wait' });
    }
    change({ log: entries.slice(-300), pts });
    knock(0.25, st === 'ok' ? 1000 : 500, 0.05);
  };

  function section(title: string, ...kids: Node[]): HTMLElement {
    const s = el('section', '', 'pact-box');
    s.append(el('h2', title), ...kids);
    return s;
  }
  function items(kind: Kind, mine: boolean, extra?: (x: Item) => Node[]): HTMLElement {
    const ul = el('ul', '', 'pact-list');
    if (!g.table[kind].length) ul.append(el('li', w('empty', '...'), 'pact-empty'));
    for (const x of g.table[kind]) {
      const li = el('li');
      li.append(el('span', x.text));
      if (x.pts !== undefined) li.append(el('small', `${x.pts} ${w('points', 'pts')}`, 'pact-pts'));
      if (extra) li.append(...extra(x));
      if (mine) li.append(btn('×', () => drop(kind, x.id), 'pact-x'));
      ul.append(li);
    }
    return ul;
  }
  function adder(kind: Kind, withPts: boolean): HTMLElement {
    const f = el('form', '', 'pact-add');
    const input = el('input');
    input.maxLength = 300;
    input.placeholder = w(`add-${kind}`, '+');
    input.setAttribute('aria-label', w(`add-${kind}`, '+'));
    f.append(input);
    let pts: HTMLSelectElement | null = null;
    if (withPts) {
      pts = el('select');
      for (const n of [1, 2, 3, 5, 10, 20]) pts.append(Object.assign(el('option', `${n}`), { value: String(n) }));
      pts.setAttribute('aria-label', w('points', 'pts'));
      f.append(pts);
    }
    f.append(Object.assign(el('button', w('add', '+'), 'pact-go'), { type: 'submit' }));
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = input.value;
      input.value = '';
      add(kind, v, pts ? Number(pts.value) : undefined);
    });
    return f;
  }
  function ideas(kind: Kind): HTMLElement {
    const src = (g.table.far ? game.far?.suggest?.[kind] : undefined) ?? game.suggest?.[kind] ?? [];
    const row = el('div', '', 'pact-ideas');
    const have = new Set(g.table[kind].map((x) => x.text));
    for (const s of src) {
      const [text, pts] = Array.isArray(s) ? s : [s, undefined];
      if (have.has(text)) continue;
      row.append(btn(`+ ${text}${pts === undefined ? '' : ` · ${pts}`}`, () => add(kind, text, pts)));
    }
    if (!row.childElementCount) return el('div');
    const box = el('details', '', 'pact-more');
    box.append(el('summary', w('ideas', '...')), row);
    return box;
  }

  function draw(g2: Table<Pact>): void {
    const t = g2.table;
    farButtons(t.far);
    const root = $('pact');
    const people = g2.players().map((id) => (id === g2.me ? link.self.name : link.nameOf(id)));
    $('turn').textContent = t.lead ? (leads() ? w('you-lead') : `${w('leads-is')} ${t.lead}`.trim()) : '';
    if (!t.lead) {
      const who = el('div', '', 'modes');
      for (const n of people) who.append(btn(n === link.self.name ? `${n} (${w('you', 'you')})` : n, () => change({ lead: n })));
      root.replaceChildren(section(w('who-leads'), el('p', w('who-leads-note'), 'said'), who));
      return;
    }
    const tabs = el('div', '', 'pact-tabs');
    for (const id of ['today', 'rules', 'rewards', 'setup']) {
      const b = btn(w(`tab-${id}`, id), () => {
        tab = id;
        draw(g);
      });
      b.setAttribute('aria-pressed', String(tab === id));
      tabs.append(b);
    }
    const head = el('div', '', 'pact-head');
    head.append(el('b', `${t.pts}`, 'pact-score'), el('span', w('points-held')), t.safe ? el('span', `${w('safe-word')}: ${t.safe}`, 'pact-safe') : el('span'));
    const body: Node[] = [];
    const waiting = t.log.filter((e) => e.st === 'wait');
    const day = today();
    if (tab === 'today') {
      if (leads()) {
        const ask = el('ul', '', 'pact-list');
        for (const e of waiting.filter((x) => !t.owe.some((o) => o.id === x.of))) {
          const li = el('li');
          li.append(el('span', e.text));
          if (e.note) li.append(el('small', `“${e.note}”`, 'pact-note'));
          li.append(btn('✓', () => settle(e.id, 'ok'), 'pact-ok'), btn('✗', () => settle(e.id, 'no'), 'pact-no'));
          ask.append(li);
        }
        if (!ask.childElementCount) ask.append(el('li', w('nothing-waiting'), 'pact-empty'));
        body.push(section(w('to-judge'), ask));
        body.push(section(w('tab-tasks'), items('tasks', true), adder('tasks', true), ideas('tasks')));
      } else {
        const todo = el('ul', '', 'pact-list');
        for (const x of t.tasks) {
          const done = t.log.find((e) => e.of === x.id && e.day === day && e.st !== 'no');
          const li = el('li');
          li.append(el('span', x.text), el('small', `${x.pts ?? 1} ${w('points', 'pts')}`, 'pact-pts'));
          if (done) li.append(el('small', done.st === 'ok' ? w('approved') : w('waiting'), `pact-st ${done.st}`));
          else {
            const note = el('input');
            note.maxLength = 300;
            note.placeholder = w('note');
            note.setAttribute('aria-label', w('note'));
            li.append(note, btn(w('done'), () => log({ of: x.id, text: x.text, st: 'wait', ...(note.value.trim() ? { note: note.value.trim().slice(0, 300) } : {}) }), 'pact-go'));
          }
          todo.append(li);
        }
        if (!t.tasks.length) todo.append(el('li', w('no-tasks'), 'pact-empty'));
        body.push(section(w('tab-tasks'), todo));
      }
      const owed = t.log.filter((e) => e.st === 'wait' && t.owe.some((o) => o.id === e.of));
      if (owed.length) {
        const ul = el('ul', '', 'pact-list');
        for (const e of owed) {
          const li = el('li');
          li.append(el('span', e.text));
          li.append(leads() ? btn(w('forgive'), () => change({ log: t.log.map((x) => (x.id === e.id ? { ...x, st: 'ok' as const } : x)) }), 'pact-go') : btn(w('done'), () => change({ log: t.log.map((x) => (x.id === e.id ? { ...x, st: 'ok' as const } : x)) }), 'pact-go'));
          ul.append(li);
        }
        body.push(section(w('owed'), ul));
      }
    } else if (tab === 'rules') {
      body.push(section(w('tab-rules'), items('rules', leads()), ...(leads() ? [adder('rules', false), ideas('rules')] : [])));
    } else if (tab === 'rewards') {
      const claims = waiting.filter((e) => t.rewards.some((r) => r.id === e.of));
      if (leads() && claims.length) {
        const ul = el('ul', '', 'pact-list');
        for (const e of claims) {
          const li = el('li');
          li.append(el('span', e.text), btn('✓', () => settle(e.id, 'ok'), 'pact-ok'), btn('✗', () => settle(e.id, 'no'), 'pact-no'));
          ul.append(li);
        }
        body.push(section(w('asked-for'), ul));
      }
      body.push(
        section(
          w('tab-rewards'),
          items('rewards', leads(), (x) =>
            leads()
              ? []
              : [Object.assign(btn(claims.some((e) => e.of === x.id) ? w('waiting') : w('ask'), () => log({ of: x.id, text: x.text, st: 'wait' }), 'pact-go'), { disabled: t.pts < (x.pts ?? 0) || claims.some((e) => e.of === x.id) })],
          ),
          ...(leads() ? [adder('rewards', true), ideas('rewards')] : []),
        ),
      );
      body.push(section(w('tab-owe'), items('owe', leads()), ...(leads() ? [adder('owe', false), ideas('owe')] : [])));
    } else {
      const f = el('form', '', 'pact-add');
      const safe = el('input');
      safe.maxLength = 60;
      safe.value = t.safe;
      safe.placeholder = w('safe-word');
      safe.setAttribute('aria-label', w('safe-word'));
      f.append(safe, Object.assign(el('button', w('save'), 'pact-go'), { type: 'submit' }));
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        change({ safe: safe.value.trim().slice(0, 60) });
      });
      const history = el('ul', '', 'pact-list');
      for (const e of t.log.slice(-12).reverse()) history.append(Object.assign(el('li'), { textContent: `${e.day} · ${e.text} · ${e.st === 'ok' ? '✓' : e.st === 'no' ? '✗' : '…'}` }));
      body.push(
        section(w('safe-word'), el('p', w('safe-note'), 'said'), f),
        section(w('history'), history),
        section(
          w('tab-setup'),
          btn(w('swap'), () => change({ lead: people.find((n) => n !== t.lead) ?? t.lead }), 'skip'),
          btn(w('reset'), () => confirm(w('reset-sure')) && change({ ...start, far: t.far, lead: '' }), 'skip'),
        ),
      );
    }
    // An update from the other side redraws everything: keep what was half typed, and where
    const typed = new Map([...root.querySelectorAll<HTMLInputElement>('input')].map((i) => [`${i.closest('li')?.firstChild?.textContent ?? ''}|${i.placeholder}`, i.value]));
    const focused = document.activeElement instanceof HTMLInputElement && root.contains(document.activeElement) ? `${document.activeElement.closest('li')?.firstChild?.textContent ?? ''}|${document.activeElement.placeholder}` : null;
    root.replaceChildren(head, tabs, ...body);
    for (const i of root.querySelectorAll<HTMLInputElement>('input')) {
      const k = `${i.closest('li')?.firstChild?.textContent ?? ''}|${i.placeholder}`;
      if (typed.get(k) && !i.value) i.value = typed.get(k)!;
      if (k === focused) i.focus();
    }
  }
}
