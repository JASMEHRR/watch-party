// A deck vote: whoever has the turn draws a question, everyone votes for someone at the table (themselves too), and
// once all have voted every screen shows who got picked. Votes travel on their own, so two at once both count.
import { $, clink, knock, load, save } from './gamekit';
import { farButtons, heatButtons, heatName, isSeen, onFar, unseen, sitDown, turnLine, type Base, type DeckGame, type Table } from './deck-table';

interface Vote extends Base {
  heat: string;
  q: number;
  /** Questions drawn so far; votes belong to one of them. */
  asks: number;
  far: boolean;
  /** Questions asked so far, shared by everyone at the table. */
  seen: string[];
}
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length < 80;
export function run(game: DeckGame, link: Parameters<typeof sitDown>[0]): void {
  const heats = game.heats ?? [];
  const isHeat = (h: unknown): h is string => heats.some((x) => x.id === h);
  let far = load<boolean>('deck-far', true) !== false;
  const qs = (h: string): string[] => (far ? game.far?.qs?.[h] : undefined) ?? game.qs?.[h] ?? [];
  let heat = load<string>(`deck-heat-${game.id}`, game.start ?? heats[0]?.id ?? '');
  if (!isHeat(heat)) heat = heats[0]?.id ?? '';
  let votes = new Map<string, string>();
  let votesFor = -1;
  /** Between two: which questions they answered the same. */
  const told = new Map<number, boolean>();
  const fresh = (asks: number) => {
    if (votesFor === asks) return;
    votes = new Map();
    votesFor = asks;
  };
  const show = (g: Table<Vote>, was: Vote | null) => {
    const t = g.table;
    far = t.far;
    fresh(t.asks);
    turnLine(g);
    farButtons(t.far);
    heatButtons(g, t.heat);
    const people = g.players();
    $('deal-kind').textContent = t.q >= 0 ? `Most likely · ${heatName(game, t.heat)}` : 'Most likely';
    $('deal-text').textContent = t.q >= 0 ? (qs(t.heat)[t.q] ?? '') : g.mine() ? 'Draw a question. Everyone votes for who fits it best.' : `${g.nameOf(g.whose())} draws the next question.`;
    const all = t.q >= 0 && people.length > 1 && people.every((id) => votes.has(id));
    $('answers').hidden = t.q < 0;
    $('answers').replaceChildren(
      ...(t.q < 0
        ? []
        : people.map((id) => {
            const b = document.createElement('button');
            b.type = 'button';
            const n = [...votes.values()].filter((v) => v === id).length;
            b.textContent = all ? `${g.nameOf(id)} · ${n}` : g.nameOf(id);
            b.setAttribute('aria-pressed', String(votes.get(g.me) === id));
            b.disabled = votes.has(g.me);
            b.addEventListener('click', () => {
              if (votes.has(g.me) || votesFor !== g.table.asks) return;
              votes.set(g.me, id);
              g.send({ t: 'vote', asks: g.table.asks, for: id });
              clink(0.2, 1.2);
              show(g, g.table);
            });
            return b;
          })),
    );
    if (all) {
      const count = new Map<string, number>();
      for (const v of votes.values()) count.set(v, (count.get(v) ?? 0) + 1);
      const top = Math.max(...count.values());
      const won = [...count].filter(([, n]) => n === top).map(([id]) => g.nameOf(id));
      if (people.length === 2) {
        // Two people cannot out-vote each other: what counts is thinking the same
        const same = won.length === 1;
        if (!told.has(t.asks)) told.set(t.asks, same);
        const n = [...told.values()].filter(Boolean).length;
        $('said').textContent = `${same ? `You both think it is ${won[0] === 'You' ? 'you' : won[0]}.` : 'You do not agree. Each of you gets ten seconds to argue.'} Same answer ${n} of ${told.size}.`;
      } else $('said').textContent = won.length > 1 ? `A tie: ${won.join(' and ')}` : `${won[0]} got picked.`;
    } else $('said').textContent = t.q >= 0 ? `${votes.size} of ${people.length} voted` : '';
    if (was && was.asks !== t.asks && t.q >= 0) knock(0.3, 900, 0.05);
    $('draw').hidden = !g.mine();
    $('draw').textContent = t.q >= 0 ? (all ? 'Next question' : 'Skip this one') : 'Draw a question';
  };
  const g = sitDown<Vote>(link, {
    start: { heat, q: -1, asks: 0, far, seen: [] },
    valid: (t) => {
      if (!isSeen(t.seen) || !isHeat(t.heat) || typeof t.far !== 'boolean' || !Number.isInteger(t.q) || !Number.isInteger(t.asks)) return false;
      const list = (t.far ? game.far?.qs?.[t.heat] : undefined) ?? game.qs?.[t.heat] ?? [];
      return (t.q as number) >= -1 && (t.q as number) < list.length;
    },
    show,
    hear: (g2, m, from) => {
      if (m.t !== 'vote' || m.asks !== g2.table.asks || !isId(m.for) || !g2.players().includes(m.for)) return;
      fresh(g2.table.asks);
      if (!votes.has(from)) votes.set(from, m.for);
    },
  });
  $('heat').addEventListener('click', (e) => {
    const to = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.heat;
    if (!isHeat(to) || !g.mine()) return;
    save(`deck-heat-${game.id}`, (heat = to));
    g.share({ heat: to, q: -1 });
  });
  onFar(g, () => ({ q: -1, asks: g.table.asks + 1 }));
  $('draw').addEventListener('click', () => {
    if (!g.mine()) return;
    const { i: q, seen } = unseen(g.table.seen, `${g.table.heat}:${g.table.far}`, qs(g.table.heat).length);
    g.share({ q, seen, asks: g.table.asks + 1, turn: g.table.q >= 0 ? g.next() : g.whose() });
  });
}
