// A deck list: everyone marks each line, on their own screen. Answers stay on each screen until everyone has pressed
// Show; then each screen shows only what everyone said yes or maybe to. A no is never shown to anyone.
import { $, clink, load, save } from './gamekit';
import { choices, steps, type Page, type Steps } from './deck-steps';
import { farButtons, onFar, openGame, sitDown, type Base, type Deck, type DeckGame, type Table as Seat } from './deck-table';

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

  // A sheet goes one topic at a time: all of it, some of it, or none of it. Only "some" opens the single lines.
  const form = $('asks').parentElement!.querySelector<HTMLElement>('#sheet');
  const w = (k: string, or: string): string => game.words?.[k] ?? or;
  const opened = new Set<string>();
  let walk: Steps | null = null;
  function sheet(g: Seat<Table>): void {
    if (!form || walk) return;
    const put = (a: Answers) => {
      mine = { ...mine, ...a };
      save(keep, mine);
    };
    const pages = (): Page[] =>
      MATCH.map((s) => {
        const ks = s.items.map((_, i) => `${s.id}:${i}`);
        const is = (v: number) => ks.every((k) => mine[k] === v);
        const some = opened.has(s.id) || (ks.some((k) => k in mine) && !is(YES) && !is(NO));
        const all = (v: number) => {
          opened.delete(s.id);
          put(Object.fromEntries(ks.map((k) => [k, v])));
          clink(0.2, v ? 1.3 : 0.9);
          window.setTimeout(() => (s === MATCH.at(-1) ? walk!.go() : walk!.go(1)), 200);
        };
        return {
          title: s.name,
          why: w('sheet-why', ''),
          ok: () => some || is(YES) || is(NO),
          next: s === MATCH.at(-1) ? w('sheet-show', 'Show our matches') : undefined,
          body: () => {
            const box = document.createElement('div');
            box.className = 'sheet-page';
            const on = some ? 'some' : is(YES) ? 'yes' : is(NO) ? 'no' : '';
            box.append(
              Object.assign(document.createElement('p'), { className: 'sheet-what', textContent: s.items.join(' · ') }),
              choices([{ id: 'yes', name: w('sheet-all', 'All of it') }, { id: 'some', name: w('sheet-some', 'Some of it') }, { id: 'no', name: w('sheet-none', 'None of it') }], [on], false, ([x]) => {
                if (x !== 'some') return all(x === 'yes' ? YES : NO);
                opened.add(s.id);
                // From "all" or "none" the lines start blank again
                if (is(YES) || is(NO)) {
                  for (const k of ks) delete mine[k];
                  put({});
                }
                walk!.go();
              }),
            );
            if (some) {
              const ol = document.createElement('ol');
              ol.className = 'asks';
              ol.append(...s.items.map((text, i) => ask(text, ks[i], () => undefined)));
              box.append(Object.assign(document.createElement('p'), { className: 'said', textContent: w('sheet-blank', '') }), ol);
            }
            return box;
          },
        };
      });
    walk = steps(form, {}, pages, () => reveal(g));
  }
  /** One line with Yes, Maybe and No. */
  function ask(text: string, k: string, then: () => void): HTMLElement {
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
        for (const x of row.querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b));
        clink(0.15, v === YES ? 1.4 : v === MAYBE ? 1.1 : 0.8);
        then();
      });
      row.append(b);
    }
    li.append(row);
    return li;
  }
  function reveal(g: Seat<Table>): void {
    if (shown) return g.share({ round: g.table.round + 1 });
    shown = true;
    g.send({ t: 'ans', round: g.table.round, a: mine });
    draw(g);
  }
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
    sheet(g);
    if (!form) sets(g);
    const s = MATCH.find((x) => x.id === set)!;
    if (!form) $('asks').replaceChildren(
      ...s.items.map((text, i) => ask(text, `${s.id}:${i}`, () => draw(g))),
    );
    const n = Object.keys(mine).length;
    const others = g.players().filter((id) => id !== g.me);
    const waiting = others.filter((id) => !theirs.has(id));
    $('progress').textContent = shown ? (waiting.length ? `Waiting for ${waiting.map(g.nameOf).join(', ')} to press Show` : '') : `${n} of ${total} marked`;
    $('reveal').textContent = shown ? 'Start over' : 'Show our matches';
    $<HTMLButtonElement>('reveal').disabled = !shown && n === 0;
    const ready = shown && others.length > 0 && !waiting.length;
    if (form) {
      form.hidden = shown;
      $('reveal').parentElement!.hidden = !shown;
      $('forget').hidden = !ready;
      $('reveal').textContent = w('sheet-change', 'Change my answers');
    }
    $('matches').hidden = !ready;
    $('asks').hidden = ready;
    $('sets').hidden = ready;
    $('match-note').hidden = ready || !!form;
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
        const agreed = new Set(both.map((k) => MATCH.find((x) => x.id === k.split(':')[0])?.items[Number(k.split(':')[1])]));
        const no = Object.entries(game.tags)
          .filter(([item]) => MATCH.some((s) => s.items.includes(item)) && !agreed.has(item))
          .map(([, r]) => r);
        save('deck-agreed', { no, at: Date.now() });
        // What to play now, and why: the game they came for first
        const nexts = (link.deck as Deck | null)?.sheet;
        const want = sessionStorage.getItem('deck-want') ?? '';
        const list = [...(nexts?.next ?? [])].sort((x, y) => Number(y.id === want) - Number(x.id === want)).slice(0, 4);
        if (list.length) {
          const box = document.createElement('div');
          box.className = 'play-next';
          box.append(Object.assign(document.createElement('h3'), { textContent: nexts?.nextTitle ?? '' }));
          for (const x of list) {
            const b = Object.assign(document.createElement('button'), { type: 'button', className: x === list[0] ? 'go' : '' });
            b.append(Object.assign(document.createElement('span'), { textContent: (link.deck as Deck).games.find((y) => y.id === x.id)?.title ?? '' }), Object.assign(document.createElement('small'), { textContent: x.why }));
            b.addEventListener('click', () => openGame(x.id));
            box.append(b);
          }
          foot.unshift(box);
        }
        if (game.words?.saved) foot.push(Object.assign(document.createElement('p'), { className: 'said', textContent: game.words.saved }));
      }
      if (form) {
        // Where to play comes before the long list
        const d = document.createElement('details');
        d.append(Object.assign(document.createElement('summary'), { textContent: w('sheet-list', 'See the list') }), ul);
        $('matches').replaceChildren(h, foot[0], d, ...foot.slice(1));
      } else $('matches').replaceChildren(h, ul, ...foot);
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
        walk = null;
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
    walk = null;
    draw(g);
  });
  $('reveal').addEventListener('click', () => reveal(g));
}
