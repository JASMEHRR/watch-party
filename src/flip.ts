// Sun and Moon: the board on the page. The rules are in flip-engine.ts, everything around it in duel.ts.
import { $, clink } from './gamekit';
import { Duel } from './duel';
import { backdrop } from './gamescene';
import { Flip, N, think } from './flip-engine';

backdrop('peaks');
let game = new Flip();
const board = $('board');
const squares = Array.from({ length: N * N }, (_, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sq';
  b.addEventListener('click', () => duel.mine(i));
  board.append(b);
  return b;
});
let last = -1;
/** Shows the coin on a square; an own colour is a side of the coin, so changing it turns the coin over. */
function coin(i: number, person: 0 | 1, wait: number, fresh: boolean): void {
  let c = squares[i].querySelector<HTMLElement>('.two');
  if (!c) {
    c = document.createElement('span');
    c.className = `two${fresh ? ' put' : ''}`;
    c.append(Object.assign(document.createElement('i'), { className: 'sun' }), Object.assign(document.createElement('i'), { className: 'moon' }));
    squares[i].append(c);
  }
  c.style.setProperty('--wait', `${wait}ms`);
  c.classList.toggle('over', person === 1);
}
const duel: Duel<number> = new Duel<number>({
  page: 'flip.html',
  title: 'Sun and Moon',
  how: 'Trap their coins in a line between two of yours and they turn over to you. Most coins at the end wins.',
  setup() {
    game = new Flip();
    last = -1;
    for (const s of squares) s.replaceChildren();
  },
  turn: () => game.turn,
  over: () => game.over,
  winner: () => game.winner,
  legal: (m): m is number => game.legal(m),
  play(i, quick) {
    const who = duel.person(game.turn);
    const flips = game.play(i);
    last = i;
    coin(i, who, 0, !quick);
    const far = (f: number) => Math.max(Math.abs((f % N) - (i % N)), Math.abs(((f / N) | 0) - ((i / N) | 0)));
    for (const f of flips) coin(f, who, quick ? 0 : far(f) * 70, false);
    if (quick) return 0;
    clink(0.5, who ? 1.12 : 1);
    flips.slice(0, 8).forEach((f, k) => window.setTimeout(() => clink(0.2, 1.1 + k * 0.03), far(f) * 70 + 200));
    return 420 + Math.max(...flips.map(far)) * 70;
  },
  think: (level) => think(game, level),
  points: () => game.count,
  news: () => (game.passed ? 'The other side has no move.' : ''),
  draw() {
    const mine = duel.myTurn();
    squares.forEach((s, i) => {
      const v = game.cells[i];
      if (v && !s.firstChild) coin(i, duel.person((v - 1) as 0 | 1), 0, false);
      const can = mine && game.legal(i);
      s.classList.toggle('can', can);
      s.classList.toggle('last', i === last);
      const where = `${'ABCDEFGH'[i % N]}${N - ((i / N) | 0)}`;
      s.setAttribute('aria-label', v ? `${where}, ${duel.person((v - 1) as 0 | 1) ? 'moon' : 'sun'}` : can ? `${where}, you can play here` : where);
    });
  },
});
duel.open();
// For tests
(window as unknown as { opiGame: unknown }).opiGame = {
  state: () => duel.on && { cells: [...game.cells], turn: game.turn, over: game.over, count: game.count, mode: duel.mode, seat: duel.table.mySeat, names: duel.names, can: squares.flatMap((_, i) => (game.legal(i) ? [i] : [])) },
  room: () => duel.table.linked,
};
