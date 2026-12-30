// One roll fills every row of a board at once, the same on every screen. Whoever rolled may keep one row and roll the
// rest again for a point; the other one may push one row up or down by one; the last row can go double or nothing.
import { $, clink, knock, load, save } from './gamekit';
import { farButtons, fits, onFar, pick, sheetOut, sitDown, turnLine, unseen, isSeen, type Base, type DeckGame, type Table } from './deck-table';
import { dropped, myself, rateBar } from './deck-me';
import { whenStopped } from './deck-safe';

interface Row {
  name: string;
  items: (string | { t: string; need?: string; close?: boolean })[];
}
export interface RowsGame extends DeckGame {
  boards: { id: string; name: string; rows: Row[] }[];
  say: Record<string, string>;
}
interface Rows extends Base {
  far: boolean;
  board: string;
  got: number[];
  keep: number;
  rolls: number;
  pushed: boolean;
  /** Only the one who rolled sees it until they are done. */
  quiet: boolean;
  twice: '' | 'double' | 'free';
  points: number;
  seen: string[];
}
const textOf = (x: Row['items'][number] | undefined): string => (typeof x === 'string' ? x : (x?.t ?? ''));

/** The first roll of each day brings two points. */
function daily(): number {
  const day = new Date().toDateString();
  if (load<string>('deck-rolled', '') === day) return 0;
  save('deck-rolled', day);
  return 2;
}

export function run(raw: DeckGame, link: Parameters<typeof sitDown>[0], far: boolean): void {
  const game = raw as RowsGame;
  const w = (k: string, or: string): string => game.say?.[k] ?? or;
  const boardOf = (t: Pick<Rows, 'board'>) => game.boards.find((b) => b.id === t.board) ?? game.boards[0];
  let out = sheetOut();
  let spin = 0;
  const ok = (row: Row, far0: boolean) => (i: number) => {
    const x = row.items[i];
    const need = typeof x === 'object' ? x.need : undefined;
    const close = typeof x === 'object' && !!x.close;
    return (!close || !far0) && (!need || !!myself()?.have.includes(need)) && fits(textOf(x), out) && !dropped(textOf(x));
  };
  const show = (g: Table<Rows>, was: Rows | null) => {
    const t = g.table;
    const b = boardOf(t);
    turnLine(g);
    farButtons(t.far);
    for (const x of $('boards').querySelectorAll<HTMLButtonElement>('button')) {
      x.setAttribute('aria-pressed', String(x.dataset.board === b.id));
      x.disabled = !g.mine();
    }
    const rolled = t.got.length === b.rows.length;
    const hidden = rolled && t.quiet && !g.mine();
    const list = $('rows');
    list.replaceChildren(
      ...b.rows.map((r, k) => {
        const li = document.createElement('li');
        li.className = t.keep === k ? 'kept' : '';
        const v = Object.assign(document.createElement('b'), { textContent: hidden ? '• • •' : rolled ? textOf(r.items[t.got[k]]) : '…' });
        li.append(Object.assign(document.createElement('small'), { textContent: r.name }), v);
        const tools = document.createElement('span');
        tools.className = 'row-tools';
        const add = (label: string, sign: string, act: () => void, on = false) => {
          const x = Object.assign(document.createElement('button'), { type: 'button', textContent: sign, title: label, ariaLabel: `${label}: ${r.name}` });
          x.setAttribute('aria-pressed', String(on));
          x.addEventListener('click', act);
          tools.append(x);
        };
        if (rolled && g.mine()) add(w('keep', 'Keep this one'), w('keep-short', 'Keep'), () => g.share({ keep: t.keep === k ? -1 : k }), t.keep === k);
        if (rolled && !g.mine() && !t.pushed && !hidden)
          for (const [d, s] of [[-1, '▲'], [1, '▼']] as const)
            add(d < 0 ? w('up', 'Push up') : w('down', 'Push down'), s, () => {
              const can = r.items.map((_, i) => i).filter(ok(r, t.far));
              const at = can.indexOf(t.got[k]);
              const to = can[(at + d + can.length) % can.length];
              if (to === undefined) return;
              clink(0.3);
              g.share({ got: t.got.map((x, i) => (i === k ? to : x)), pushed: true });
            });
        if (tools.childElementCount) li.append(tools);
        return li;
      }),
    );
    if (rolled && !hidden) list.append(Object.assign(document.createElement('li'), { className: 'rate-row' }));
    if (rolled && !hidden) list.querySelector('.rate-row')!.append(rateBar(() => textOf(b.rows[k0].items[t.got[k0]])));
    const fresh = !!was && was.rolls !== t.rolls && rolled && !hidden;
    window.clearInterval(spin);
    if (fresh && !matchMedia('(prefers-reduced-motion: reduce)').matches && !document.body.classList.contains('calm')) {
      // Rows land one after the other, top to bottom
      const cells = [...list.querySelectorAll<HTMLElement>('li:not(.rate-row) b')];
      const final = cells.map((c) => c.textContent);
      let n = 0;
      spin = window.setInterval(() => {
        n++;
        cells.forEach((c, i) => {
          if (i === was.keep || n >= (i + 1) * 5) c.textContent = final[i];
          else c.textContent = textOf(b.rows[i].items[pick(b.rows[i].items.length)]);
        });
        knock(0.12, 420 + n * 14, 0.03);
        if (n >= cells.length * 5) window.clearInterval(spin);
      }, 70);
    }
    $('rows-more').textContent = t.twice === 'double' ? w('double', 'Double. Every number counts twice.') : t.twice === 'free' ? w('nothing', 'Free. You may skip the last row.') : '';
    const roll = $<HTMLButtonElement>('roll');
    roll.hidden = !g.mine();
    roll.textContent = rolled ? (t.keep >= 0 ? w('reroll', 'Keep that, roll the rest (1 point)') : w('again', 'Roll again (1 point)')) : w('roll', 'Roll');
    roll.disabled = rolled && t.points < 1;
    const q = $('quiet');
    q.hidden = !g.mine() || rolled;
    q.setAttribute('aria-pressed', String(t.quiet));
    $('gamble').hidden = !g.mine() || !rolled || !!t.twice;
    $('next').hidden = !g.mine() || !rolled;
    $('points').textContent = `${t.points} ${w('coins', 'points')}`;
  };
  const k0 = 2; // the row that says what to do: the one worth a like or a dislike
  const g = sitDown<Rows>(link, {
    start: { far, board: game.boards[0].id, got: [], keep: -1, rolls: 0, pushed: false, quiet: false, twice: '', points: 3, seen: [] },
    valid: (t) => {
      const b = game.boards.find((x) => x.id === t.board);
      return !!b && typeof t.far === 'boolean' && Array.isArray(t.got) && (t.got.length === 0 || (t.got.length === b.rows.length && t.got.every((x, i) => Number.isInteger(x) && x >= 0 && x < b.rows[i].items.length))) && Number.isInteger(t.keep) && Number.isInteger(t.rolls) && typeof t.pushed === 'boolean' && typeof t.quiet === 'boolean' && ['', 'double', 'free'].includes(t.twice as string) && Number.isInteger(t.points) && (t.points as number) >= 0 && isSeen(t.seen);
    },
    show,
  });
  onFar(g, { got: [], keep: -1 });
  $('boards').addEventListener('click', (e) => {
    const id = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.board;
    if (id && g.mine()) g.share({ board: id, got: [], keep: -1, twice: '', pushed: false });
  });
  $('roll').addEventListener('click', () => {
    if (!g.mine()) return;
    const t = g.table;
    out = sheetOut();
    const again = t.got.length > 0;
    if (again && t.points < 1) return;
    let seen = t.seen;
    const got = boardOf(t).rows.map((r, k) => {
      if (again && t.keep === k) return t.got[k];
      const u = unseen(seen, `${t.board}${k}`, r.items.length, ok(r, t.far));
      seen = u.seen;
      return u.i;
    });
    g.share({ got, seen, rolls: t.rolls + 1, points: t.points - (again ? 1 : 0) + daily(), pushed: false, twice: '' });
  });
  $('quiet').addEventListener('click', () => g.mine() && g.share({ quiet: !g.table.quiet }));
  $('gamble').addEventListener('click', () => {
    if (!g.mine() || g.table.twice) return;
    g.share({ twice: pick(2) ? 'double' : 'free' });
    clink(0.5);
  });
  $('next').addEventListener('click', () => g.mine() && g.share({ turn: g.next(), got: [], keep: -1, twice: '', pushed: false, points: g.table.points + 1 }));
  whenStopped(() => {
    window.clearInterval(spin);
    g.share({ got: [], keep: -1, twice: '' });
  });
}
