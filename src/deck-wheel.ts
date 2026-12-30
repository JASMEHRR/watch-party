// A deck wheel: whoever has the turn spins, and everyone sees it turn and stop on the same slice.
import { $, knock, load, save } from './gamekit';
import { lookNow, onLook } from './deck-look';
import { stakes, type Stakes } from './deck-stakes';
import { farButtons, fits, heatButtons, onFar, heatName, isSeen, sheetOut, unseen, sitDown, turnLine, type Base, type DeckGame, type Table } from './deck-table';

interface Wheel extends Base {
  heat: string;
  far: boolean;
  at: number;
  spins: number;
  /** Slices landed on so far, shared by everyone at the table. */
  seen: string[];
}
/** Some looks keep their own wheel colours. */
const LOOK: Partial<Record<string, [string, string]>> = { '3': ['#8f0f22', '#16090b'], '2': ['#f6c46a', '#e08a3a'] };
export function run(game: DeckGame & { far?: Partial<DeckGame> }, link: Parameters<typeof sitDown>[0], far: boolean): void {
  const heats = game.heats ?? [];
  const isHeat = (h: unknown): h is string => heats.some((x) => x.id === h);
  const slices = (t: Pick<Wheel, 'heat' | 'far'>): string[] => (t.far ? game.far?.wheel?.[t.heat] : undefined) ?? game.wheel?.[t.heat] ?? [];
  let heat = load<string>(`deck-heat-${game.id}`, game.start ?? heats[0]?.id ?? '');
  if (!isHeat(heat)) heat = heats[0]?.id ?? '';
  const canvas = $<HTMLCanvasElement>('wheel');
  const ctx = canvas.getContext('2d')!;
  let angle = 0;
  let anim = 0;
  let now: Pick<Wheel, 'heat' | 'far'> = { heat, far };
  const draw = () => {
    const n = Math.max(1, slices(now).length);
    const r = canvas.width / 2;
    const [a, b] = LOOK[lookNow()] ?? game.colors;
    const light = (c: string) => Number.parseInt(c.slice(1, 3), 16) + Number.parseInt(c.slice(3, 5), 16) + Number.parseInt(c.slice(5, 7), 16) > 420;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(r, r);
    ctx.rotate(angle);
    for (let i = 0; i < n; i++) {
      const fill = i % 2 ? b : a;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r - 8, (i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Numbers stay upright wherever the wheel stops
      const mid = ((i + 0.5) / n) * Math.PI * 2;
      ctx.save();
      ctx.rotate(mid);
      ctx.translate(r - 52, 0);
      ctx.rotate(-(mid + angle));
      ctx.fillStyle = light(fill) ? '#3a0f24' : '#fff';
      ctx.font = '600 30px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), 0, 0);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 46, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20,8,20,0.85)';
    ctx.fill();
    ctx.restore();
  };
  const stopAt = (i: number, n: number): number => -Math.PI / 2 - ((i + 0.5) / n) * Math.PI * 2;
  /** A slice that says me or I means the other one: say who that is. */
  const meIs = (g: Table<Wheel>, text: string): string => (g.players().length === 2 && /\b(I|me|my|mine)\b/.test(text) ? ` · "me" is ${g.nameOf(g.next()).replace(/^You$/, 'you')}` : '');
  let st: Stakes | null = null;
  const show = (g: Table<Wheel>, was: Wheel | null) => {
    const t = g.table;
    now = t;
    turnLine(g);
    heatButtons(g, t.heat);
    farButtons(t.far);
    const list = slices(t);
    const n = Math.max(1, list.length);
    const say = () => {
      $('deal-kind').textContent = t.at >= 0 ? `${heatName(game, t.heat)} · for ${g.whose() === g.me ? 'you' : g.nameOf(g.whose())}${meIs(g, list[t.at] ?? '')}` : 'Spin';
      $('deal-text').textContent = t.at >= 0 ? (list[t.at] ?? '') : g.mine() ? 'Spin the wheel.' : `${g.nameOf(g.whose())} spins next.`;
      const treat = !!game.treats?.includes(list[t.at] ?? '');
      st?.show(t.at >= 0 ? (list[t.at] ?? '') : '', g.whose(), treat ? 1 : Math.max(0, (game.heats ?? []).findIndex((h) => h.id === t.heat)) + 1, treat);
    };
    const fresh = !!was && was.spins !== t.spins && t.at >= 0;
    if (fresh && !matchMedia('(prefers-reduced-motion: reduce)').matches && !document.body.classList.contains('calm')) {
      const from = angle;
      const turn = Math.PI * 2;
      const to = from - (((((from - stopAt(t.at, n)) % turn) + turn) % turn) + turn * 5);
      const t0 = performance.now();
      let tick = Math.floor(from / (turn / n));
      $('deal-text').textContent = '…';
      cancelAnimationFrame(anim);
      const step = (ms: number) => {
        const k = Math.min(1, (ms - t0) / 3200);
        angle = from + (to - from) * (1 - (1 - k) ** 3);
        const at = Math.floor(angle / (turn / n));
        if (at !== tick) {
          tick = at;
          knock(0.08, 900, 0.02);
        }
        draw();
        if (k < 1) anim = requestAnimationFrame(step);
        else say();
      };
      anim = requestAnimationFrame(step);
    } else {
      if (t.at >= 0 && (!was || was.at !== t.at || was.heat !== t.heat)) angle = stopAt(t.at, n);
      draw();
      say();
    }
    $('spin').hidden = !g.mine();
    $('spin').textContent = t.at >= 0 ? 'Spin again' : 'Spin';
    $('next').hidden = !g.mine() || t.at < 0;
  };
  onLook(() => draw());
  const g = sitDown<Wheel>(link, {
    start: { heat, far, at: -1, spins: 0, seen: [] },
    valid: (t) => isSeen(t.seen) && isHeat(t.heat) && typeof t.far === 'boolean' && Number.isInteger(t.at) && (t.at as number) >= -1 && (t.at as number) < slices(t as unknown as Wheel).length && Number.isInteger(t.spins),
    show,
  });
  st = stakes(game, link, () => g.table.far, g.nameOf, g.players, { pass: () => g.share({ turn: g.next(), at: -1 }) });
  show(g, g.table);
  $('heat').addEventListener('click', (e) => {
    const to = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.heat;
    if (!isHeat(to) || !g.mine()) return;
    save(`deck-heat-${game.id}`, (heat = to));
    g.share({ heat: to, at: -1 });
  });
  onFar(g, { at: -1 });
  $('spin').addEventListener('click', () => {
    if (!g.mine()) return;
    const list = slices(g.table);
    const out = sheetOut();
    const { i, seen } = unseen(g.table.seen, `${g.table.heat}:${g.table.far}`, list.length, (k) => fits(list[k], out));
    g.share({ at: i, seen, spins: g.table.spins + 1 });
  });
  $('next').addEventListener('click', () => g.mine() && g.share({ turn: g.next(), at: -1 }));
}
