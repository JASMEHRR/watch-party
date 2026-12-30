// A whole night that plays itself: both press Ready once, and then cards come, are read aloud and go on their own,
// soft at first, more later, and slowing down at the end. A tap anywhere stays on a card, another tap goes on.
// One screen (the first at the table) moves the night along; every screen counts down by itself, so clocks that do
// not agree do not matter.
import { $, clink, load, save } from './gamekit';
import { farButtons, fits, onFar, pick, sheetOut, sitDown, type Base, type DeckGame, type Table } from './deck-table';
import { myself, onPeople, themNow } from './deck-me';
import { callDown, callUp, likesToLead } from './deck-roles';
import { isStopped, whenSlowed, whenStopped } from './deck-safe';
import { play, silence, type Sound } from './deck-ear';
import { awake, canRead, hush, reading, say, setReading } from './deck-speak';

type Phase = 'settle' | 'warm' | 'build' | 'peak' | 'after';
interface Scene {
  p: Phase;
  h: number;
  w: 'o' | 'l' | 'b';
  s: number;
  t: string;
  far?: number;
  need?: string;
}
export interface FlowGame extends DeckGame {
  scenes: Scene[];
  settle: { far: string[]; near: string[] };
  after: { far: string[]; near: string[] };
}
/** Which cards a part may use. A soft night never goes past the soft ones, so its later parts borrow from earlier. */
const inPart = (s: Scene, p: Phase, heat: number): boolean => (heat > 1 ? s.p === p && s.h <= heat : p === 'warm' ? s.p === 'warm' : p === 'build' ? s.h === 1 : (s.p === 'peak' && s.w === 'b') || (s.p === 'build' && s.h === 1));
/** One card of the night: which list, which line, and who does it (0 or 1 of the pair). */
type Step = [Phase, number, number];
interface Flow extends Base {
  far: boolean;
  mins: number;
  heat: number;
  lead: string;
  /** Someone chose who leads, so nobody's profile changes it any more. */
  chose: boolean;
  ready: string[];
  pair: string[];
  plan: Step[];
  at: number;
  /** Goes up with every card, stay and go on. */
  k: number;
  left: number;
  held: boolean;
}
const LENGTHS = [15, 30, 45];
const PHASES: Phase[] = ['settle', 'warm', 'build', 'peak', 'after'];
const SHARE: Partial<Record<Phase, number>> = { warm: 0.28, build: 0.42, peak: 0.3 };
const BED: Record<Phase, Sound> = { settle: 'rain', warm: 'rain', build: 'breath', peak: 'heart', after: 'crackle' };
const FIXED = { settle: 14, after: 32 };
const SEEN = 'deck-flow-seen';

export function run(raw: DeckGame, link: Parameters<typeof sitDown>[0], far: boolean): void {
  const game = raw as FlowGame;
  const w = (k: string): string => game.words?.[k] ?? k;
  const box = $('flow');
  let g: Table<Flow>;
  let endAt = 0;
  let lastK = -1;
  let bed: Phase | '' = '';
  let sounds = load<boolean>('deck-bed', true) !== false;
  const el = (tag: string, cls = '', text = ''): HTMLElement => Object.assign(document.createElement(tag), { className: cls, textContent: text });
  const list = (t: Pick<Flow, 'far'>, p: 'settle' | 'after') => game[p][t.far ? 'far' : 'near'];
  const running = (t: Flow) => t.plan.length > 0 && t.at < t.plan.length;
  const here = () => g.players().slice(0, 2);
  const secs = (t: Flow, i = t.at): number => {
    const s = t.plan[i];
    return !s ? 0 : s[0] === 'settle' || s[0] === 'after' ? FIXED[s[0]] : (game.scenes[s[1]]?.s ?? 40);
  };
  function words(t: Flow): string {
    const s = t.plan[t.at];
    if (!s) return '';
    const text = s[0] === 'settle' || s[0] === 'after' ? (list(t, s[0])[s[1]] ?? '') : (game.scenes[s[1]]?.t ?? '');
    const [a, b] = s[2] ? [t.pair[1], t.pair[0]] : [t.pair[0], t.pair[1]];
    const under = t.pair.find((id) => id !== t.lead) ?? '';
    const call = (id: string) => (!t.lead ? (id === g.me ? link.self.name : link.nameOf(id)) : id === t.lead ? callUp(link, id) : callDown(link, id));
    const out = text.replaceAll('{a}', call(a)).replaceAll('{b}', call(b)).replaceAll('{d}', call(t.lead || a)).replaceAll('{s}', call(under));
    return out.charAt(0).toUpperCase() + out.slice(1);
  }

  /** The whole night, worked out once: the time goes to three parts, and each part rises. */
  function plan(t: Flow, pair: string[]): Step[] {
    const out = sheetOut();
    const have = (id: string) => (id === g.me ? myself()?.have : themNow(id)?.have) ?? [];
    const seen = new Set(load<number[]>(SEEN, []) ?? []);
    const steps: Step[] = list(t, 'settle').map((_, i) => ['settle', i, 0]);
    let turn = pick(2);
    const under = pair[0] === t.lead ? 1 : 0;
    const used: number[] = [];
    for (const p of ['warm', 'build', 'peak'] as const) {
      const ok = game.scenes
        .map((s, i) => ({ s, i }))
        .filter(({ s }) => inPart(s, p, t.heat) && (s.far === undefined || (s.far === 1) === t.far) && (s.w !== 'l' || !!t.lead) && fits(s.t, out))
        // Something they need: whoever does it has it, or either of them in one room
        .filter(({ s }) => !s.need || (t.far ? pair.every((id) => have(id).includes(s.need!)) : pair.some((id) => have(id).includes(s.need!))))
        .map((x) => ({ ...x, r: Math.random() + (seen.has(x.i) ? 1 : 0) + (used.includes(x.i) ? 2 : 0) - (t.lead && x.s.w === 'l' ? 0.35 : 0) }))
        .sort((x, y) => x.r - y.r);
      let time = t.mins * 60 * SHARE[p]!;
      const mine: { s: Scene; i: number }[] = [];
      // A long night goes round the pile again, stretched, rather than running dry
      for (let k = 0; time > 0 && ok.length && k < ok.length * 2; k++) {
        const x = ok[k % ok.length];
        mine.push(x);
        time -= x.s.s;
      }
      const first = mine.slice(0, ok.length).sort((x, y) => x.s.h - y.s.h);
      for (const x of [...first, ...mine.slice(ok.length)]) {
        steps.push([p, x.i, t.lead && x.s.w !== 'b' ? under : turn]);
        if (x.s.w === 'o') turn = 1 - turn;
        used.push(x.i);
      }
    }
    save(SEEN, [...[...seen].filter((i) => !used.includes(i)), ...used].slice(-Math.floor(game.scenes.length / 2)));
    return [...steps, ...list(t, 'after').map((_, i) => ['after', i, 0] as Step)];
  }
  const move = (by: number, held = false): void => {
    const t = g.table;
    const at = Math.max(0, Math.min(t.plan.length, t.at + by));
    g.share({ at, k: t.k + 1, left: secs(t, at), held });
  };
  const leftNow = () => Math.max(1, Math.round((endAt - Date.now()) / 1000));
  /** Stay on this card, or go on from where it was. */
  const stay = (): void => {
    const t = g.table;
    if (!running(t) || isStopped()) return;
    g.share({ held: !t.held, k: t.k + 1, left: t.held ? Math.max(8, t.left) : leftNow() });
  };

  // ---------- Before the night ----------
  function setup(t: Flow): void {
    document.body.classList.remove('flowing');
    const ids = here();
    const two = ids.length > 1;
    const row = (label: string, items: [string, boolean, () => void][]) => {
      const r = el('div', 'flow-row');
      const h = el('div', 'heat');
      h.setAttribute('role', 'group');
      h.ariaLabel = label;
      for (const [name, on, act] of items) {
        const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name });
        b.setAttribute('aria-pressed', String(on));
        b.addEventListener('click', act);
        h.append(b);
      }
      r.append(el('small', '', label), h);
      return r;
    };
    const set = (c: Partial<Flow>) => g.share({ ...c, ready: [] });
    const lead = ids.includes(t.lead) ? t.lead : t.chose ? '' : likesToLead(link, ids);
    const go = Object.assign(document.createElement('button'), { type: 'button', className: 'go', id: 'flow-go', disabled: !two || t.ready.includes(g.me) });
    go.textContent = !two ? w('alone') : t.ready.includes(g.me) ? w('waiting').replace('{n}', ids.filter((id) => !t.ready.includes(id)).map((id) => link.nameOf(id)).join(', ')) : w('ready');
    go.addEventListener('click', () => {
      // This tap is also what lets this device make sound later
      if (sounds) play('rain', 'sway', 0.3);
      awake(true);
      const ready = [...new Set([...g.table.ready.filter((id) => here().includes(id)), g.me])];
      const now = { ...g.table, lead };
      if (here().every((id) => ready.includes(id)) && here().length > 1) {
        const pair = here();
        g.share({ lead, chose: true, ready, pair, plan: plan(now, pair), at: 0, k: g.table.k + 1, left: FIXED.settle, held: false });
      } else g.share({ lead, chose: true, ready });
    });
    box.replaceChildren(
      el('h2', '', game.title),
      el('p', 'said', w('once')),
      go,
      row(w('long'), LENGTHS.map((n) => [w('mins').replace('{n}', String(n)), t.mins === n, () => (save('deck-flow-mins', n), set({ mins: n }))])),
      row(w('heat'), (game.heats ?? []).map((h) => [h.name, t.heat === Number(h.id), () => (save('deck-flow-heat', Number(h.id)), set({ heat: Number(h.id) }))])),
      ...(two ? [row(w('lead'), [...ids.map((id): [string, boolean, () => void] => [id === g.me ? w('you') : link.nameOf(id), lead === id, () => set({ lead: id, chose: true })]), [w('nobody'), !lead, () => set({ lead: '', chose: true })]])] : []),
      el('div', 'flow-two'),
      row(w('read'), [[w('on'), reading(), () => (setReading(true), setup(g.table))], [w('off'), !reading(), () => (setReading(false), setup(g.table))]]),
      row(w('sound'), [[w('on'), sounds, () => (save('deck-bed', (sounds = true)), setup(g.table))], [w('off'), !sounds, () => (save('deck-bed', (sounds = false)), silence(), setup(g.table))]]),
      ...(reading() && !canRead() ? [el('p', 'said', w('novoice'))] : []),
    );
    const last = box.querySelector('.flow-two')!;
    last.append(...[...box.querySelectorAll('.flow-two ~ .flow-row')]);
  }

  // ---------- The night ----------
  function scene(t: Flow, fresh: boolean): void {
    const p = t.plan[t.at][0];
    document.body.classList.add('flowing');
    document.body.dataset.phase = p;
    document.body.classList.toggle('held', t.held);
    let stage = box.querySelector<HTMLElement>('.scene');
    if (!stage) {
      stage = el('section', 'scene');
      stage.id = 'scene';
      const text = Object.assign(el('p', 'scene-text'), { id: 'deal-text' });
      text.ariaLive = 'polite';
      const skip = Object.assign(document.createElement('button'), { type: 'button', className: 'scene-skip', id: 'flow-skip', textContent: w('skip') });
      skip.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!isStopped()) move(1);
      });
      stage.append(el('i', 'glow'), text, el('p', 'scene-hint'), skip, el('i', 'scene-line'));
      stage.addEventListener('click', stay);
      box.replaceChildren(stage);
      fresh = true;
    }
    if (fresh) {
      const line = words(t);
      const text = stage.querySelector<HTMLElement>('.scene-text')!;
      text.classList.remove('in');
      window.setTimeout(() => {
        text.textContent = line;
        text.classList.add('in');
        say(line);
        navigator.vibrate?.(60);
      }, text.textContent ? 900 : 0);
      if (sounds && bed !== p) play(BED[p], 'sway', p === 'peak' ? 0.45 : 0.3);
      bed = p;
    }
    stage.querySelector('.scene-hint')!.textContent = t.held ? w('stay') : t.at < 4 ? w('hint') : '';
    const bar = stage.querySelector<HTMLElement>('.scene-line')!;
    const all = secs(t) || 1;
    bar.getAnimations().forEach((a) => a.cancel());
    const from = Math.min(1, t.left / all);
    bar.style.transform = `scaleX(${from})`;
    if (!t.held) bar.animate([{ transform: `scaleX(${from})` }, { transform: 'scaleX(0)' }], { duration: t.left * 1000, fill: 'forwards' });
  }
  function end(): void {
    document.body.classList.remove('flowing');
    silence();
    awake(false);
    bed = '';
    const again = Object.assign(document.createElement('button'), { type: 'button', className: 'go', id: 'flow-again', textContent: w('again') });
    again.addEventListener('click', () => g.share({ plan: [], ready: [], at: 0, k: g.table.k + 1 }));
    box.replaceChildren(el('h2', '', w('done')), again);
  }
  g = sitDown<Flow>(link, {
    start: { far, mins: load<number>('deck-flow-mins', 30) ?? 30, heat: load<number>('deck-flow-heat', 2) ?? 2, lead: '', chose: false, ready: [], pair: [], plan: [], at: 0, k: 0, left: 0, held: false },
    valid: (t) => {
      const ids = (v: unknown) => Array.isArray(v) && v.length <= 12 && v.every((x) => typeof x === 'string' && x.length < 80);
      return typeof t.far === 'boolean' && LENGTHS.includes(t.mins as number) && [1, 2, 3].includes(t.heat as number) && typeof t.lead === 'string' && typeof t.chose === 'boolean' && ids(t.ready) && ids(t.pair) && Array.isArray(t.plan) && t.plan.length <= 200 && t.plan.every((s) => Array.isArray(s) && PHASES.includes(s[0]) && Number.isInteger(s[1]) && s[1] >= 0 && s[1] < game.scenes.length && (s[2] === 0 || s[2] === 1)) && Number.isInteger(t.at) && (t.at as number) >= 0 && Number.isInteger(t.k) && Number.isFinite(t.left) && (t.left as number) >= 0 && (t.left as number) < 3600 && typeof t.held === 'boolean';
    },
    show: (g2, was) => {
      g = g2;
      const t = g.table;
      farButtons(t.far);
      $('turn').textContent = '';
      if (!t.plan.length) return setup(t);
      if (!running(t)) return void (was && was.at === t.at && box.querySelector('#flow-again') ? 0 : end());
      const changed = t.k !== lastK;
      if (!changed) return;
      lastK = t.k;
      endAt = Date.now() + t.left * 1000;
      scene(t, !was || was.at !== t.at || !was.plan.length);
    },
  });
  onFar(g, { plan: [], ready: [], at: 0 });
  onPeople(() => !g.table.plan.length && setup(g.table));
  window.speechSynthesis?.addEventListener?.('voiceschanged', () => !g.table.plan.length && setup(g.table));
  window.setInterval(() => {
    const t = g.table;
    if (!running(t) || t.held || isStopped()) return;
    // Someone left the table: hold the card until they are back
    if (t.pair.some((id) => !g.players().includes(id))) return void (g.players()[0] === g.me && g.share({ held: true, k: t.k + 1, left: leftNow() }));
    if (g.players()[0] === g.me && Date.now() >= endAt) move(1);
  }, 400);
  addEventListener('keydown', (e) => {
    if (!running(g.table) || (e.target as HTMLElement).closest('button')) return;
    if (e.code === 'Space') stay();
    else if (e.code === 'ArrowRight') move(1);
    else return;
    e.preventDefault();
  });
  // Slow: stay here, and what comes next is from the softer part
  whenSlowed(() => {
    const t = g.table;
    if (!running(t) || g.players()[0] !== g.me) return;
    clink(0.1, 0.7);
    const now = t.plan[t.at][0];
    const plan2 = now !== 'peak' && now !== 'build' ? t.plan : [...t.plan.slice(0, t.at + 1), ...t.plan.filter((s, i) => i < t.at && s[0] === 'warm').slice(-2), ...t.plan.slice(t.at + 1)];
    g.share({ plan: plan2, held: true, k: t.k + 1, left: t.held ? t.left : leftNow() });
  });
  whenStopped(() => {
    hush();
    silence();
    awake(false);
    bed = '';
    lastK = -1;
    document.body.classList.remove('flowing');
    // Straight to looking after each other, never back into the middle
    const t = g.table;
    if (!running(t)) return;
    const at = t.plan.findIndex((s) => s[0] === 'after');
    if (g.players()[0] === g.me) g.share({ at, held: true, k: t.k + 1, left: FIXED.after });
  });
}
