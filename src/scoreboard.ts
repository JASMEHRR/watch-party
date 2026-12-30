// The scoreboard in the games panel: you against one person over every game, and the score on each game's card.
import { COMPUTER, forget, rivals, total, type Rival } from './tally';

const HINT = 'Finish a game against someone and the score starts here.';
let picked: string | null = null;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
function stored(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
const numbers = (v: unknown): number[] => (v && typeof v === 'object' ? Object.values(v).filter((n): n is number => typeof n === 'number' && n > 0) : []);
const some = (n: number, one: string, many: string): string => (n ? `${n} ${n === 1 ? one : many}` : '');
const lessons = (key: string): string => some(Object.keys((stored(key) as { done?: object } | null)?.done ?? {}).length, 'lesson done', 'lessons done');
/** What you did on your own in a game. */
const ALONE: Record<string, () => string> = {
  'play.html': () => {
    const stars = Object.values((stored('pinchshot-best') as Record<string, { stars?: unknown }> | null) ?? {}).reduce((n, b) => n + (typeof b?.stars === 'number' ? b.stars : 0), 0);
    if (stars) return `${stars} of 24 stars`;
    return some((stored('pinchshot-cleared') as unknown[] | null)?.length ?? 0, 'tower down', 'towers down');
  },
  'memory.html': () => {
    const best = numbers(stored('memory-best'));
    return best.length ? `Best ${Math.min(...best)} tries` : '';
  },
  'race.html': () => {
    const best = numbers(stored('race-best'));
    if (!best.length) return '';
    const s = Math.min(...best);
    return `Best lap ${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
  },
  'land.html': () => {
    const best = stored('land-best');
    return typeof best === 'number' && best > 0 ? `Best ${best}% of the sheet` : '';
  },
  'worms.html': () => {
    const best = stored('worms-best');
    return typeof best === 'number' && best > 0 ? `Longest ${best}` : '';
  },
  'chess.html': () => lessons('chess-course'),
  'stocks.html': () => lessons('stocks-course'),
};

/** here: the people in the room now, by id. The one you played last who is here comes first. */
export function drawScores(panel: HTMLElement, cards: Iterable<HTMLElement>, here: Map<string, string>): void {
  const nameOf = (r: Rival): string => (r.id === COMPUTER ? 'Computer' : (here.get(r.id) ?? (r.name || 'Someone')));
  const all = rivals()
    .filter((r) => total(r).some(Boolean))
    .sort((a, b) => Number(here.has(b.id)) - Number(here.has(a.id)));
  const r = all.find((x) => x.id === picked) ?? all[0];
  const again = () => drawScores(panel, cards, here);
  panel.replaceChildren();
  if (!r) panel.append(el('p', 'score-none', HINT));
  else {
    const name = nameOf(r);
    if (all.length > 1) {
      const tabs = el('div', 'score-tabs');
      tabs.setAttribute('role', 'group');
      tabs.setAttribute('aria-label', 'Your score against');
      for (const x of all.slice(0, 12)) {
        const b = el('button', '', nameOf(x));
        b.type = 'button';
        b.setAttribute('aria-pressed', String(x === r));
        b.addEventListener('click', () => {
          picked = x.id;
          again();
          panel.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
        });
        tabs.append(b);
      }
      panel.append(tabs);
    }
    const [me, them, drawn] = total(r);
    const row = el('div', 'score-row');
    const side = (cls: string, who: string, n: number) => {
      const s = el('div', `score-side ${cls}`);
      s.append(el('span', '', who), el('b', '', String(n)));
      return s;
    };
    const bar = el('div', 'score-bar');
    bar.setAttribute('aria-hidden', 'true');
    bar.style.setProperty('--me', `${me + them ? (me / (me + them)) * 100 : 50}%`);
    row.append(side('me', 'You', me), bar, side('them', name, them));
    const lead = me === them ? 'All square.' : me > them ? `You lead by ${me - them}.` : `${name} leads by ${them - me}.`;
    const run = r.run > 1 ? ` You won the last ${r.run}.` : r.run < -1 ? ` ${name} won the last ${-r.run}.` : '';
    const foot = el('div', 'score-foot');
    const clear = el('button', '', 'Back to 0');
    clear.type = 'button';
    clear.addEventListener('click', () => {
      if (!confirm(`Clear your score with ${name} in every game? It can't be brought back.`)) return;
      forget(r.id);
      again();
    });
    foot.append(el('p', '', lead + run + (drawn ? ` ${drawn === 1 ? '1 draw' : `${drawn} draws`}.` : '')), clear);
    panel.append(row, foot);
  }
  for (const c of cards) {
    const page = c.dataset.game ?? '';
    c.querySelector('.game-score')?.remove();
    const line = el('span', 'game-score');
    const s = r?.games.get(page);
    if (r && s?.some(Boolean)) {
      const vs = el('i', s[0] > s[1] ? 'ahead' : s[0] < s[1] ? 'behind' : '', `You ${s[0]}, ${nameOf(r)} ${s[1]}`);
      line.append(vs);
    }
    const own = ALONE[page]?.();
    if (own) line.append(el('i', 'own', own));
    if (line.childElementCount) c.append(line);
  }
}
