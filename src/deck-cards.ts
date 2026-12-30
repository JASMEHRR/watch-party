// A deck card game: whoever has the turn picks a kind of card and a heat, and everyone sees the same card. Some kinds
// are for everyone to answer, and the answers show on every screen.
import { $, clink, knock, load, save } from './gamekit';
import { stakes, type Stakes } from './deck-stakes';
import { askLead, callDown, callUp, named } from './deck-roles';
import { farButtons, fits, heatButtons, onFar, heatName, isSeen, sheetOut, sitDown, unseen, turnLine, type Base, type DeckGame, type Table } from './deck-table';

interface Cards extends Base {
  heat: string;
  far: boolean;
  mode: string | null;
  i: number;
  said: Record<string, number>;
  /** Cards shown so far, shared by everyone at the table. */
  seen: string[];
  /** Who is in charge, in a game with two parts. */
  top?: string;
}
export function run(game: DeckGame & { far?: Partial<DeckGame> }, link: Parameters<typeof sitDown>[0], far: boolean): void {
  const modes = game.modes ?? [];
  const heats = game.heats ?? [];
  const isHeat = (h: unknown): h is string => heats.some((x) => x.id === h);
  const deck = (t: Cards, mode: string): string[] => (t.far ? game.far?.cards?.[mode]?.[t.heat] : undefined) ?? game.cards?.[mode]?.[t.heat] ?? [];
  let heat = load<string>(`deck-heat-${game.id}`, game.start ?? heats[0]?.id ?? '');
  if (!isHeat(heat)) heat = heats[0]?.id ?? '';
  const sides = (text: string): [string, string] => {
    const body = text.replace(/^Would you rather /i, '').replace(/\?$/, '');
    const at = body.lastIndexOf(' or ');
    return at < 0 ? ['This', 'That'] : [body.slice(0, at), body.slice(at + 4)];
  };
  let st: Stakes | null = null;
  const roles = game.roles;
  /** The one in charge, while they are here. */
  const top = (g: Table<Cards>) => (roles && g.table.top && g.players().includes(g.table.top) ? g.table.top : '');
  /** Who a card is for: the turn's player, or the one who follows. */
  const doer = (g: Table<Cards>) => (top(g) ? (g.players().find((id) => id !== top(g)) ?? g.whose()) : g.whose());
  const show = (g: Table<Cards>, was: Cards | null) => {
    const t = g.table;
    const mine = g.mine();
    const who = g.nameOf(g.whose());
    turnLine(g);
    heatButtons(g, t.heat);
    farButtons(t.far);
    for (const b of $('modes').querySelectorAll<HTMLButtonElement>('button')) b.disabled = !mine || !!t.mode;
    const mode = modes.find((m) => m.id === t.mode);
    const answers = $('answers');
    $('who-does').textContent = '';
    const asking = !!roles && !top(g);
    document.body.classList.toggle('asking', asking);
    if (asking) {
      const two = g.players().length > 1;
      $('turn').textContent = '';
      $('deal-kind').textContent = game.title;
      $('deal-text').textContent = roles.ask;
      $('deal-text').dataset.raw = '';
      $('said').textContent = two ? (roles.why ?? '') : `Waiting for the other one`;
      answers.hidden = !two;
      answers.replaceChildren(askLead(link, g.players(), (id) => g.share({ top: id, turn: id, mode: null }), roles.fits));
      st?.show('', g.me, 1);
      $('next').hidden = $('skip').hidden = true;
      return;
    }
    if (roles) $('turn').textContent = top(g) === g.me ? `You lead ${callDown(link, doer(g))}` : `${callUp(link, top(g))} leads you`;
    if (!mode) {
      $('deal-kind').textContent = 'Pick a card';
      $('deal-text').textContent = mine ? (roles ? `Pick what ${callDown(link, doer(g))} gets.` : 'Your turn: pick a card.') : `${roles ? callUp(link, top(g)) : who} is picking.`;
      answers.hidden = true;
      $('said').textContent = '';
    } else {
      const raw = deck(t, mode.id)[t.i] ?? '';
      const text = roles ? named(raw, roles, callUp(link, top(g)), callDown(link, doer(g))) : raw;
      $('deal-kind').textContent = `${mode.name} · ${heatName(game, t.heat)}${mode.one ? ` · for ${who === 'You' ? 'you' : who}` : ''}`;
      $('deal-text').textContent = text;
      $('deal-text').dataset.raw = raw;
      // Who does it and what the other one does, from where you sit
      const a = doer(g);
      const b = g.players().find((id) => id !== a) ?? '';
      const call = (id: string, up: boolean) => (roles ? (up ? callUp(link, id) : callDown(link, id)) : g.nameOf(id));
      // Who "me" is only matters on a card that says it
      const says = /\b(I|me|my|mine)\b/i.test(raw);
      const plain = (x: string) => (says ? x : x.split(/(?<=\.) /).filter((y) => !/["“]|your part/.test(y)).join(' '));
      $('who-does').textContent = mode.do && b ? plain(a === g.me ? mode.do.you : mode.do.them).replaceAll('{a}', call(a, false)).replaceAll('{b}', g.players().length > 2 ? 'everyone else' : call(b, true)) : '';
      answers.hidden = !mode.ask;
      if (mode.ask) {
        const labels = mode.ask === 'either' ? sides(text) : mode.ask;
        answers.replaceChildren(
          ...labels.map((l, n) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = l;
            b.setAttribute('aria-pressed', String(t.said[g.me] === n));
            b.addEventListener('click', () => {
              g.send({ t: 'said', mode: t.mode, i: t.i, n });
              said.set(g.me, n);
              clink(0.25, 1.2);
              show(g, g.table);
            });
            return b;
          }),
        );
        const all = g.players().filter((id) => said.has(id));
        $('said').textContent = all.map((id) => `${g.nameOf(id)}: ${labels[said.get(id)!]}`).join(' · ');
      } else $('said').textContent = '';
    }
    const level = Math.max(0, heats.findIndex((h) => h.id === t.heat)) + 1;
    st?.show(mode && !mode.ask ? (deck(t, mode.id)[t.i] ?? '') : '', doer(g), level, !!mode && !!game.treats?.includes(mode.id));
    $('next').hidden = !mine || !mode;
    $('skip').hidden = !mine || !mode;
    const fresh = !!was && (was.mode !== t.mode || was.i !== t.i);
    if (fresh) {
      if (t.mode && t.by !== g.me) knock(0.3, 900, 0.05);
      const d = $('deal');
      d.classList.remove('fresh');
      void d.offsetWidth;
      d.classList.add('fresh');
    }
  };
  /** Answers travel on their own, so two at once both count. They belong to one card. */
  let said = new Map<string, number>();
  const g = sitDown<Cards>(link, {
    start: { heat, far, mode: null, i: 0, said: {}, seen: [] },
    valid: (t) => isSeen(t.seen) && isHeat(t.heat) && typeof t.far === 'boolean' && (t.top === undefined || typeof t.top === 'string') && (t.mode === null || modes.some((m) => m.id === t.mode)) && Number.isInteger(t.i) && (t.i as number) >= 0,
    show: (g2, was) => {
      if (!was || was.mode !== g2.table.mode || was.i !== g2.table.i || was.heat !== g2.table.heat) said = new Map();
      show(g2, was);
    },
    hear: (g2, m, from) => {
      if (m.t === 'said' && m.mode === g2.table.mode && m.i === g2.table.i && (m.n === 0 || m.n === 1)) said.set(from, m.n);
    },
  });
  const pass = (): void => g.share({ turn: roles ? top(g) : g.next(), mode: null, said: {} });
  st = stakes(game, link, () => g.table.far, g.nameOf, g.players, {
    pass,
    again: () => (roles ? g.share({ top: '', mode: null }) : pass()),
    ...(roles ? { board: () => (top(g) ? [doer(g)] : []) } : {}),
  });
  show(g, g.table);
  const draw = (mode: string) => {
    if (!g.mine() || (roles && !top(g))) return;
    const cards = deck(g.table, mode);
    const out = sheetOut();
    const { i, seen } = unseen(g.table.seen, `${mode}:${g.table.heat}:${g.table.far}`, cards.length, (k) => fits(cards[k], out));
    g.share({ mode, i, said: {}, seen, turn: g.whose() });
    knock(0.35, 900, 0.06);
  };
  $('heat').addEventListener('click', (e) => {
    const to = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.heat;
    if (!isHeat(to) || !g.mine()) return;
    save(`deck-heat-${game.id}`, (heat = to));
    g.share({ heat: to, mode: null, said: {} });
  });
  $('modes').addEventListener('click', (e) => {
    const mode = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.mode;
    if (mode) draw(mode);
  });
  onFar(g, { mode: null });
  $('next').addEventListener('click', () => g.mine() && pass());
  $('skip').addEventListener('click', () => g.table.mode && draw(g.table.mode));
}
