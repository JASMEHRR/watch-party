// What every board game for two needs around its board: who plays, the seats on the bar, the card at the start and the
// end, the computer, the running score, and the room (table.ts). A game brings its rules and draws its own board.
import { $, bad, clink, load, newSeed, save, soundButton } from './gamekit';
import { RoomTable } from './table';
import { COMPUTER, record, scoreWith, type GamePage } from './tally';

export type Level = 'easy' | 'normal' | 'hard';
export interface DuelGame<M> {
  page: GamePage;
  title: string;
  how: string;
  setup(seed: number): void;
  turn(): 0 | 1;
  over(): boolean;
  winner(): 0 | 1 | null;
  legal(m: unknown): m is M;
  /** Plays and shows a move. Returns how long showing it takes, in milliseconds. */
  play(m: M, quick: boolean): number;
  think(level: Level): M;
  /** Points by seat, for the bar and the end card. */
  points(): [number, number];
  /** Says more than "Your turn" when there is something to say. */
  news?(): string;
  /** Something changed: draw it again. */
  draw(): void;
}

export class Duel<M> {
  mode: 'computer' | 'friend' | 'room' = 'computer';
  names: [string, string] = ['', ''];
  on = false;
  /** The person (0 or 1, their colour) in seat 0, the one who goes first. */
  private first: 0 | 1 = 0;
  private round = 0;
  private level: Level;
  /** Until then a move is still being shown. */
  private shownAt = 0;
  readonly table: RoomTable<M>;

  constructor(private readonly game: DuelGame<M>) {
    this.level = load<Level>(`${game.page}-level`, 'normal');
    this.table = new RoomTable<M>({
      page: game.page,
      title: game.title,
      how: game.how,
      option: () => 0,
      begin: (s) => this.fresh(s.names, 'room', 0, s.seed),
      turn: () => game.turn(),
      over: () => !this.on || game.over(),
      legal: (m): m is M => this.on && game.legal(m),
      play: (m, quick) => this.show(m, quick),
      busy: () => this.on && !game.over() && this.mode !== 'room',
      render: () => {
        for (const b of $('levels').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.level === this.level));
        $('vs-computer').textContent = this.on && this.mode === 'computer' ? 'Play the computer again' : 'Play the computer';
      },
    });
    $('levels').addEventListener('click', (e) => {
      const to = (e.target as HTMLElement).closest('button')?.dataset.level as Level | undefined;
      if (!to) return;
      this.level = to;
      save(`${game.page}-level`, to);
      this.table.render();
    });
    $('vs-computer').addEventListener('click', () => this.start('computer'));
    $('vs-friend').addEventListener('click', () => this.start('friend'));
    $('restart').addEventListener('click', () => {
      this.table.leave();
      this.on = false;
      this.round++;
      this.names = ['', ''];
      game.setup(1);
      $('card-title').textContent = game.title;
      $('card-text').textContent = game.how;
      $('card').hidden = false;
      this.render();
      this.table.render();
    });
    soundButton();
  }
  /** Shows the empty board and the card. Called by the game once it holds this duel. */
  open(): void {
    this.game.setup(1);
    this.render();
    this.table.render();
  }

  /** Whose colour a seat has. Seat 0 is whoever goes first, so colours go by person instead. */
  person(seat: 0 | 1): 0 | 1 {
    return this.first ? ((1 - seat) as 0 | 1) : seat;
  }
  myTurn(): boolean {
    if (!this.on || this.game.over() || performance.now() < this.shownAt) return false;
    if (this.mode === 'room') return this.table.mySeat === this.game.turn();
    return this.mode === 'friend' || this.person(this.game.turn()) === 0;
  }
  /** A tap on the board. */
  mine(m: M): void {
    if (!this.myTurn() || !this.game.legal(m)) return;
    if (this.mode === 'room') this.table.move(m);
    else this.show(m, false);
  }
  private start(m: 'computer' | 'friend'): void {
    const starts = this.on && this.mode === m ? ((1 - this.first) as 0 | 1) : 0;
    this.table.leave();
    this.fresh(m === 'computer' ? ['You', 'Computer'] : ['Player 1', 'Player 2'], m, starts, newSeed());
  }
  private fresh(names: [string, string], mode: typeof this.mode, first: 0 | 1, seed: number): void {
    this.round++;
    this.names = names;
    this.mode = mode;
    this.first = first;
    this.on = true;
    this.shownAt = 0;
    this.game.setup(seed);
    $('card').hidden = true;
    this.render();
    this.computer();
  }
  private rival(): { id: string; name: string } | null {
    return this.mode === 'computer' ? { id: COMPUTER, name: 'Computer' } : this.mode === 'room' ? this.table.rival : null;
  }
  private show(m: M, quick: boolean): void {
    const ms = this.game.play(m, quick);
    const round = this.round;
    const now = performance.now();
    this.shownAt = quick ? 0 : Math.max(now, this.shownAt) + ms;
    const wait = Math.max(0, this.shownAt - now);
    this.render();
    if (this.game.over()) {
      const w = this.game.winner();
      const mySeat = this.mode === 'room' && this.table.mySeat === 1 ? 1 : 0;
      const won = w !== null && (this.mode === 'room' ? w === mySeat : this.person(w) === 0);
      const vs = this.rival();
      if (vs) record(this.game.page, vs.id, vs.name, w === null ? 0 : won ? 1 : -1);
      if (!quick) window.setTimeout(() => (vs && !won ? bad() : [0, 1, 2, 3].forEach((i) => window.setTimeout(() => clink(0.4, 1 + i * 0.09), i * 110))), wait + 150);
      window.setTimeout(() => this.round === round && this.ended(), quick ? 0 : wait + 1100);
      return;
    }
    if (wait) window.setTimeout(() => this.round === round && this.render(), wait + 20);
    this.computer(wait);
  }
  private computer(after = 0): void {
    if (this.mode !== 'computer' || this.game.over() || this.person(this.game.turn()) !== 1) return;
    const round = this.round;
    window.setTimeout(() => {
      if (this.round === round && !this.game.over() && this.person(this.game.turn()) === 1) this.show(this.game.think(this.level), false);
    }, after + 650);
  }
  private ended(): void {
    const w = this.game.winner();
    const p = this.game.points();
    const by = [p[this.person(0)], p[this.person(1)]];
    const vs = this.rival();
    const s = vs && scoreWith(this.game.page, vs.id);
    $('card-title').textContent = w === null ? 'A draw' : `${this.names[this.person(w)]} won`;
    $('card-text').textContent = `${this.names[0]} ${by[0]}, ${this.names[1]} ${by[1]}.${vs && s ? ` Games won: you ${s[0]}, ${vs.name} ${s[1]}.` : ''}`;
    $('card').hidden = false;
    this.table.render();
  }
  render(): void {
    const p = this.game.points();
    const now = this.on && !this.game.over();
    for (const i of [0, 1] as const) {
      const seat = $(`seat-${i}`);
      seat.querySelector('.seat-name')!.textContent = this.names[i];
      seat.classList.toggle('now', now && this.person(this.game.turn()) === i);
      const w = seat.querySelector<HTMLElement>('.seat-wins')!;
      w.textContent = String(p[this.person(i)]);
      w.hidden = !this.on;
    }
    const line = $('turn-line');
    line.hidden = !now;
    if (now) {
      const mine = this.mode === 'room' ? this.table.mySeat === this.game.turn() : this.mode === 'computer' && this.person(this.game.turn()) === 0;
      line.textContent = [this.game.news?.(), mine ? 'Your turn' : `${this.names[this.person(this.game.turn())]} to play`].filter(Boolean).join(' ');
    }
    document.body.classList.toggle('my-turn', this.myTurn());
    document.body.dataset.who = String(this.person(this.game.turn()));
    this.game.draw();
  }
}
