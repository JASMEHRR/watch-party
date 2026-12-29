// A chess board you can play on: click or drag, legal moves shown, arrows and marks for lessons.
import { nameOf, sq, type Chess, type Move, type Side } from './chess-engine';

// Our own piece shapes, drawn in a 45 by 45 square.
const BASE = '<path d="M11 38.5h23v-3.2c0-1.6-1.6-2.3-3-2.8H14c-1.4.5-3 1.2-3 2.8z"/>';
const SHAPES: Record<number, string> = {
  1: `<path d="M16 32.5c.4-5 4-6.5 4-11h5c0 4.5 3.6 6 4 11z"/><circle cx="22.5" cy="14.5" r="6"/><path d="M17 21h11"/>${BASE}`,
  2: `<path d="M14.5 32.5c0-7.5 6.5-9 6.2-14.5-2.2 1.8-4.6 2.3-6.2 4.6-1 1.4-2.7 1.4-3.8.2-1.1-1.2-.9-2.6 0-3.9 2.3-3.3 3.3-7 6.6-9.200l-.3-4 4 2.700c8.5.2 12.6 7.2 12.6 14.6 0 4-.9 6.5-1.6 9.5z"/><circle class="eye" cx="18.3" cy="14.2" r="1.150"/><path class="line" d="M26 11.5c3 2.6 4.3 6.3 4 10.5"/>${BASE}`,
  3: `<path d="M16.5 32.5c.8-3 1.3-4.5 1-6.5-5.7-5.3-2.3-12.3 5-17.2 7.3 4.9 10.7 11.9 5 17.2-.3 2 .2 3.5 1 6.5z"/><circle cx="22.5" cy="7" r="2.5"/><path class="line" d="M22.5 14.5v7M19 18h7"/>${BASE}`,
  4: `<path d="M12.5 8h4.5v3h3.200V8h4.600v3H28V8h4.5v7.5l-3.2 2.7.9 14.300H14.800l.9-14.3-3.2-2.700z"/><path class="line" d="M15.7 18.200h13.6"/>${BASE}`,
  5: `<path d="M14 32.5l-4.6-17.3 7.2 7.600L18.2 11l4.3 10.5L26.8 11l1.6 11.8 7.2-7.600L31 32.5z"/><circle cx="8.8" cy="13.5" r="2.2"/><circle cx="17.9" cy="9.2" r="2.2"/><circle cx="27.1" cy="9.2" r="2.2"/><circle cx="36.2" cy="13.5" r="2.2"/><path class="line" d="M14 29.300h17"/>${BASE}`,
  6: `<path d="M22.5 4v8M18.8 7.300h7.4"/><path d="M14.5 32.5c-1.2-4.3-5.3-6-5.3-11 0-4.2 5.6-6.7 9.7-3.5.6-3 1.7-5 3.6-6.5 1.9 1.5 3 3.5 3.6 6.5 4.1-3.2 9.7-.7 9.7 3.5 0 5-4.1 6.7-5.3 11z"/><path class="line" d="M22.5 18v11M14.8 29.300h15.4"/>${BASE}`,
};
const NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
export const pieceSvg = (p: number): string => `<svg class="piece ${p > 0 ? 'white' : 'black'}" viewBox="0 0 45 45" aria-hidden="true">${SHAPES[Math.abs(p)]}</svg>`;

export class Board {
  readonly root = document.createElement('div');
  private readonly squares: HTMLButtonElement[] = [];
  private readonly ink = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private from = -1;
  private flipped = false;
  private marks: string[] = [];
  private last: Move | null = null;
  private stars: number[] = [];
  /** Lessons may let only one piece move. */
  may: (i: number) => boolean = () => true;
  private drag: { i: number; ghost: HTMLElement; x: number; y: number; moved: boolean; wasHeld: boolean } | null = null;

  constructor(
    private game: Chess,
    /** Whose pieces may be moved now (0 for nobody). */
    private readonly mover: () => Side | 0,
    private readonly onMove: (m: Move) => void,
  ) {
    this.root.className = 'cb';
    for (let i = 0; i < 64; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `sq${((i >> 3) + i) & 1 ? ' dark' : ''}`;
      b.dataset.sq = nameOf(i);
      this.squares.push(b);
    }
    this.ink.setAttribute('viewBox', '0 0 8 8');
    this.ink.classList.add('ink');
    this.root.addEventListener('pointerdown', (e) => this.down(e));
    this.root.addEventListener('pointermove', (e) => this.pull(e));
    this.root.addEventListener('pointerup', (e) => this.up(e));
    this.root.addEventListener('pointercancel', () => this.drop());
    // Enter or Space on a square, for playing with the keys
    this.root.addEventListener('click', (e) => {
      if (e.detail === 0) this.tap(this.at(e.target as Element));
    });
    this.flip(false);
  }
  set(game: Chess, last: Move | null = null): void {
    this.game = game;
    this.last = last;
    this.from = -1;
    this.draw();
  }
  flip(black: boolean): void {
    this.flipped = black;
    this.root.replaceChildren(...(black ? [...this.squares].reverse() : this.squares), this.ink);
    this.draw();
  }
  /** Squares to light up ('e4') and arrows ('e2>e4'). */
  mark(list: string[]): void {
    this.marks = list;
    this.draw();
  }
  star(list: number[]): void {
    this.stars = list;
    this.draw();
  }
  private targets(): Move[] {
    return this.from < 0 ? [] : this.game.moves().filter((m) => m.from === this.from);
  }
  draw(): void {
    const { board } = this.game;
    const targets = this.targets();
    const checked = this.game.inCheck() ? this.game.king(this.game.turn) : -1;
    const lit = new Set(this.marks.filter((m) => !m.includes('>')));
    const may = this.mover();
    this.squares.forEach((b, i) => {
      const p = board[i];
      const c = b.classList;
      c.toggle('held', i === this.from);
      c.toggle('last', !!this.last && (this.last.from === i || this.last.to === i));
      c.toggle('check', i === checked);
      c.toggle('lit', lit.has(nameOf(i)));
      c.toggle('can', targets.some((m) => m.to === i));
      c.toggle('mine', !!p && Math.sign(p) === may);
      const key = `${p}${this.stars.includes(i) ? '*' : ''}`;
      if (b.dataset.p !== key) {
        b.dataset.p = key;
        b.innerHTML = (p ? pieceSvg(p) : '') + (this.stars.includes(i) ? '<i class="star">★</i>' : '');
      }
      const x = i & 7;
      const y = i >> 3;
      b.dataset.file = y === (this.flipped ? 0 : 7) ? 'abcdefgh'[x] : '';
      b.dataset.rank = x === (this.flipped ? 7 : 0) ? String(8 - y) : '';
      b.setAttribute('aria-label', `${nameOf(i)}${p ? `, ${p > 0 ? 'white' : 'black'} ${NAMES[Math.abs(p)]}` : ''}`);
    });
    this.ink.innerHTML = this.marks
      .filter((m) => m.includes('>'))
      .map((m) => {
        const [a, b] = m.split('>').map((n) => {
          const i = this.flipped ? 63 - sq(n) : sq(n);
          return [(i & 7) + 0.5, (i >> 3) + 0.5];
        });
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const [ux, uy] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
        const [ex, ey] = [b[0] - ux * 0.45, b[1] - uy * 0.45];
        return `<path d="M${a[0] + ux * 0.3} ${a[1] + uy * 0.3}L${ex} ${ey}"/><path class="tip" d="M${b[0] - ux * 0.12} ${b[1] - uy * 0.12}L${ex - uy * 0.22} ${ey + ux * 0.22}L${ex + uy * 0.22} ${ey - ux * 0.22}z"/>`;
      })
      .join('');
  }
  private at(t: Element | null): number {
    const b = t?.closest<HTMLElement>('.sq');
    return b && this.root.contains(b) ? sq(b.dataset.sq!) : -1;
  }
  private own(i: number): boolean {
    return i >= 0 && !!this.game.board[i] && Math.sign(this.game.board[i]) === this.mover() && this.may(i);
  }
  private hold(i: number): void {
    this.from = i;
    this.draw();
  }
  private tryTo(i: number): boolean {
    const ms = this.targets().filter((m) => m.to === i);
    if (!ms.length || !this.mover()) return false;
    this.from = -1;
    if (ms[0].promo) this.promote(ms);
    else this.onMove(ms[0]);
    this.draw();
    return true;
  }
  private tap(i: number): void {
    if (i < 0 || this.tryTo(i)) return;
    this.hold(this.own(i) && i !== this.from ? i : -1);
  }
  /** A pawn on the last row: which piece should it become? */
  private promote(ms: Move[]): void {
    const box = document.createElement('div');
    box.className = 'promo';
    for (const m of ms) {
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = pieceSvg(m.promo! * this.game.turn);
      b.setAttribute('aria-label', NAMES[m.promo!]);
      b.addEventListener('click', () => {
        box.remove();
        this.onMove(m);
      });
      box.append(b);
    }
    this.root.append(box);
    box.querySelector('button')?.focus();
  }
  private down(e: PointerEvent): void {
    if ((e.target as Element).closest('.promo')) return;
    this.root.querySelector('.promo')?.remove();
    const i = this.at(e.target as Element);
    if (!this.own(i)) return this.tap(i);
    if (this.tryTo(i)) return;
    e.preventDefault();
    this.root.setPointerCapture(e.pointerId);
    const wasHeld = this.from === i;
    this.hold(i);
    const ghost = document.createElement('div');
    ghost.className = 'ghost';
    ghost.innerHTML = pieceSvg(this.game.board[i]);
    this.drag = { i, ghost, x: e.clientX, y: e.clientY, moved: false, wasHeld };
  }
  private pull(e: PointerEvent): void {
    const d = this.drag;
    if (!d) return;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
      d.moved = true;
      const size = this.squares[0].getBoundingClientRect().width;
      d.ghost.style.width = d.ghost.style.height = `${size * 1.12}px`;
      document.body.append(d.ghost);
      this.squares[d.i].classList.add('lifted');
    }
    d.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -58%)`;
  }
  private up(e: PointerEvent): void {
    const d = this.drag;
    if (!d) return;
    this.drop();
    if (d.moved) this.tryTo(this.at(document.elementFromPoint(e.clientX, e.clientY)));
    else if (d.wasHeld) this.hold(-1);
  }
  private drop(): void {
    this.drag?.ghost.remove();
    this.squares.forEach((s) => s.classList.remove('lifted'));
    this.drag = null;
  }
}
