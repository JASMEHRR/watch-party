// The chess page: lessons in small steps on one side, a real game on the other.
import { $, knock, good, bad, soundButton, load, save } from './gamekit';
import { RoomTable } from './table';
import { COMPUTER, record, scoreWith } from './tally';
import { Chess, thinking, uci, sq, type Level, type Move, type Side } from './chess-engine';
import { Board } from './chess-board';
import { UNITS, fits } from './chess-lessons';
import { Course } from './learn';
import { backdrop } from './gamescene';

backdrop('castle');

const HOW = 'Trap the other king. New to it? The lessons start from zero.';
const ENDS: Record<string, string> = {
  mate: 'Checkmate.',
  stalemate: 'Stalemate: no move left, but no check.',
  repeat: 'The same position came up three times.',
  fifty: 'Fifty moves without a pawn move or a capture.',
  bare: 'Not enough pieces left to win.',
};

// ---------- Learn or play ----------
type View = 'learn' | 'play';
function view(v: View): void {
  document.body.dataset.view = v;
  for (const b of document.querySelectorAll<HTMLElement>('.tabs button')) b.setAttribute('aria-pressed', String(b.dataset.view === v));
  if (v === 'learn') course.draw();
}

/** One thing to do on the board in a lesson. */
function task(step: Record<string, unknown>, host: HTMLElement, done: (right: boolean) => void): void {
  const fen = String(step.fen);
  const goal = String(step.goal);
  const [kind, what = '', least = '0'] = goal.split(':');
  const list = what.split(',');
  let g = new Chess(fen);
  const me = g.turn;
  let stars = kind === 'stars' ? list.map(sq) : [];
  let at = 0;
  let slips = 0;
  let busy = false;
  const note = document.createElement('p');
  note.className = 'note';
  note.setAttribute('role', 'status');
  const show = document.createElement('button');
  show.type = 'button';
  show.textContent = 'Show me';
  const board = new Board(g, () => (busy ? 0 : me), played);
  board.flip(me < 0);
  board.star(stars);
  // Collecting stars: only the piece the lesson is about may move
  const hero = (): number => g.board.reduce((best, p, i) => (p * me > 0 && (best < 0 || Math.abs(p) > Math.abs(g.board[best])) ? i : best), -1);
  if (stars.length) board.may = (i) => i === hero();
  note.textContent = stars.length ? `Fewest moves: ${least}` : me < 0 ? 'You play black here' : '';
  host.append(board.root, note, show);
  const finish = (right: boolean) => {
    busy = true;
    show.remove();
    board.draw();
    done(right);
  };
  const reset = (text: string) => {
    slips++;
    busy = true;
    note.textContent = text;
    bad();
    window.setTimeout(() => {
      g = new Chess(fen);
      at = 0;
      stars = kind === 'stars' ? list.map(sq) : [];
      busy = false;
      board.set(g);
      board.star(stars);
      if (slips >= 2) help();
    }, 650);
  };
  function help(): void {
    if (stars.length) return board.mark(stars.map((i) => 'abcdefgh'[i & 7] + (8 - (i >> 3))));
    const m = kind === 'line' ? g.find(list[at]) : g.moves().find((x) => fits(goal, g, x));
    if (m) board.mark([`${uci(m).slice(0, 2)}>${uci(m).slice(2, 4)}`]);
  }
  show.addEventListener('click', () => {
    slips = Math.max(slips, 1);
    help();
  });
  function played(m: Move): void {
    const right = kind === 'line' ? uci(m) === list[at] : stars.length ? true : fits(goal, g, m);
    g.play(m);
    knock(0.45, 900, 0.05);
    board.mark([]);
    board.set(g, m);
    if (stars.length) {
      // Nobody answers here: it is always my move
      g.turn = me;
      g.ep = -1;
      at++;
      if (stars.includes(m.to)) {
        stars = stars.filter((s) => s !== m.to);
        knock(0.4, 2200, 0.07);
      }
      board.star(stars);
      const spare = at - Number(least);
      if (!stars.length) {
        note.textContent = spare > 0 ? `${at} moves. ${least} would do.` : `${at} ${at === 1 ? 'move' : 'moves'}, the fewest there are.`;
        return finish(slips === 0);
      }
      if (spare > 8 || !g.moves().some((x) => board.may(x.from))) reset('Stuck. Start again.');
      return;
    }
    if (!right) {
      const end = g.end();
      return reset(end === 'stalemate' ? 'That is stalemate, only a draw. Again.' : kind === 'mate' && g.inCheck() ? 'Check, but he gets away. Again.' : 'Not that one. Again.');
    }
    if (kind !== 'line' || at >= list.length - 1) return finish(slips === 0);
    at++;
    busy = true;
    window.setTimeout(() => {
      const reply = g.find(list[at])!;
      g.play(reply);
      at++;
      busy = false;
      knock(0.35, 760, 0.05);
      board.set(g, reply);
    }, 420);
  }
}
const course = new Course({
  key: 'chess-course',
  units: UNITS,
  pic: (name, host) => {
    const [fen, marks = ''] = name.split('|');
    const g = new Chess(fen);
    const b = new Board(g, () => 0, () => undefined);
    b.root.classList.add('still');
    b.mark(marks.split(' ').filter(Boolean));
    host.append(b.root);
  },
  task,
  after: { label: 'Play the computer', go: () => (view('play'), start('computer')) },
});

// ---------- A game ----------
let game: Chess | null = null;
let over: string | null = null;
let mode: 'computer' | 'friend' | 'room' = 'computer';
let names: [string, string] = ['', '']; // white, black
let mySide: Side | 0 = 1;
let level = load<Level>('chess-level', 'easy');
let wins: [number, number] = [0, 0];
let playedAs = '';
let round = 0;

const myTurn = (): Side | 0 => {
  if (!game || over) return 0;
  return mode === 'friend' || game.turn === mySide ? game.turn : 0;
};
const board = new Board(new Chess(), myTurn, (m) => (mode === 'room' ? table.move(uci(m)) : play(uci(m), false)));
$('felt').append(board.root);

/** Who this game counts against: not two people on one screen, and not a game I only watch. */
const rival = (): { id: string; name: string } | null => (mode === 'computer' ? { id: COMPUTER, name: 'Computer' } : mode === 'room' ? table.rival : null);
/** Puts this finished game in the score, or takes it back out. */
function count(undo = false): void {
  const vs = rival();
  if (vs && game && over) record('chess.html', vs.id, vs.name, over !== 'mate' ? 0 : game.turn < 0 === mySide > 0 ? 1 : -1, undo);
}
function play(name: string, quick: boolean): void {
  const m = game?.find(name);
  if (!game || !m) return;
  const took = game.play(m);
  board.mark([]);
  board.set(game, m);
  over = game.end();
  if (!quick) knock(took ? 0.65 : 0.45, took ? 520 : 900, took ? 0.08 : 0.05);
  if (over) {
    if (over === 'mate') wins[game.turn < 0 ? 0 : 1]++;
    count();
    const g = game;
    window.setTimeout(() => game === g && over && ended(), quick ? 0 : 1300);
    if (!quick) window.setTimeout(good, 300);
  }
  render();
  computer();
}
/** Works through its thinking a little at a time, so nothing on the page stops moving. */
function think(g: Chess, how: Level, then: (m: Move) => void): void {
  const work = thinking(g, how);
  const began = performance.now();
  const n = g.history.length;
  const on = () => {
    if (game !== g || g.history.length !== n) return; // a new game, or a move was taken back
    const until = performance.now() + 10;
    do {
      const r = work.next();
      if (r.done) return void window.setTimeout(() => game === g && g.history.length === n && then(r.value), Math.max(0, 480 - (performance.now() - began)));
    } while (performance.now() < until);
    window.setTimeout(on);
  };
  on();
}
function computer(): void {
  if (game && !over && mode === 'computer' && game.turn !== mySide) think(game, level, (m) => play(uci(m), false));
}
function fresh(who: [string, string], m: typeof mode, side: Side | 0): void {
  const pair = `${m} ${who.slice().sort().join()}`;
  if (pair !== playedAs) wins = [0, 0];
  else if (names[0] !== who[0]) wins = [wins[1], wins[0]];
  playedAs = pair;
  names = who;
  mode = m;
  mySide = side;
  const vs = rival();
  if (vs) {
    const [w, l] = scoreWith('chess.html', vs.id);
    wins = side > 0 ? [w, l] : [l, w];
  }
  round++;
  game = new Chess();
  over = null;
  board.flip(side < 0);
  board.mark([]);
  board.set(game);
  $('card').hidden = true;
  render();
  computer();
}
/** Colours change with every new game against the computer. */
function start(m: 'computer' | 'friend'): void {
  const side: Side = m === 'computer' && game && mode === 'computer' && mySide === 1 ? -1 : 1;
  table.leave();
  fresh(m === 'friend' ? ['White', 'Black'] : side > 0 ? ['You', 'Computer'] : ['Computer', 'You'], m, side);
}
function ended(): void {
  $('card-title').textContent = over === 'mate' ? `${names[game!.turn < 0 ? 0 : 1]} won` : 'A draw';
  $('card-text').textContent = ENDS[over!] + (wins[0] + wins[1] > 1 ? ` ${names[0]} ${wins[0]}, ${names[1]} ${wins[1]}.` : '');
  $('card').hidden = false;
  table.render();
}
function render(): void {
  const up = game ? [...game.board].reduce((s, p) => s + Math.sign(p) * [0, 1, 3, 3, 5, 9, 0][Math.abs(p)], 0) : 0;
  for (const i of [0, 1] as const) {
    const seat = $(`seat-${i}`);
    seat.querySelector('.seat-name')!.textContent = names[i];
    seat.classList.toggle('now', !!game && !over && (game.turn > 0 ? 0 : 1) === i);
    const ahead = i ? -up : up;
    seat.querySelector('.seat-up')!.textContent = ahead > 0 ? `+${ahead}` : '';
    const w = seat.querySelector<HTMLElement>('.seat-wins')!;
    w.textContent = String(wins[i]);
    w.hidden = wins[0] + wins[1] === 0;
  }
  const line = $('turn-line');
  line.hidden = !game || !!over;
  if (game && !over) {
    const check = game.inCheck() ? 'Check. ' : '';
    line.textContent = check + (myTurn() && mode !== 'friend' ? 'Your turn' : `${names[game.turn > 0 ? 0 : 1]} to play`);
  }
  const own = !!game && mode !== 'room';
  $('back').hidden = !own || !game!.history.length;
  $('tip').hidden = !own || !!over || !myTurn();
}
$('back').addEventListener('click', () => {
  if (!game || mode === 'room') return;
  // Against the computer both moves go, so it is my turn again
  const all = game.history.map(uci);
  if (over === 'mate') wins[game.turn < 0 ? 0 : 1]--;
  count(true);
  all.pop();
  if (mode === 'computer' && all.length && (all.length % 2 ? -1 : 1) !== mySide) all.pop();
  game = new Chess();
  let last: Move | null = null;
  for (const n of all) game.play((last = game.find(n)!));
  over = null;
  $('card').hidden = true;
  board.mark([]);
  board.set(game, last);
  render();
  computer();
});
$('tip').addEventListener('click', () => {
  if (game && myTurn()) think(game, 'hard', (m) => board.mark([`${uci(m).slice(0, 2)}>${uci(m).slice(2, 4)}`]));
});
const table: RoomTable<string> = new RoomTable<string>({
  page: 'chess.html',
  title: 'Chess',
  how: HOW,
  option: () => 0,
  begin: (s) => {
    if (!$('player').hidden) course.close();
    view('play');
    fresh(s.names, 'room', s.mySeat === 0 ? 1 : s.mySeat === 1 ? -1 : 0);
  },
  turn: () => (game && game.turn < 0 ? 1 : 0),
  over: () => !game || !!over,
  legal: (m): m is string => typeof m === 'string' && !!game?.find(m),
  play,
  busy: () => document.body.classList.contains('in-lesson') || (!!game && !over && mode !== 'room'),
  render: () => {
    for (const b of $('levels').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.level === level));
    $('vs-computer').textContent = game && mode === 'computer' ? 'Play the computer again' : 'Play the computer';
    // Someone invited, or I am joining: that happens on the Play side
    const called = !$('join-room').hidden || document.body.classList.contains('room-waiting');
    if (called && !document.body.classList.contains('in-lesson') && document.body.dataset.view !== 'play') view('play');
  },
});
$('levels').addEventListener('click', (e) => {
  const to = (e.target as HTMLElement).closest('button')?.dataset.level as Level | undefined;
  if (!to) return;
  level = to;
  save('chess-level', level);
  table.render();
});
$('vs-computer').addEventListener('click', () => start('computer'));
$('vs-friend').addEventListener('click', () => start('friend'));
$('restart').addEventListener('click', () => {
  table.leave();
  game = null;
  over = null;
  names = ['', ''];
  board.mark([]);
  board.set(new Chess());
  board.flip(false);
  $('card-title').textContent = 'Chess';
  $('card-text').textContent = HOW;
  $('card').hidden = false;
  render();
  table.render();
});
for (const b of document.querySelectorAll<HTMLElement>('.tabs button'))
  b.addEventListener('click', () => {
    view(b.dataset.view as View);
    if (b.dataset.view === 'learn') course.show();
  });
soundButton();
view('learn');
course.show();
render();
table.render();
// For tests
(window as unknown as { opiGame: unknown }).opiGame = {
  state: () => game && { board: [...game.board], turn: game.turn, over, mode, side: mySide, names, wins, moves: game.history.map(uci), round },
  room: () => table.linked,
  course: () => course.progress(),
  open: (id: string) => {
    const l = UNITS.flatMap((u) => u.lessons).find((x) => x.id === id);
    if (l) course.open(l);
  },
};
