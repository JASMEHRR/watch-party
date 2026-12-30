// A deck list: everyone marks each line, on their own screen. Answers stay on each screen until everyone has pressed
// Show; then each screen shows only what everyone said yes or maybe to. A no is never shown to anyone.
import { $, clink, load, save } from './gamekit';
import { farButtons, onFar, sitDown, type Base, type DeckGame, type Table as Seat } from './deck-table';

interface Table extends Base {
  /** Bumped by Start over, so old answers are let go everywhere. */
  round: number;
  far: boolean;
}
type Answers = Record<string, number>;
const YES = 2;
const MAYBE = 1;
const NO = 0;
export function run(game: DeckGame, link: Parameters<typeof sitDown>[0]): void {
  const listFor = (far: boolean) => (far ? game.far?.sets : undefined) ?? game.sets ?? [];
  let MATCH = listFor(load<boolean>('deck-far', true) !== false);
  /** A sheet keeps your answers on this device, between visits. */
  const keep = game.tags ? `deck-sheet-${game.id}` : '';
  let mine: Answers = keep ? (load<Answers>(keep, {}) ?? {}) : {};
  let set = MATCH[0]?.id ?? '';
  /** What the others sent once they pressed Show, by person, for this round. */
  const theirs = new Map<string, Answers>();
  let shown = false;
  let keys = new Set<string>();
  let total = 0;
  const useList = (far: boolean) => {
    MATCH = listFor(far);
    keys = new Set(MATCH.flatMap((s) => s.items.map((_, i) => `${s.id}:${i}`)));
    total = keys.size;
    if (!MATCH.some((s) => s.id === set)) set = MATCH[0]?.id ?? '';
  };
  useList(load<boolean>('deck-far', true) !== false);

  function sets(g: Seat<Table>): void {
    $('sets').replaceChildren(
      ...MATCH.map((s) => {
        const b = document.createElement('button');
        b.type = 'button';
        const done = s.items.filter((_, i) => `${s.id}:${i}` in mine).length;
        b.textContent = `${s.name} ${done}/${s.items.length}`;
        b.setAttribute('aria-pressed', String(s.id === set));
        b.addEventListener('click', () => {
          set = s.id;
          draw(g);
        });
        return b;
      }),
    );
  }
  function draw(g: Seat<Table>): void {
    sets(g);
    const s = MATCH.find((x) => x.id === set)!;
    $('asks').replaceChildren(
      ...s.items.map((text, i) => {
        const k = `${s.id}:${i}`;
        const li = document.createElement('li');
        li.append(Object.assign(document.createElement('span'), { textContent: text }));
        const row = document.createElement('div');
        row.className = 'ynm';
        for (const [v, label] of [
          [YES, 'Yes'],
          [MAYBE, 'Maybe'],
          [NO, 'No'],
        ] as const) {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = label;
          b.dataset.v = String(v);
          b.setAttribute('aria-pressed', String(mine[k] === v));
          b.disabled = shown;
          b.addEventListener('click', () => {
            mine = { ...mine, [k]: v };
            if (keep) save(keep, mine);
            clink(0.15, v === YES ? 1.4 : v === MAYBE ? 1.1 : 0.8);
            draw(g);
          });
          row.append(b);
        }
        li.append(row);
        return li;
      }),
    );
    const n = Object.keys(mine).length;
    const others = g.players().filter((id) => id !== g.me);
    const waiting = others.filter((id) => !theirs.has(id));
    $('progress').textContent = shown ? (waiting.length ? `Waiting for ${waiting.map(g.nameOf).join(', ')} to press Show` : '') : `${n} of ${total} marked`;
    $('reveal').textContent = shown ? 'Start over' : 'Show our matches';
    $<HTMLButtonElement>('reveal').disabled = !shown && n === 0;
    const ready = shown && others.length > 0 && !waiting.length;
    $('matches').hidden = !ready;
    $('asks').hidden = ready;
    $('sets').hidden = ready;
    $('match-note').hidden = ready;
    if (ready) {
      const all = [mine, ...others.map((id) => theirs.get(id)!)];
      const both = [...keys].filter((k) => all.every((a) => a[k] === YES || a[k] === MAYBE));
      const h = Object.assign(document.createElement('h2'), { textContent: both.length ? `You match on ${both.length}` : 'No matches this time' });
      const ul = document.createElement('ul');
      for (const k of both.sort((a, b) => all.filter((x) => x[b] === YES).length - all.filter((x) => x[a] === YES).length)) {
        const [sid, i] = k.split(':');
        const s2 = MATCH.find((x) => x.id === sid)!;
        const li = document.createElement('li');
        const sure = all.every((a) => a[k] === YES);
        li.append(Object.assign(document.createElement('span'), { textContent: s2.items[Number(i)] }), Object.assign(document.createElement('small'), { textContent: sure ? 'Everyone said yes' : 'Yes and maybe' }));
        li.classList.toggle('sure', sure);
        ul.append(li);
      }
      const foot = [Object.assign(document.createElement('p'), { className: 'said', textContent: 'Anything someone said no to is not shown.' })];
      if (game.tags) {
        // The other games leave out what not everyone wanted. Only patterns are kept, never anyone's answers.
        const want = new Set(both.map((k) => MATCH.find((x) => x.id === k.split(':')[0])?.items[Number(k.split(':')[1])]));
        const no = Object.entries(game.tags)
          .filter(([item]) => MATCH.some((s) => s.items.includes(item)) && !want.has(item))
          .map(([, r]) => r);
        save('deck-agreed', { no, at: Date.now() });
        if (game.words?.saved) foot.push(Object.assign(document.createElement('p'), { className: 'said', textContent: game.words.saved }));
      }
      $('matches').replaceChildren(h, ul, ...foot);
    }
  }
    const isAnswers = (v: unknown): v is Answers => !!v && typeof v === 'object' && Object.entries(v).every(([k, x]) => keys.has(k) && (x === YES || x === MAYBE || x === NO));


  $('match-note').textContent = game.note ?? '';
  const g = sitDown<Table>(link, {
    start: { round: 0, far: load<boolean>('deck-far', true) !== false },
    valid: (t) => Number.isInteger(t.round) && typeof t.far === 'boolean',
    show: (g2, was) => {
      farButtons(g2.table.far);
      if (!was || was.far !== g2.table.far) useList(g2.table.far);
      if (was && (was.round !== g2.table.round || was.far !== g2.table.far)) {
        if (!keep) mine = {};
        theirs.clear();
        shown = false;
      }
      draw(g2);
    },
    hear: (g2, m, from) => {
      if (m.t === 'ans' && m.round === g2.table.round && isAnswers(m.a)) theirs.set(from, m.a);
      // Someone who pressed Show after me needs mine too
      if (m.t === 'ans' && shown && m.back !== true) g2.send({ t: 'ans', round: g2.table.round, a: mine, back: true }, from);
    },
  });
  onFar(g, () => ({ round: g.table.round + 1 }));
  document.getElementById('forget')?.addEventListener('click', () => {
    if (!confirm(game.words?.['forget-sure'] ?? '')) return;
    mine = {};
    if (keep) save(keep, {});
    save('deck-agreed', null);
    shown = false;
    draw(g);
  });
  $('reveal').addEventListener('click', () => {
    if (shown) return g.share({ round: g.table.round + 1 });
    shown = true;
    g.send({ t: 'ans', round: g.table.round, a: mine });
    draw(g);
  });
}
