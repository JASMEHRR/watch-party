// One roll fills every row of a board at once, the same on every screen. One of the two is in charge: the other one
// rolls, and then whoever is in charge decides. They can change any row, lock it, roll it again, keep the result to
// themselves and show it row by row, run the clock, and say whether it was good. The other one can beg to change a
// row, spend points to strike one out, or try double or nothing. Stop still ends everything for both.
import { $, bad, clink, good, knock, load, save } from './gamekit';
import { farButtons, fits, onFar, pick, sheetOut, sitDown, unseen, isSeen, type Base, type DeckGame, type Table } from './deck-table';
import { dropped, myself, onPeople, rateBar, themNow } from './deck-me';
import { askLead, callDown, callUp } from './deck-roles';
import { secondsIn } from './deck-stakes';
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
  top: string;
  board: string;
  got: number[];
  /** Rows that stay through the next roll. */
  lock: number[];
  /** Rows struck out: they do not have to be done. */
  off: number[];
  /** Kept from the one who follows, but for the rows in shown. */
  quiet: boolean;
  shown: number[];
  rolls: number;
  /** The row they beg to change, or -1. */
  beg: number;
  said: '' | 'yes' | 'no' | 'over';
  twice: '' | 'double' | 'free';
  points: number;
  until: number;
  seen: string[];
}
const STRIKE = 3;
const textOf = (x: Row['items'][number] | undefined): string => (typeof x === 'string' ? x : (x?.t ?? ''));
const rowsList = (v: unknown): v is number[] => Array.isArray(v) && v.length <= 20 && v.every((x) => Number.isInteger(x) && x >= 0 && x < 20);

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
  const box = $('rows');
  let out = sheetOut();
  let spin = 0;
  let clockEl: HTMLElement | null = null;
  const el = (tag: string, cls = '', text = ''): HTMLElement => Object.assign(document.createElement(tag), { className: cls, textContent: text });
  const btn = (text: string, on: () => void, cls = '', off = false): HTMLButtonElement => {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: cls, textContent: text, disabled: off });
    b.addEventListener('click', on);
    return b;
  };
  let g: Table<Rows>;
  const top = () => (g.players().includes(g.table.top) ? g.table.top : '');
  const under = () => g.players().find((id) => id !== top()) ?? '';
  const ok = (row: Row, far0: boolean) => (i: number) => {
    const x = row.items[i];
    const need = typeof x === 'object' ? x.need : undefined;
    const close = typeof x === 'object' && !!x.close;
    const have = under() === g.me ? myself()?.have : (themNow(under())?.have ?? myself()?.have);
    return (!close || !far0) && (!need || !!have?.includes(need)) && fits(textOf(x), out) && !dropped(textOf(x));
  };
  const toggle = (list: number[], k: number) => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);
  /** Rolls the rows in which; every other row stays as it is. */
  const roll = (which: (k: number) => boolean, more: Partial<Rows> = {}): void => {
    const t = g.table;
    out = sheetOut();
    let seen = t.seen;
    const got = boardOf(t).rows.map((r, k) => {
      if (t.got.length && !which(k)) return t.got[k];
      const u = unseen(seen, `${t.board}${k}`, r.items.length, ok(r, t.far));
      seen = u.seen;
      return u.i;
    });
    g.share({ got, seen, rolls: t.rolls + 1, beg: -1, said: '', until: 0, ...more });
  };
  const seconds = (t: Rows): number => secondsIn(textOf(boardOf(t).rows[0]?.items[t.got[0]])) * (t.twice === 'double' ? 2 : 1);

  function render(was: Rows | null): void {
    const t = g.table;
    const b = boardOf(t);
    const pair = g.players().length > 1;
    farButtons(t.far);
    clockEl = null;
    window.clearInterval(spin);
    if (!pair || !top()) {
      $('turn').textContent = '';
      document.body.classList.remove('rolled');
      box.replaceChildren(el('h2', '', pair ? w('who', 'Who is in charge tonight?') : w('alone', 'Waiting for the other one')), ...(pair ? [askLead(link, g.players(), (id) => g.share({ top: id, got: [], lock: [], off: [], shown: [] }), w('fits', '')), el('p', 'said', w('who-why', ''))] : []));
      return;
    }
    const lead = top() === g.me;
    const up = callUp(link, top());
    const down = callDown(link, under());
    const put = (s: string) => s.replaceAll('{d}', up).replaceAll('{s}', down);
    $('turn').textContent = `${lead ? put(w('you-lead', 'You lead {s}')) : put(w('leads', '{d} leads you'))} · ${t.points} ${w('coins', 'points')}`;
    const rolled = t.got.length === b.rows.length;
    const blind = (k: number) => rolled && t.quiet && !t.shown.includes(k);

    const boards = el('div', 'heat');
    boards.id = 'boards';
    for (const x of game.boards) {
      const y = btn(x.name, () => g.share({ board: x.id, got: [], lock: [], off: [], shown: [], beg: -1, said: '', twice: '', until: 0 }), '', !lead);
      y.dataset.board = x.id;
      y.setAttribute('aria-pressed', String(x.id === b.id));
      boards.append(y);
    }

    const list = el('ol', 'rows');
    b.rows.forEach((r, k) => {
      const li = el('li', [t.lock.includes(k) ? 'kept' : '', t.off.includes(k) ? 'off' : '', t.beg === k ? 'begged' : '', lead && blind(k) ? 'blind' : ''].filter(Boolean).join(' '));
      li.append(el('small', '', r.name));
      const tools = el('span', 'row-tools');
      const tool = (label: string, act: () => void, on = false) => {
        const x = btn(label, act);
        x.ariaLabel = `${label}: ${r.name}`;
        x.setAttribute('aria-pressed', String(on));
        tools.append(x);
      };
      if (rolled && lead) {
        // Any row can be set by hand
        const s = document.createElement('select');
        s.ariaLabel = `${w('set', 'Choose')}: ${r.name}`;
        r.items.forEach((x, i) => (ok(r, t.far)(i) || i === t.got[k]) && s.append(new Option(textOf(x), String(i), false, i === t.got[k])));
        s.addEventListener('change', () => g.share({ got: g.table.got.map((x, i) => (i === k ? Number(s.value) : x)), until: k ? g.table.until : 0 }));
        li.append(s);
        if (blind(k)) tool(w('show', 'Show'), () => g.share({ shown: [...t.shown, k] }));
        tool(w('one', 'Again'), () => roll((x) => x === k));
        tool(w('lock', 'Lock'), () => g.share({ lock: toggle(t.lock, k) }), t.lock.includes(k));
      } else {
        li.append(el('b', '', blind(k) ? '• • •' : rolled ? textOf(r.items[t.got[k]]) : '…'));
        if (rolled && !blind(k) && !t.off.includes(k)) {
          if (t.beg < 0 && !t.said) tool(w('please', 'Please?'), () => g.share({ beg: k }));
          if (t.points >= STRIKE) tool(`${w('strike', 'Skip')} · ${STRIKE}`, () => g.share({ off: [...t.off, k], points: t.points - STRIKE }));
        }
      }
      if (tools.childElementCount) li.append(tools);
      list.append(li);
    });

    const more = el('p', 'said');
    more.id = 'rows-more';
    more.ariaLive = 'polite';
    more.textContent = [
      t.beg >= 0 ? put(lead ? w('begs', '{s} begs to change this row:') : w('begged', 'You asked {d} to change:')) + ` ${b.rows[t.beg]?.name}` : '',
      t.said === 'yes' ? put(w('allowed', '{d} said yes.')) : t.said === 'no' ? put(w('refused', '{d} said no.')) : t.said === 'over' ? put(w('over', '{d} was not pleased. From the start.')) : '',
      t.twice === 'double' ? w('double', 'Double. Every number counts twice.') : t.twice === 'free' ? w('nothing', 'Free. You may skip the last row.') : '',
      !rolled ? (lead ? put(w('wait-roll', 'Pick a board. {s} rolls, you decide.')) : put(w('do-roll', 'Your roll. {d} decides what stays.'))) : lead && t.quiet && t.shown.length < b.rows.length ? put(w('hiding', '{s} sees only the rows you show.')) : '',
    ].filter(Boolean).join(' ');

    const acts = el('div', 'modes rows-acts');
    const id = (x: HTMLButtonElement, name: string) => Object.assign(x, { id: name });
    if (lead) {
      if (t.beg >= 0) acts.append(btn(w('grant', 'Yes, roll it again'), () => roll((x) => x === t.beg, { said: 'yes' }), 'go'), btn(w('deny', 'No'), () => g.share({ beg: -1, said: 'no' })));
      else if (rolled) {
        const secs = seconds(t);
        if (secs) {
          clockEl = el('strong', 'clock');
          acts.append(clockEl, id(btn(t.until ? w('restart', 'Start again') : w('start', 'Start the clock'), () => g.share({ until: Date.now() + seconds(g.table) * 1000 })), 'clock-go'));
          if (t.until) acts.append(btn(w('longer', '30 seconds more'), () => g.share({ until: Math.max(Date.now(), g.table.until) + 30_000 })));
        }
        acts.append(
          id(btn(w('good', 'Good. Done.'), () => {
            good();
            g.share({ got: [], off: [], shown: [], beg: -1, said: '', twice: '', until: 0, points: t.points + 2 });
          }, 'go'), 'next'),
          id(btn(w('again-all', 'Do it over'), () => {
            bad();
            g.share({ said: 'over', until: 0 });
          }), 'over'),
          id(btn(w('reroll', 'Roll the rest again'), () => roll((x) => !t.lock.includes(x), { off: [], shown: [] })), 'reroll'),
        );
      }
      if (!rolled || t.quiet) {
        const q = id(btn(w('quiet', 'Keep it secret'), () => g.share({ quiet: !t.quiet, shown: [] })), 'quiet');
        q.setAttribute('aria-pressed', String(t.quiet));
        acts.append(q);
      }
    } else if (!rolled) acts.append(id(btn(w('roll', 'Roll'), () => roll((k) => !t.lock.includes(k), { points: t.points + daily(), off: [], shown: [], twice: '' }), 'go'), 'roll'));
    else {
      if (t.until) acts.append((clockEl = el('strong', 'clock')));
      if (!t.twice && !t.quiet) acts.append(id(btn(w('gamble', 'Double or nothing'), () => {
        g.share({ twice: pick(2) ? 'double' : 'free', until: 0 });
        clink(0.5);
      }), 'gamble'));
    }
    document.body.classList.toggle('rolled', rolled);
    const kids: HTMLElement[] = [boards, more, list, acts];
    if (rolled && lead) kids.push(rateBar(() => textOf(b.rows[2]?.items[t.got[2]])));
    // A list someone is choosing from stays as it is until they are done
    if (box.contains(document.activeElement) && document.activeElement instanceof HTMLSelectElement && was && was.seq === t.seq) return;
    box.replaceChildren(...kids);
    clock();

    // The rows that changed land one after the other, top to bottom
    if (!lead && was && was.rolls !== t.rolls && rolled && !matchMedia('(prefers-reduced-motion: reduce)').matches && !document.body.classList.contains('calm')) {
      const cells = [...list.querySelectorAll<HTMLElement>('b')].map((c, i) => ({ c, i, end: c.textContent })).filter(({ i }) => !blind(i) && was.got[i] !== t.got[i]);
      let n = 0;
      spin = window.setInterval(() => {
        n++;
        cells.forEach(({ c, i, end }, at) => (c.textContent = n >= (at + 1) * 5 ? end : textOf(b.rows[i].items[pick(b.rows[i].items.length)])));
        knock(0.12, 420 + n * 14, 0.03);
        if (n >= cells.length * 5) window.clearInterval(spin);
      }, 70);
    }
  }
  let rang = 0;
  function clock(): void {
    if (!clockEl) return;
    const t = g.table;
    const left = t.until ? Math.max(0, Math.ceil((t.until - Date.now()) / 1000)) : seconds(t);
    clockEl.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    clockEl.classList.toggle('end', !!t.until && left <= 5);
    if (t.until && !left && rang !== t.until) {
      rang = t.until;
      clink(0.5, 1.6);
    }
  }
  g = sitDown<Rows>(link, {
    start: { far, top: '', board: game.boards[0].id, got: [], lock: [], off: [], quiet: false, shown: [], rolls: 0, beg: -1, said: '', twice: '', points: 3, until: 0, seen: [] },
    valid: (t) => {
      const b = game.boards.find((x) => x.id === t.board);
      return !!b && typeof t.far === 'boolean' && typeof t.top === 'string' && Array.isArray(t.got) && (t.got.length === 0 || (t.got.length === b.rows.length && t.got.every((x, i) => Number.isInteger(x) && x >= 0 && x < b.rows[i].items.length))) && rowsList(t.lock) && rowsList(t.off) && rowsList(t.shown) && Number.isInteger(t.rolls) && Number.isInteger(t.beg) && typeof t.quiet === 'boolean' && ['', 'yes', 'no', 'over'].includes(t.said as string) && ['', 'double', 'free'].includes(t.twice as string) && Number.isInteger(t.points) && (t.points as number) >= 0 && Number.isFinite(t.until) && isSeen(t.seen);
    },
    show: (g2, was) => {
      g = g2;
      render(was);
    },
  });
  onFar(g, { got: [], lock: [], off: [], shown: [], until: 0 });
  onPeople(() => render(g.table));
  window.setInterval(clock, 250);
  whenStopped(() => g.share({ got: [], lock: [], off: [], shown: [], beg: -1, said: '', twice: '', until: 0, quiet: false }));
}
