// Something at stake on every card: whoever's card it is did it (points) or chickened out (a forfeit, dealt to them),
// a race card names its winner, and a card that says how long gets a countdown on every screen.
// Its own small table rides beside the game's: the highest number wins, the same as the game's own.
import { $, clink, knock } from './gamekit';
import { fits, openGame, pick, sheetOut, type DeckGame } from './deck-table';
import { isStopped, whenStopped } from './deck-safe';
import type { GameLink } from './gamelink';

interface Stake {
  seq: number;
  by: string;
  /** Points per player id. */
  score: Record<string, number>;
  /** The card this verdict is for. */
  card: string;
  res: 'did' | 'out' | 'won' | null;
  /** Who it was about: the player who did it, chickened out or won. */
  who: string;
  /** The forfeit dealt, as an index, or -1. */
  fo: number;
  /** A countdown: its id and length; each screen starts it when it hears of it. */
  clock: { id: string; secs: number } | null;
  /** Who won the round, the three prizes to pick from, and the one picked. */
  win?: string;
  prizes?: number[];
  prize?: number;
}
const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty-five': 45, sixty: 60, ninety: 90 };
/** How many seconds a card asks for, if it says (30 seconds, two minutes, a minute, 90s), else 0. */
export function secondsIn(text: string): number {
  const m = /\b(\d{1,3}|a|an|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|forty-five|sixty|ninety)[ -](seconds?|secs?|minutes?|mins?)\b/i.exec(text) ?? /\b(\d{1,3})s\b/.exec(text);
  if (!m) return 0;
  const n = /^\d+$/.test(m[1]) ? Number(m[1]) : (NUM[m[1].toLowerCase()] ?? 0);
  const unit = (m[2] ?? 's').toLowerCase();
  return Math.min(3600, unit.startsWith('m') ? n * 60 : n);
}
const isRace = (text: string): boolean => /^(race|first to|who can|whoever)\b/i.test(text.trim());
const valid = (s: unknown): s is Stake => {
  const x = s as Stake;
  return !!x && Number.isInteger(x.seq) && typeof x.by === 'string' && !!x.score && typeof x.score === 'object' && Object.values(x.score).every((v) => Number.isInteger(v) && Math.abs(v) < 1e5) && typeof x.card === 'string' && x.card.length < 400 && [null, 'did', 'out', 'won'].includes(x.res) && typeof x.who === 'string' && Number.isInteger(x.fo) && (x.clock === null || (typeof x.clock?.id === 'string' && Number.isInteger(x.clock?.secs) && x.clock.secs > 0 && x.clock.secs <= 3600)) && (x.win === undefined || typeof x.win === 'string') && (x.prizes === undefined || (Array.isArray(x.prizes) && x.prizes.length <= 3 && x.prizes.every(Number.isInteger))) && (x.prize === undefined || Number.isInteger(x.prize));
};

export interface Stakes {
  /** The card now on the table, for whom (a player id), and how many points it is worth. */
  show(card: string, who: string, pts: number, treat?: boolean): void;
}
interface More {
  /** Passes the turn: called on the screen that said how a card went, a moment later. */
  pass?: () => void;
  /** Starts a new round, after a win. */
  again?: () => void;
  /** Whose points show, when not everyone plays for them. */
  board?: () => string[];
}
export function stakes(game: DeckGame & { forfeits?: string[]; far?: Partial<DeckGame> & { forfeits?: string[] }; next?: { id: string; title: string }[] }, link: GameLink, far: () => boolean, names: (id: string) => string, players: () => string[], more: More = {}): Stakes {
  const w = (k: string, or: string): string => game.words?.[k] ?? or;
  const me = link.self.id;
  let s: Stake = { seq: 0, by: '', score: {}, card: '', res: null, who: '', fo: -1, clock: null };
  let now = { card: '', who: '', pts: 1, treat: false, n: 0 };
  let started: { id: string; at: number } | null = null;
  const box = $('stakes');
  const forfeits = (): string[] => (far() ? game.far?.forfeits : undefined) ?? game.forfeits ?? [];
  const share = (c: Partial<Stake>): void => {
    s = { ...s, ...c, seq: s.seq + 1, by: me };
    link.send({ t: 'stake', s });
    draw();
  };
  link.onMessage((raw) => {
    const m = raw as { t?: unknown; s?: unknown } | null;
    if (m?.t === 'stake-hi') return link.send({ t: 'stake', s });
    if (m?.t !== 'stake' || !valid(m.s)) return;
    if (m.s.seq > s.seq || (m.s.seq === s.seq && m.s.by > s.by)) {
      const was = s;
      s = m.s;
      if (s.clock && s.clock.id !== was.clock?.id) knock(0.25, 700, 0.05);
      if (s.res && s.card === now.card && was.res !== s.res) clink(0.3, s.res === 'out' ? 0.8 : 1.4);
      draw();
    }
  });
  link.send({ t: 'stake-hi' });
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
  const add = (who: string, n: number): Record<string, number> => ({ ...s.score, [who]: (s.score[who] ?? 0) + n });
  const goal = game.goal ?? 0;
  const prizes = (): string[] => (far() ? game.far?.prizes : undefined) ?? game.prizes ?? [];
  /** How a card went: points, maybe the round, and then the turn passes by itself. */
  function settle(res: 'did' | 'won', who: string, n: number): void {
    const score = add(who, n);
    const card = now.card;
    if (goal && score[who] >= goal) {
      const out = sheetOut();
      const pool = prizes().flatMap((p, i) => (fits(p, out) ? [i] : []));
      const three: number[] = [];
      while (three.length < 3 && pool.length) three.push(pool.splice(pick(pool.length), 1)[0]);
      return share({ card, res, who, fo: -1, clock: null, score, win: who, prizes: three, prize: -1 });
    }
    share({ card, res, who, fo: -1, clock: null, score });
    window.setTimeout(() => {
      if (s.card === card && s.res === res && now.card === card && !isStopped()) more.pass?.();
    }, 1300);
  }
  function won(): HTMLElement {
    const box2 = el('div', '', 'stake-win');
    const mine = s.win === me;
    box2.append(el('h2', `${names(s.win!)} ${w('wins', 'won the round')}`));
    const got = prizes()[s.prize ?? -1];
    if (got) box2.append(el('p', `${w('prize', 'The prize:')} ${got}`, 'stake-prize'));
    else if (s.prizes?.length) {
      box2.append(el('p', mine ? w('pick', 'Pick your prize. It is yours tonight, or next time.') : w('picking', 'They are picking a prize.')));
      const r = el('div', '', 'stake-prizes');
      for (const i of s.prizes) {
        const b = btn(prizes()[i] ?? '', () => share({ prize: i }));
        b.disabled = !mine;
        r.append(b);
      }
      box2.append(r);
    }
    const foot = el('div', '', 'stake-row');
    foot.append(btn(w('round', 'Another round'), () => {
      share({ score: {}, win: '', prizes: [], prize: -1, res: null, card: '', clock: null });
      (more.again ?? more.pass)?.();
    }, 'go'));
    if (!got && s.prizes?.length) return box2;
    for (const x of game.next ?? []) foot.append(btn(x.title, () => openGame(x.id)));
    box2.append(foot);
    return box2;
  }
  function draw(): void {
    document.body.dataset.stake = s.win ? 'win' : now.card ? (s.card === now.card && s.res ? s.res : 'open') : '';
    if (s.win) return void box.replaceChildren(won());
    const here = players();
    const card = now.card;
    const res = s.card === card ? s.res : null;
    const kids: HTMLElement[] = [];
    if (card) {
      const secs = secondsIn(card);
      const clock = s.card === card ? s.clock : null;
      if (clock && started?.id !== clock.id) started = { id: clock.id, at: Date.now() };
      if (secs) {
        const t = el('div', '', 'stake-clock');
        if (clock) t.append(el('b', '', 'stake-time'));
        t.append(btn(clock ? w('restart', 'Again') : `${w('start', 'Start')} ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`, () => share({ card, clock: { id: `${Date.now()}${me}`, secs } }), 'stake-go'));
        kids.push(t);
      }
      const row = el('div', '', 'stake-row');
      if (!res) {
        if (isRace(card) && here.length > 1) for (const id of here) row.append(btn(`${names(id)} ${w('won', 'won')}`, () => settle('won', id, now.pts + 1), 'stake-did'));
        else {
          row.append(btn(`${now.treat ? w('took', 'Enjoyed it') : w('did', 'Did it')} +${now.pts}`, () => settle('did', now.who, now.pts), 'stake-did'));
          // Only forfeits the sheet allows, on this device's word; with none left the button is not there
          const out = sheetOut();
          const list = forfeits().flatMap((f, i) => (fits(f, out) ? [i] : []));
          if (list.length && !now.treat) row.append(btn(w('out', 'Chicken out'), () => share({ card, res: 'out', who: now.who, fo: list[pick(list.length)] }), 'stake-out'));
        }
        kids.push(row);
      } else {
        const name = names(s.who);
        const line = el('p', '', `stake-said ${res}`);
        if (res === 'out') line.append(el('span', `${name} ${w('chickened', 'chickened out. Forfeit:')}`), el('b', forfeits()[s.fo] ?? ''));
        else line.textContent = `${name} ${res === 'won' ? w('won', 'won') : w('did-it', 'did it')} · +${res === 'won' ? now.pts + 1 : now.pts}`;
        kids.push(line);
      }
    }
    const board = el('div', '', 'stake-board');
    if (goal) board.append(el('span', `${w('first', 'First to')} ${goal}`, 'stake-goal'));
    for (const id of more.board?.() ?? here) {
      const c = el('span', '', 'stake-score');
      c.append(el('b', String(s.score[id] ?? 0)), el('span', names(id)));
      board.append(c);
    }
    kids.push(board);
    box.replaceChildren(...kids);
    tick();
  }
  let rang = '';
  function tick(): void {
    const c = box.querySelector<HTMLElement>('.stake-time');
    const clock = s.clock;
    if (!c || !clock || !started || started.id !== clock.id) return;
    const left = Math.max(0, Math.ceil((started.at + clock.secs * 1000 - Date.now()) / 1000));
    c.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    c.classList.toggle('end', left <= 5);
    if (!left && rang !== clock.id) {
      rang = clock.id;
      clink(0.5, 1.6);
      window.setTimeout(() => clink(0.5, 2.1), 200);
    }
  }
  window.setInterval(tick, 250);
  // Stop ends the countdown and the forfeit too
  whenStopped(() => share({ clock: null, res: null, fo: -1, card: '' }));
  draw();
  return {
    show(card, who, pts, treat = false) {
      const n = players().length;
      if (card === now.card && who === now.who && pts === now.pts && n === now.n) return;
      now = { card, who, pts, treat, n };
      // The card has gone: when a small pile brings it round again, it starts fresh
      if (!card && !s.win) s = { ...s, card: '', res: null, clock: null };
      draw();
    },
  };
}
