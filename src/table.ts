// Two people in a room at one turn-based game. One invites, the first to join takes the other seat, anyone else who has
// the game open watches. A game is its seed, one option and the list of moves, so every screen works out the same board,
// and someone who comes later gets the list. Moves count only from the person whose turn it is, and only when legal.
import { connect, type GameLink } from './gamelink';
import { $, newSeed } from './gamekit';

export interface Seating {
  names: [string, string];
  /** Which seat is mine; -1 when I watch. */
  mySeat: 0 | 1 | -1;
  seed: number;
  opt: number;
}
export interface TableRules<M> {
  page: string;
  title: string;
  /** How to play, for the card. */
  how: string;
  /** The option to invite with (board size and such). */
  option(): number;
  /** Clears the board and starts a game between two people. */
  begin(s: Seating): void;
  turn(): 0 | 1;
  over(): boolean;
  legal(m: unknown): m is M;
  play(m: M, quick: boolean): void;
  /** A game that is not with the room is going on, so nothing may start over it. */
  busy(): boolean;
  /** The buttons on the card changed. */
  render(): void;
}
interface Msg {
  t?: unknown;
  [k: string]: unknown;
}
const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isSeats = (v: unknown): v is [string, string] => Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'string') && v[0] !== v[1];

export class RoomTable<M> {
  private link: GameLink | null = null;
  private table: { seats: [string, string]; mySeat: 0 | 1 | -1; seed: number; opt: number; moves: M[] } | null = null;
  private hosting: { seed: number; opt: number } | null = null;
  private joining: { from: string; timer: number } | null = null;
  private invitedBy: string | null = null;
  private askedMe = false;
  private asked = false;

  constructor(private readonly game: TableRules<M>) {
    $('vs-room').addEventListener('click', () => (this.opponent() ? this.again() : this.host()));
    $('join-room').addEventListener('click', () => this.invitedBy && this.join(this.invitedBy));
    $('cancel-room').addEventListener('click', () => {
      this.leave();
      this.say(game.how, game.title);
    });
    addEventListener('pagehide', () => this.leave());
    void connect(game.page).then((l) => {
      this.link = l;
      if (l) {
        l.onMessage((d, from) => this.hear(d, from));
        l.onMates(() => this.mates());
        l.send({ t: 'hi' });
        if (l.invite && (l.invite.d as Msg | null)?.t === 'invite') this.join(l.invite.from);
      }
      this.render();
    });
  }

  /** A game with the room is on this screen (also when it just ended). */
  get active(): boolean {
    return !!this.table;
  }
  get mySeat(): 0 | 1 | -1 {
    return this.table?.mySeat ?? -1;
  }
  /** Who I am playing in the room; null when I watch or play here. */
  get rival(): { id: string; name: string } | null {
    if (!this.table || this.table.mySeat === -1) return null;
    const id = this.table.seats[1 - this.table.mySeat];
    return { id, name: this.nameOf(id) };
  }
  get linked(): { mates: number } | null {
    return this.link && { mates: this.link.mates.length };
  }
  private nameOf(id: string): string {
    return this.link && id === this.link.self.id ? 'You' : (this.link?.nameOf(id) ?? 'Someone');
  }
  private opponent(): string | null {
    const o = this.table && this.table.mySeat !== -1 && this.game.over() ? this.table.seats[1 - this.table.mySeat] : null;
    return o && this.link?.mates.some((m) => m.id === o) ? o : null;
  }

  /** My own move: shown here and sent to the room. */
  move(m: M): void {
    if (!this.table || !this.link || this.table.mySeat !== this.game.turn() || this.game.over() || !this.game.legal(m)) return;
    this.link.send({ t: 'move', n: this.table.moves.length, m });
    this.table.moves.push(m);
    this.game.play(m, false);
  }
  /** Gets up, or stops inviting, and tells the others. */
  leave(): void {
    if (this.link && ((this.table && this.table.mySeat !== -1) || this.hosting || this.joining)) this.link.send({ t: 'leave' });
    this.table = null;
    this.stopWaiting();
  }
  private stopWaiting(): void {
    this.hosting = null;
    if (this.joining) window.clearTimeout(this.joining.timer);
    this.joining = null;
    this.asked = this.askedMe = false;
    this.render();
  }
  private host(): void {
    if (!this.link) return;
    this.leave();
    this.hosting = { seed: newSeed(), opt: this.game.option() };
    this.link.send({ t: 'invite' });
    this.say('Waiting for someone to join…');
  }
  private join(from: string): void {
    if (!this.link) return;
    this.leave();
    this.link.send({ t: 'join' }, from);
    this.joining = {
      from,
      timer: window.setTimeout(() => {
        this.joining = null;
        this.say('No answer. The game may have started without you.');
      }, 8000),
    };
    this.say(`Joining ${this.nameOf(from)}…`);
  }
  private open(other: string, opt: number): void {
    if (!this.link) return;
    const seats: [string, string] = [this.link.self.id, other];
    const seed = this.hosting?.seed ?? newSeed();
    this.link.send({ t: 'start', seed, opt, seats });
    this.sit(seats, 0, seed, opt, []);
  }
  private sit(seats: [string, string], mySeat: 0 | 1 | -1, seed: number, opt: number, moves: unknown[]): void {
    this.table = { seats, mySeat, seed, opt, moves: [] };
    this.stopWaiting();
    this.invitedBy = null;
    this.game.begin({ names: [this.nameOf(seats[0]), this.nameOf(seats[1])], mySeat, seed, opt });
    $('card').hidden = true;
    for (const m of moves) {
      if (this.game.over() || !this.game.legal(m)) break;
      this.table.moves.push(m);
      this.game.play(m, true);
    }
    this.render();
  }
  private again(): void {
    const o = this.opponent();
    if (!this.link || !o || !this.table) return;
    this.asked = true;
    this.link.send({ t: 'again' }, o);
    this.rematch();
  }
  /** Both asked: whoever went second goes first now, and starts it. */
  private rematch(): void {
    const o = this.opponent();
    if (o && this.table && this.asked && this.askedMe && this.table.mySeat === 1) return this.open(o, this.table.opt);
    if (o && this.asked) $('card-text').textContent = `Asked ${this.nameOf(o)} for a rematch…`;
    else if (o && this.askedMe) $('card-text').textContent = `${this.nameOf(o)} wants a rematch.`;
    this.render();
  }

  private hear(raw: unknown, from: string): void {
    const m = raw as Msg;
    if (!m || typeof m !== 'object' || !this.link) return;
    const t = this.table;
    const playing = !!t && t.mySeat !== -1 && !this.game.over();
    if (m.t === 'invite') {
      if (playing) return;
      if (this.hosting) {
        // Both invited at once: one of us keeps the table, always the same one on both sides.
        if (this.link.self.id < from) return this.link.send({ t: 'invite' }, from);
        return this.join(from);
      }
      this.invitedBy = from;
      this.render();
    } else if (m.t === 'join') {
      if (this.hosting) this.open(from, this.hosting.opt);
      else this.show(from);
    } else if (m.t === 'start') {
      if (!whole(m.seed) || !whole(m.opt) || !isSeats(m.seats) || m.seats[0] !== from) return;
      if (this.invitedBy === from) this.invitedBy = null;
      if (m.seats[1] === this.link.self.id) {
        if (!playing && (this.joining?.from === from || (this.asked && t?.seats.includes(from)))) this.sit(m.seats, 1, m.seed, m.opt, []);
      } else if (!playing && (this.joining || this.idle() || t?.mySeat === -1)) this.sit(m.seats, -1, m.seed, m.opt, []);
      this.render();
    } else if (m.t === 'move') {
      if (!t || !whole(m.n) || from === this.link.self.id || !t.seats.includes(from)) return;
      if (m.n > t.moves.length) return this.link.send({ t: 'watch' }, from); // one went missing: ask for the whole list
      if (m.n < t.moves.length || this.game.over() || from !== t.seats[this.game.turn()] || !this.game.legal(m.m)) return;
      t.moves.push(m.m);
      this.game.play(m.m, false);
    } else if (m.t === 'watch') this.show(from);
    else if (m.t === 'sync') {
      if (!whole(m.seed) || !whole(m.opt) || !isSeats(m.seats) || !m.seats.includes(from) || !Array.isArray(m.moves) || m.moves.length > 600) return;
      const mine = m.seats.indexOf(this.link.self.id) as 0 | 1 | -1;
      const behind = !!t && t.seed === m.seed && t.seats.join() === m.seats.join() && m.moves.length > t.moves.length;
      if (behind || (mine === -1 && (this.joining || this.idle() || t?.mySeat === -1))) this.sit(m.seats, mine, m.seed, m.opt, m.moves);
    } else if (m.t === 'again') {
      if (t && t.mySeat !== -1 && from === t.seats[1 - t.mySeat]) {
        this.askedMe = true;
        this.rematch();
      }
    } else if (m.t === 'leave') {
      if (this.invitedBy === from) this.invitedBy = null;
      if (this.joining?.from === from) {
        this.stopWaiting();
        this.say(`${this.nameOf(from)} stopped inviting.`);
      }
      this.gone(from);
      this.render();
    } else if (m.t === 'hi') {
      if (this.hosting) this.link.send({ t: 'invite' }, from);
      else if (t?.mySeat === 0 && !this.game.over()) this.show(from);
    }
  }
  /** Nothing is going on here, so a match in the room may show by itself. */
  private idle(): boolean {
    return !this.table && !this.hosting && !this.game.busy();
  }
  private show(to: string): void {
    const t = this.table;
    if (t && t.mySeat !== -1) this.link?.send({ t: 'sync', seed: t.seed, opt: t.opt, seats: t.seats, moves: t.moves }, to);
  }
  private gone(id: string): void {
    const t = this.table;
    if (!t?.seats.includes(id) || id === this.link?.self.id) return;
    const ended = this.game.over();
    const name = this.nameOf(id);
    this.table = null;
    this.asked = this.askedMe = false;
    this.say(t.mySeat === -1 ? 'That game is over.' : ended ? 'No rematch this time.' : 'The game ended there. Nobody won.', name === 'Someone' ? 'They left' : `${name} left`);
  }
  private mates(): void {
    const here = new Set(this.link!.mates.map((x) => x.id));
    for (const id of this.table?.seats ?? []) if (id !== this.link!.self.id && !here.has(id)) this.gone(id);
    if (this.invitedBy && !here.has(this.invitedBy)) this.invitedBy = null;
    if (this.joining && !here.has(this.joining.from)) {
      this.stopWaiting();
      this.say('They left the room.');
    }
    this.render();
  }
  private say(text: string, title = this.game.title): void {
    $('card-title').textContent = title;
    $('card-text').textContent = text;
    $('card').hidden = false;
    this.render();
  }

  /** The room's own buttons on the card. */
  render(): void {
    const here = !!this.link && this.link.mates.length > 0;
    const opp = this.opponent();
    const waiting = !!this.hosting || !!this.joining || (this.asked && !!opp);
    const invited = !!this.invitedBy && !waiting;
    $('vs-room').hidden = !here || waiting || invited;
    $('vs-room').textContent = opp ? 'Rematch' : 'Play someone here';
    $('join-room').hidden = !invited;
    if (this.invitedBy) $('join-room').textContent = `Join ${this.nameOf(this.invitedBy)}`;
    $('cancel-room').hidden = !waiting;
    document.body.classList.toggle('room-waiting', waiting);
    document.body.classList.toggle('room-first', here || invited);
    this.game.render();
  }
}
