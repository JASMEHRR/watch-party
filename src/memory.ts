// Memory: turn two cards, keep the pairs. Alone against your own best, against the computer, or with someone in the room.
import { Anchor, Bell, Bird, Castle, Compass, Crown, Feather, Fish, Flame, Gem, Key, LifeBuoy, Map as Chart, Moon, Sailboat, Shell, Snowflake, Star, Sun, Telescope, TreePalm, Umbrella, Waves, Wind, createElement as icon, type IconNode } from 'lucide';
import { $, knock, good, soundButton, load, save, newSeed } from './gamekit';
import { RoomTable } from './table';
import { COMPUTER, record, scoreWith } from './tally';
import { Pairs, SIZES, Recall, type Level } from './memory-engine';
import { backdrop } from './gamescene';

backdrop('deep');

const HOW = 'Turn over two cards. A pair is yours, and you go again.';
const FACES: [IconNode, string, string][] = [
  [Anchor, 'Anchor', '#8fd3ff'], [Fish, 'Fish', '#ffb37a'], [Sailboat, 'Boat', '#ffe08a'], [Shell, 'Shell', '#ffb3c7'], [Compass, 'Compass', '#9ff0c8'], [Star, 'Star', '#ffd75e'],
  [Moon, 'Moon', '#c9c4ff'], [Gem, 'Gem', '#7ff0ee'], [TreePalm, 'Palm', '#a5e887'], [LifeBuoy, 'Life ring', '#ff8f7f'], [Key, 'Key', '#f2c078'], [Crown, 'Crown', '#ffcf4a'],
  [Bird, 'Bird', '#a9e3ff'], [Sun, 'Sun', '#ffc24d'], [Bell, 'Bell', '#ffd9a0'], [Waves, 'Waves', '#74c4ff'], [Telescope, 'Telescope', '#d6b8ff'], [Chart, 'Map', '#e8d6a8'],
  [Flame, 'Flame', '#ff9a5c'], [Snowflake, 'Snow', '#d4f1ff'], [Feather, 'Feather', '#b9f0d8'], [Umbrella, 'Umbrella', '#ff9fd0'], [Castle, 'Castle', '#cfc6b8'], [Wind, 'Wind', '#c2e4e4'],
];

let game: Pairs | null = null;
let names: [string, string] = ['', ''];
let mode: 'alone' | 'computer' | 'friend' | 'room' = 'alone';
let size = load<number>('memory-size', 1);
if (!SIZES[size]) size = 1;
let level = load<Level>('memory-level', 'normal');
let recall = new Recall(level);
let began = 0;
/** Two wrong cards still show; the next move waits for them. */
let closing = 0;
let queue: [number, boolean][] = [];
const board = $('board');

const myTurn = (): boolean => !!game && !game.over && !closing && (mode === 'room' ? table.mySeat === game.turn : mode === 'computer' ? game.turn === 0 : true);

function deal(who: [string, string], m: typeof mode, seed: number, opt: number): void {
  window.clearTimeout(closing);
  closing = 0;
  queue = [];
  names = who;
  mode = m;
  const o = SIZES[opt] ? opt : 1;
  game = new Pairs(seed, o, m !== 'alone');
  recall = new Recall(level);
  began = 0;
  const [across, down] = SIZES[o];
  board.style.setProperty('--across', String(across));
  board.style.setProperty('--down', String(down));
  board.dataset.size = String(o);
  board.replaceChildren(
    ...game.cards.map((face, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mcard';
      b.style.setProperty('--n', String(i));
      const [pic, , color] = FACES[face];
      b.style.setProperty('--c', color);
      const back = document.createElement('span');
      back.className = 'back';
      const side = document.createElement('span');
      side.className = 'face';
      side.append(icon(pic, { 'stroke-width': 1.7 }));
      b.append(back, side);
      b.addEventListener('click', () => mine(i));
      return b;
    }),
  );
  $('card').hidden = true;
  render();
}
function mine(i: number): void {
  if (!myTurn() || !game!.legal(i)) return;
  if (mode === 'room') table.move(i);
  else turn(i, false);
}
function turn(i: number, quick: boolean): void {
  if (!game) return;
  if (closing) {
    // The other person is quicker than this screen: their card waits its moment.
    queue.push([i, quick]);
    return;
  }
  began ||= performance.now();
  const what = game.flip(i);
  recall.see(i, game.cards[i]);
  if (!quick) knock(0.35, 1700, 0.04);
  if (what === 'pair') {
    if (!quick) window.setTimeout(good, 260);
  } else if (what === 'miss') {
    if (quick) game.close();
    else {
      const g = game;
      closing = window.setTimeout(() => {
        closing = 0;
        if (game !== g) return;
        g.close();
        render();
        const next = queue.shift();
        if (next && g.legal(next[0])) {
          turn(...next);
          const rest = queue;
          queue = [];
          for (const q of rest) if (closing || game.legal(q[0])) turn(...q);
        } else computer();
      }, 950);
    }
  }
  render();
  if (game.over) {
    const g = game;
    const vs = rival();
    const seat = mode === 'room' && table.mySeat === 1 ? 1 : 0;
    if (vs) record('memory.html', vs.id, vs.name, Math.sign(g.found[seat] - g.found[1 - seat]) as 1 | -1 | 0);
    window.setTimeout(() => game === g && ended(), quick ? 0 : 900);
  } else if (what !== 'miss') computer();
}
/** Who this game counts against: not two people on one screen, and not a game I only watch. */
const rival = (): { id: string; name: string } | null => (mode === 'computer' ? { id: COMPUTER, name: 'Computer' } : mode === 'room' ? table.rival : null);
function computer(): void {
  const g = game;
  if (!g || mode !== 'computer' || g.turn !== 1 || g.over || closing) return;
  window.setTimeout(() => game === g && g.turn === 1 && !closing && !g.over && turn(recall.pick(g), false), g.up.length ? 700 : 900);
}
function ended(): void {
  const g = game!;
  if (mode === 'alone') {
    const secs = Math.round((performance.now() - began) / 1000);
    const best = load<Record<string, number>>('memory-best', {});
    const was = best[g.size];
    const now = !was || g.tries < was;
    if (now) save('memory-best', { ...best, [g.size]: g.tries });
    $('card-title').textContent = now && was ? 'A new best' : 'All found';
    $('card-text').textContent = `${g.tries} tries in ${secs} seconds.${was ? ` Your best ${now ? 'was' : 'is'} ${was}.` : ''}`;
  } else {
    const [a, b] = g.found;
    $('card-title').textContent = a === b ? 'A draw' : `${names[a > b ? 0 : 1]} won`;
    const vs = rival();
    const s = vs && scoreWith('memory.html', vs.id);
    $('card-text').textContent = `${names[0]} ${a}, ${names[1]} ${b}${vs && s ? `. Games won: you ${s[0]}, ${vs.name} ${s[1]}` : ''}`;
  }
  $('card').hidden = false;
  table.render();
}
function render(): void {
  const g = game;
  [...board.children].forEach((e, i) => {
    const open = !!g && (g.up.includes(i) || g.owner[i] >= 0);
    e.classList.toggle('open', open);
    e.classList.toggle('kept', !!g && g.owner[i] >= 0);
    e.classList.toggle('theirs', g?.owner[i] === 1);
    e.setAttribute('aria-label', open ? FACES[g!.cards[i]][1] : `Card ${i + 1}`);
  });
  board.classList.toggle('mine', myTurn());
  for (const i of [0, 1] as const) {
    const seat = $(`seat-${i}`);
    seat.hidden = mode === 'alone' && i === 1;
    seat.querySelector('.seat-name')!.textContent = g ? names[i] : '';
    seat.classList.toggle('now', !!g && !g.over && g.turn === i);
    const w = seat.querySelector<HTMLElement>('.seat-wins')!;
    w.hidden = !g;
    w.textContent = g ? (mode === 'alone' ? `${g.found[0]} of ${g.cards.length / 2}` : String(g.found[i])) : '';
  }
  const line = $('turn-line');
  line.hidden = !g || g.over;
  if (g) line.textContent = mode === 'alone' ? `${g.tries} ${g.tries === 1 ? 'try' : 'tries'}` : mode !== 'friend' && (mode === 'room' ? table.mySeat === g.turn : g.turn === 0) ? 'Your turn' : `${names[g.turn]} to play`;
}
const table: RoomTable<number> = new RoomTable<number>({
  page: 'memory.html',
  title: 'Memory',
  how: HOW,
  option: () => size,
  begin: (s) => deal(s.names, 'room', s.seed, s.opt),
  // Two wrong cards still showing means it is really the other one's turn already.
  turn: () => (game ? (closing ? ((1 - game.turn) as 0 | 1) : game.turn) : 0),
  over: () => !game || game.over,
  // While two wrong cards still show, a card from the other side is checked against the table as it will be.
  legal: (m): m is number => !!game && (closing ? typeof m === 'number' && Number.isInteger(m) && game.owner[m] === -1 : game.legal(m)),
  play: turn,
  busy: () => !!game && !game.over && mode !== 'room',
  render: () => {
    for (const b of $('levels').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.level === level));
    for (const b of $('sizes').querySelectorAll('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.size) === size));
  },
});
for (const [id, key] of [['levels', 'level'], ['sizes', 'size']] as const)
  $(id).addEventListener('click', (e) => {
    const to = (e.target as HTMLElement).closest('button')?.dataset[key];
    if (!to) return;
    if (key === 'level') save('memory-level', (level = to as Level));
    else save('memory-size', (size = Number(to)));
    table.render();
  });
const start = (m: 'alone' | 'computer' | 'friend') => {
  table.leave();
  deal(m === 'friend' ? ['Player 1', 'Player 2'] : ['You', 'Computer'], m, newSeed(), size);
};
$('alone').addEventListener('click', () => start('alone'));
$('vs-computer').addEventListener('click', () => start('computer'));
$('vs-friend').addEventListener('click', () => start('friend'));
$('restart').addEventListener('click', () => {
  table.leave();
  game = null;
  window.clearTimeout(closing);
  closing = 0;
  board.replaceChildren();
  $('card-title').textContent = 'Memory';
  $('card-text').textContent = HOW;
  $('card').hidden = false;
  render();
  table.render();
});
soundButton();
render();
table.render();
// For tests
(window as unknown as { opiGame: unknown }).opiGame = {
  state: () => game && { turn: game.turn, over: game.over, cards: game.cards, owner: [...game.owner], up: [...game.up], found: [...game.found], tries: game.tries, closing: !!closing, mode, seat: table.mySeat, names },
  room: () => table.linked,
};
