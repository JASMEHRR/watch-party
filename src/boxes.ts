// Box It: the board on the page. The rules are in boxes-engine.ts, everything around it in duel.ts.
import { $, clink, knock } from './gamekit';
import { Duel } from './duel';
import { backdrop } from './gamescene';
import { Boxes, flat, LINES, place, SIDE, think } from './boxes-engine';

backdrop('city');
let game = new Boxes();
const board = $('board');
const boxes = Array.from({ length: SIDE * SIDE }, (_, i) => {
  const b = document.createElement('span');
  b.className = 'box';
  b.style.setProperty('--x', String(i % SIDE));
  b.style.setProperty('--y', String((i / SIDE) | 0));
  board.append(b);
  return b;
});
const lines = Array.from({ length: LINES }, (_, i) => {
  const { x, y } = place(i);
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `line ${flat(i) ? 'flat' : 'tall'}`;
  b.style.setProperty('--x', String(x));
  b.style.setProperty('--y', String(y));
  b.setAttribute('aria-label', `${flat(i) ? 'Flat' : 'Upright'} line, row ${y + 1}, ${x + 1}`);
  b.addEventListener('click', () => duel.mine(i));
  board.append(b);
  return b;
});
for (let y = 0; y <= SIDE; y++)
  for (let x = 0; x <= SIDE; x++) {
    const d = document.createElement('i');
    d.className = 'dot';
    d.style.setProperty('--x', String(x));
    d.style.setProperty('--y', String(y));
    board.append(d);
  }
let last = -1;
const duel: Duel<number> = new Duel<number>({
  page: 'boxes.html',
  title: 'Box It',
  how: 'Draw a line between two dots. Close a box and it is yours, and you go again. Most boxes wins.',
  setup() {
    game = new Boxes();
    last = -1;
  },
  turn: () => game.turn,
  over: () => game.over,
  winner: () => game.winner,
  legal: (m): m is number => game.legal(m),
  play(l, quick) {
    const won = game.play(l);
    last = l;
    if (quick) return 0;
    knock(0.4, 900, 0.06);
    won.forEach((_, i) => window.setTimeout(() => clink(0.45, 1 + i * 0.1), 130 + i * 110));
    return won.length ? 380 : 180;
  },
  think: (level) => think(game, level),
  points: () => game.count,
  draw() {
    lines.forEach((e, i) => {
      const by = game.drawn[i] ? duel.person((game.drawn[i] - 1) as 0 | 1) : -1;
      e.classList.toggle('p0', by === 0);
      e.classList.toggle('p1', by === 1);
      e.classList.toggle('last', i === last);
      e.disabled = by >= 0;
    });
    boxes.forEach((e, i) => {
      const by = game.owner[i] < 0 ? -1 : duel.person(game.owner[i] as 0 | 1);
      e.classList.toggle('p0', by === 0);
      e.classList.toggle('p1', by === 1);
    });
  },
});
duel.open();
// For tests
(window as unknown as { opiGame: unknown }).opiGame = {
  state: () => duel.on && { drawn: [...game.drawn], owner: [...game.owner], turn: game.turn, over: game.over, count: game.count, mode: duel.mode, seat: duel.table.mySeat, names: duel.names },
  room: () => duel.table.linked,
};
