// Four in a Row: the board on the page, against the computer, on one screen, or with someone in the room.
import { $, knock, clink, bad, soundButton, load, save } from './gamekit';
import { COMPUTER, record, scoreWith } from './tally';
import { RoomTable } from './table';
import { Four, think, COLS, ROWS, type Level } from './four-engine';
import { backdrop } from './gamescene';

backdrop('bay');

const HOW = 'Drop a coin into a column. Four in a line wins: across, up, or slanting.';
let game: Four | null = null;
let names: [string, string] = ['', ''];
let mode: 'computer' | 'friend' | 'room' = 'computer';
let first: 0 | 1 = 0;
let round = 0;
let level = load<Level>('four-level', 'normal');
let wins: [number, number] = [0, 0];
let playedAs = '';

const board = $('board');
const cols: HTMLButtonElement[] = [];
for (let c = 0; c < COLS; c++) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'col';
  b.setAttribute('aria-label', `Column ${c + 1}`);
  b.addEventListener('click', () => mine(c));
  b.addEventListener('pointerenter', () => point(c));
  b.addEventListener('focus', () => point(c));
  board.append(b);
  cols.push(b);
}
const front = document.createElement('div');
front.className = 'front';
board.append(front);
board.addEventListener('pointerleave', () => point(-1));

/** Seat 0 in the engine is whoever goes first; names and colours go by person. */
const person = (turn: 0 | 1): 0 | 1 => (first ? ((1 - turn) as 0 | 1) : turn);
const myTurn = (): boolean => {
  if (!game || game.over) return false;
  if (mode === 'room') return table.mySeat === game.turn;
  return mode === 'friend' || person(game.turn) === 0;
};
/** Shows my coin above a column, and where it would land. */
function point(c: number): void {
  if (game) board.dataset.next = String(person(game.turn));
  if (cols[c] && game?.legal(c)) cols[c].style.setProperty('--land', String(ROWS - 1 - [...game.cells.slice(c * ROWS, (c + 1) * ROWS)].filter(Boolean).length));
  cols.forEach((b, i) => b.classList.toggle('aimed', i === c && myTurn() && !!game?.legal(c)));
}
function mine(c: number): void {
  if (!myTurn() || !game!.legal(c)) return;
  if (mode === 'room') table.move(c);
  else play(c, false);
}
function play(c: number, quick: boolean): void {
  if (!game) return;
  const who = person(game.turn);
  const row = game.drop(c);
  const coin = document.createElement('i');
  coin.className = `coin p${who}${quick ? ' still' : ''}`;
  coin.style.setProperty('--r', String(ROWS - 1 - row));
  coin.dataset.at = String(c * ROWS + row);
  cols[c].append(coin);
  if (!quick) {
    // As long as a real fall that far, then one small bounce. The sound follows the same clock (games.css: drop).
    const ms = 230 * Math.sqrt(ROWS - row);
    coin.style.setProperty('--t', `${ms}ms`);
    knock(0.12, 2600, 0.07, 1.2);
    const size = (who ? 1.12 : 1) * (1 + row * 0.025);
    window.setTimeout(() => clink(0.55, size), ms * 0.62);
    window.setTimeout(() => clink(0.16, size * 1.1), ms);
  }
  point(-1);
  render();
  if (game.over) {
    if (game.winner !== null) wins[person(game.winner)]++;
    const vs = rival();
    const iWon = game.winner !== null && person(game.winner) === me();
    if (vs) record('four.html', vs.id, vs.name, game.winner === null ? 0 : iWon ? 1 : -1);
    render();
    const g = game;
    const landed = quick ? 0 : 230 * Math.sqrt(ROWS - row);
    board.classList.toggle('won-by', !!g.line);
    g.line?.forEach((i, n) => {
      const c = board.querySelector<HTMLElement>(`[data-at="${i}"]`);
      window.setTimeout(() => {
        if (game !== g || !c) return;
        c.classList.add('won');
        if (!quick) clink(0.4, 1 + n * 0.09);
      }, landed + n * 120);
    });
    if (!quick && vs && !iWon) window.setTimeout(bad, landed + 620);
    window.setTimeout(() => game === g && ended(), quick ? 0 : landed + 1250);
  } else computer();
}
/** Who this game counts against. Two people on one screen, and games I only watch, are not in my score. */
const rival = (): { id: string; name: string } | null => (mode === 'computer' ? { id: COMPUTER, name: 'Computer' } : mode === 'room' ? table.rival : null);
const me = (): 0 | 1 => (mode === 'room' && table.mySeat === 1 ? 1 : 0);
function computer(): void {
  const g = game;
  if (!g || mode !== 'computer' || g.over || person(g.turn) !== 1) return;
  window.setTimeout(() => game === g && play(think(g, level), false), 620);
}
function fresh(who: [string, string], m: typeof mode, starts: 0 | 1): void {
  round++;
  const pair = `${m} ${who.slice().sort().join()}`;
  if (pair !== playedAs) wins = [0, 0];
  else if (names[0] !== who[0]) wins = [wins[1], wins[0]];
  playedAs = pair;
  names = who;
  mode = m;
  first = starts;
  const vs = rival();
  if (vs) {
    const [w, l] = scoreWith('four.html', vs.id);
    wins = me() ? [l, w] : [w, l];
  }
  game = new Four();
  board.classList.remove('won-by');
  board.querySelectorAll('.coin').forEach((e) => e.remove());
  $('card').hidden = true;
  render();
  computer();
}
/** Whoever did not start the last game starts this one. */
function start(m: 'computer' | 'friend'): void {
  const starts = game && mode === m ? ((1 - first) as 0 | 1) : 0;
  table.leave();
  fresh(m === 'computer' ? ['You', 'Computer'] : ['Player 1', 'Player 2'], m, starts);
}
function ended(): void {
  const w = game!.winner;
  const name = w === null ? '' : names[person(w)];
  $('card-title').textContent = w === null ? 'A draw' : `${name} won`;
  $('card-text').textContent = wins[0] + wins[1] ? `${names[0]} ${wins[0]}, ${names[1]} ${wins[1]}` : 'The board is full.';
  $('card').hidden = false;
  table.render();
}
function render(): void {
  for (const i of [0, 1] as const) {
    const seat = $(`seat-${i}`);
    seat.querySelector('.seat-name')!.textContent = names[i];
    seat.classList.toggle('now', !!game && !game.over && person(game.turn) === i);
    const w = seat.querySelector<HTMLElement>('.seat-wins')!;
    w.textContent = String(wins[i]);
    w.hidden = wins[0] + wins[1] === 0;
  }
  board.classList.toggle('mine', myTurn());
  const line = $('turn-line');
  line.hidden = !game || game.over;
  if (game && !game.over) line.textContent = myTurn() && mode !== 'friend' ? 'Your turn' : `${names[person(game.turn)]} to play`;
}
const table: RoomTable<number> = new RoomTable<number>({
  page: 'four.html',
  title: 'Four in a Row',
  how: HOW,
  option: () => 0,
  begin: (s) => fresh(s.names, 'room', 0),
  turn: () => game?.turn ?? 0,
  over: () => !game || game.over,
  legal: (m): m is number => !!game?.legal(m),
  play,
  busy: () => !!game && !game.over && mode !== 'room',
  render: () => {
    for (const b of $('levels').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.level === level));
    $('vs-computer').textContent = game && mode === 'computer' ? 'Play the computer again' : 'Play the computer';
  },
});
$('levels').addEventListener('click', (e) => {
  const to = (e.target as HTMLElement).closest('button')?.dataset.level as Level | undefined;
  if (!to) return;
  level = to;
  save('four-level', level);
  table.render();
});
$('vs-computer').addEventListener('click', () => start('computer'));
$('vs-friend').addEventListener('click', () => start('friend'));
$('restart').addEventListener('click', () => {
  table.leave();
  game = null;
  board.querySelectorAll('.coin').forEach((e) => e.remove());
  board.classList.remove('won-by');
  $('card-title').textContent = 'Four in a Row';
  $('card-text').textContent = HOW;
  $('card').hidden = false;
  render();
  table.render();
});
addEventListener('keydown', (e) => {
  const n = Number(e.key);
  if (n >= 1 && n <= COLS) mine(n - 1);
});
soundButton();
render();
table.render();
// For tests
(window as unknown as { opiGame: unknown }).opiGame = {
  state: () => game && { turn: game.turn, over: game.over, winner: game.winner, cells: [...game.cells], mode, seat: table.mySeat, names, wins, round },
  room: () => table.linked,
};
