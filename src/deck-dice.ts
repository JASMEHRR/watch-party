// A deck dice game: whoever has the turn rolls the dice, and everyone sees the same roll. Some decks let you roll one
// die again by tapping it.
import { $, knock, load, save } from './gamekit';
import { stakes, type Stakes } from './deck-stakes';
import { farButtons, fits, heatButtons, isSeen, sheetOut, onFar, pick, unseen, sitDown, turnLine, type Base, type DeckGame, type Table } from './deck-table';

interface Dice extends Base {
  heat: string;
  far: boolean;
  faces: number[];
  rolls: number;
  /** Faces shown so far, die by die, shared by everyone at the table. */
  seen: string[];
}
export function run(game: DeckGame & { far?: Partial<DeckGame> }, link: Parameters<typeof sitDown>[0], far: boolean): void {
  const heats = game.heats ?? [];
  const n = game.faces?.length ?? 3;
  const isHeat = (h: unknown): h is string => heats.some((x) => x.id === h);
  const dice = (t: Pick<Dice, 'heat' | 'far'>): string[][] => (t.far ? game.far?.dice?.[t.heat] : undefined) ?? game.dice?.[t.heat] ?? [];
  let heat = load<string>(`deck-heat-${game.id}`, game.start ?? heats[0]?.id ?? '');
  if (!isHeat(heat)) heat = heats[0]?.id ?? '';
  let spinning = 0;
  let st: Stakes | null = null;
  /** The three dice as one sentence, with the names in it. */
  const line = (g: Table<Dice>): string => {
    const [a, b, c] = g.table.faces.map((f, i) => dice(g.table)[i]?.[f] ?? '');
    const low = (x: string) => (/^I\b/.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1));
    const who = g.nameOf(g.whose());
    const where = g.table.far || /^(anywhere|where|the )/i.test(b) ? low(b) : `${g.players().length > 2 ? "the next one's" : who === 'You' ? `${g.nameOf(g.next())}'s` : 'your'} ${low(b)}`;
    return `${who}: ${low(a)} ${where}, ${low(c)}.`;
  };
  const show = (g: Table<Dice>, was: Dice | null) => {
    const t = g.table;
    turnLine(g);
    heatButtons(g, t.heat);
    farButtons(t.far);
    const d = dice(t);
    const rolled = t.faces.length === n;
    const land = () => {
      for (let i = 0; i < n; i++) $(`d${i}`).textContent = rolled ? (d[i]?.[t.faces[i]] ?? '?') : '?';
      $('for').textContent = rolled ? (n === 3 ? line(g) : 'Agree on it, then play it.') : '';
      $('dice').classList.remove('rolling');
    };
    const fresh = !!was && was.rolls !== t.rolls && rolled;
    if (fresh && !matchMedia('(prefers-reduced-motion: reduce)').matches && !document.body.classList.contains('calm')) {
      $('dice').classList.add('rolling');
      window.clearInterval(spinning);
      let k = 0;
      const changed = t.faces.map((f, i) => f !== was.faces[i] || was.faces.length !== n);
      spinning = window.setInterval(() => {
        for (let i = 0; i < n; i++) if (changed[i]) $(`d${i}`).textContent = d[i]?.[pick(d[i].length)] ?? '?';
        knock(0.12, 500 + k * 40, 0.03);
        if (++k > 9) {
          window.clearInterval(spinning);
          land();
        }
      }, 70);
    } else land();
    st?.show(rolled ? t.faces.map((f, i) => d[i]?.[f] ?? '').join(' · ') : '', g.whose(), Math.max(0, (game.heats ?? []).findIndex((h) => h.id === t.heat)) + 1);
    $('roll').hidden = !g.mine();
    $('roll').textContent = rolled ? 'Roll again' : 'Roll';
    $('next').hidden = !g.mine() || !rolled;
    for (let i = 0; i < n; i++) $(`d${i}`).parentElement!.classList.toggle('tap', !!game.reroll && rolled && g.mine());
  };
  const g = sitDown<Dice>(link, {
    start: { heat, far, faces: [], rolls: 0, seen: [] },
    valid: (t) => isSeen(t.seen) && isHeat(t.heat) && typeof t.far === 'boolean' && Array.isArray(t.faces) && (t.faces.length === 0 || (t.faces.length === n && t.faces.every((f, i) => Number.isInteger(f) && f >= 0 && f < (dice(t as unknown as Dice)[i]?.length ?? 0)))) && Number.isInteger(t.rolls),
    show,
  });
  st = stakes(game, link, () => g.table.far, g.nameOf, g.players, { pass: () => g.share({ turn: g.next(), faces: [] }) });
  show(g, g.table);
  $('heat').addEventListener('click', (e) => {
    const to = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.heat;
    if (!isHeat(to) || !g.mine()) return;
    save(`deck-heat-${game.id}`, (heat = to));
    g.share({ heat: to, faces: [] });
  });
  onFar(g, { faces: [] });
  /** Each die gives a face not seen yet at this table. */
  let out = sheetOut();
  const face = (seen: string[], k: number): { i: number; seen: string[] } => unseen(seen, `${g.table.heat}:${g.table.far}:d${k}`, dice(g.table)[k]?.length ?? 0, (i) => fits(dice(g.table)[k]?.[i], out));
  const sense = (faces: number[]): boolean => {
    const x = faces.map((f, d) => dice(g.table)[d]?.[f] ?? '');
    const from = g.table.far ? game.far : game;
    const where = from?.pairs?.[x[0]];
    const all = x.join(' · ');
    return (!where || new RegExp(where, 'i').test(x[1])) && !(from?.clash ?? []).some((c) => new RegExp(c, 'i').test(all));
  };
  $('roll').addEventListener('click', () => {
    if (!g.mine()) return;
    out = sheetOut();
    let seen = g.table.seen;
    let faces: number[] = [];
    // Rolls that make no sense together are rolled again before anyone sees them
    for (let k = 0; k < 80; k++) {
      seen = g.table.seen;
      faces = dice(g.table).map((_, d) => {
        const f = face(seen, d);
        seen = f.seen;
        return f.i;
      });
      if (sense(faces)) break;
    }
    g.share({ faces, seen, rolls: g.table.rolls + 1 });
  });
  $('dice').addEventListener('click', (e) => {
    const die = (e.target as HTMLElement).closest<HTMLElement>('.die');
    const i = Number(die?.dataset.i);
    if (!game.reroll || !die || !g.mine() || g.table.faces.length !== n) return;
    const faces = [...g.table.faces];
    const f = face(g.table.seen, i);
    faces[i] = f.i;
    g.share({ faces, seen: f.seen, rolls: g.table.rolls + 1 });
  });
  $('next').addEventListener('click', () => g.mine() && g.share({ turn: g.next(), faces: [] }));
}
