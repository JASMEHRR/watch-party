// Lessons in small steps: a path of short lessons, each a handful of cards, questions and things to do. What you get
// wrong comes back at the end of the lesson. Points, a day streak and what is done stay on this device.
import { $, good, bad, knock, load, save } from './gamekit';

export type Step =
  | { k: 'say'; t: string; text: string; pic?: string }
  | { k: 'pick'; q: string; options: string[]; ok: number; why: string; pic?: string }
  | { k: 'pairs'; q: string; pairs: [string, string][] }
  /** Something to do on the page's own board or tool; the page knows how. */
  | { k: 'do'; q: string; why: string; pic?: string; [more: string]: unknown };
export interface Lesson {
  id: string;
  title: string;
  steps: Step[];
}
export interface Unit {
  title: string;
  about: string;
  color: string;
  lessons: Lesson[];
}
export interface CourseHooks {
  /** Where progress is kept. */
  key: string;
  units: Unit[];
  /** Draws a step's picture. */
  pic(name: string, host: HTMLElement): void;
  /** Runs a 'do' step in host. Calls done once, with whether it was right the first time. */
  task?(step: Extract<Step, { k: 'do' }>, host: HTMLElement, done: (right: boolean) => void): void;
  /** A line under the path. */
  foot?: string;
  /** What to show on the last card for going on, besides the next lesson. */
  after?: { label: string; go(): void };
}
interface Saved {
  points: number;
  /** Stars for each lesson: 1 done, 2 almost no mistakes, 3 none. */
  done: Record<string, number>;
  day: string;
  streak: number;
}
const dayOf = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const button = (cls: string, text: string, act: () => void): HTMLButtonElement => {
  const b = el('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', act);
  return b;
};
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

export class Course {
  private saved: Saved;
  private readonly path = $('path');
  private readonly player = $('player');
  private lesson: Lesson | null = null;
  private queue: Step[] = [];
  private at = 0;
  private wrong = 0;
  private keys: ((e: KeyboardEvent) => void) | null = null;

  constructor(private readonly hooks: CourseHooks) {
    const s = load<Partial<Saved>>(hooks.key, {});
    this.saved = { points: Number(s.points) || 0, done: s.done && typeof s.done === 'object' ? s.done : {}, day: String(s.day ?? ''), streak: Number(s.streak) || 0 };
    addEventListener('keydown', (e) => {
      if (this.player.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
      this.keys?.(e);
    });
    this.draw();
  }
  private get lessons(): Lesson[] {
    return this.hooks.units.flatMap((u) => u.lessons);
  }
  /** Days in a row, still alive if the last one was yesterday. */
  private streak(): number {
    const y = new Date();
    y.setDate(y.getDate() - 1);
    return this.saved.day === dayOf(new Date()) || this.saved.day === dayOf(y) ? this.saved.streak : 0;
  }
  progress(): { done: number; all: number; points: number; streak: number } {
    return { done: this.lessons.filter((l) => this.saved.done[l.id]).length, all: this.lessons.length, points: this.saved.points, streak: this.streak() };
  }

  // ---------- The path ----------
  draw(): void {
    const p = this.progress();
    const next = this.lessons.find((l) => !this.saved.done[l.id]);
    const top = el('div', 'path-top');
    const days = el('span', 'stat');
    days.append(el('b', '', String(p.streak)), p.streak === 1 ? ' day in a row' : ' days in a row');
    const points = el('span', 'stat');
    points.append(el('b', '', String(p.points)), ' points');
    const part = el('span', 'stat');
    part.append(el('b', '', `${p.done} of ${p.all}`), ' lessons');
    top.append(days, points, part);
    let n = 0;
    this.path.replaceChildren(
      top,
      ...this.hooks.units.map((u, i) => {
        const s = el('section', 'unit');
        s.style.setProperty('--c', u.color);
        const head = el('header');
        head.append(el('span', 'unit-n', `Part ${i + 1}`), el('h2', '', u.title), el('p', '', u.about));
        const list = el('ol');
        for (const l of u.lessons) {
          const stars = this.saved.done[l.id] ?? 0;
          const li = el('li');
          li.style.setProperty('--x', String([0, 1, 1.6, 1, 0, -1, -1.6, -1][n++ % 8]));
          const b = button(`node${stars ? ' done' : ''}${l === next ? ' next' : ''}`, '', () => this.open(l));
          const face = el('span', 'node-face');
          if (stars) face.innerHTML = TICK;
          else face.textContent = String(u.lessons.indexOf(l) + 1);
          b.append(face, el('span', 'node-name', l.title));
          if (stars) b.append(el('span', 'node-stars', '★'.repeat(stars) + '☆'.repeat(3 - stars)));
          if (stars) b.querySelector('.node-stars')!.setAttribute('aria-label', `${stars} of 3 stars`);
          li.append(b);
          list.append(li);
        }
        s.append(head, list);
        return s;
      }),
      ...(this.hooks.foot ? [el('p', 'path-foot', this.hooks.foot)] : []),
    );
  }
  /** Brings the next lesson into view. */
  show(): void {
    this.draw();
    this.path.querySelector('.node.next')?.scrollIntoView({ block: 'center' });
  }

  // ---------- A lesson ----------
  open(l: Lesson): void {
    this.lesson = l;
    this.queue = [...l.steps];
    this.at = 0;
    this.wrong = 0;
    this.player.hidden = false;
    document.body.classList.add('in-lesson');
    this.step();
  }
  close(): void {
    this.player.hidden = true;
    this.player.replaceChildren();
    this.lesson = null;
    this.keys = null;
    document.body.classList.remove('in-lesson');
    this.show();
  }
  private frame(): { stage: HTMLElement; foot: HTMLElement } {
    const head = el('header', 'player-top');
    const x = button('icon', '', () => this.close());
    x.setAttribute('aria-label', 'Leave the lesson');
    x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    const bar = el('div', 'bar');
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-valuenow', String(Math.round((this.at / this.queue.length) * 100)));
    const fill = el('i');
    fill.style.width = `${(this.at / this.queue.length) * 100}%`;
    bar.append(fill);
    head.append(x, bar);
    const stage = el('div', 'stage-in');
    const foot = el('footer', 'player-foot');
    this.player.replaceChildren(head, stage, foot);
    return { stage, foot };
  }
  private step(): void {
    const s = this.queue[this.at];
    if (!s) return this.finish();
    const { stage, foot } = this.frame();
    const picture = (name?: string) => {
      if (!name) return;
      const host = el('div', 'pic');
      stage.append(host);
      this.hooks.pic(name, host);
    };
    const title = (text: string) => {
      const h = el('h2', '', text);
      h.tabIndex = -1;
      stage.append(h);
      h.focus({ preventScroll: true });
    };
    if (s.k === 'say') {
      title(s.t);
      picture(s.pic);
      stage.append(el('p', 'say', s.text));
      this.goOn(foot, 'Continue');
    } else if (s.k === 'pick') {
      title(s.q);
      picture(s.pic);
      const list = el('div', 'options');
      // Shuffled, so the place of the answer tells nothing. Yes and No, True and False keep their order.
      const order = s.options.map((_, i) => i);
      if (!/^(yes|true)$/i.test(s.options[0])) for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      const all = order.map((i, n) => {
        const b = button('option', '', () => answer(i));
        b.append(el('i', '', String(n + 1)), el('span', '', s.options[i]));
        b.dataset.i = String(i);
        return b;
      });
      const answer = (i: number) => {
        for (const b of all) {
          b.disabled = true;
          if (Number(b.dataset.i) === s.ok) b.classList.add('right');
          else if (Number(b.dataset.i) === i) b.classList.add('wrong');
        }
        this.told(foot, i === s.ok, s.why);
      };
      list.append(...all);
      stage.append(list);
      this.keys = (e) => {
        const n = Number(e.key);
        if (n >= 1 && n <= order.length) answer(order[n - 1]);
      };
    } else if (s.k === 'pairs') {
      title(s.q);
      this.pairs(s, stage, foot);
    } else {
      title(s.q);
      const host = el('div', 'task');
      stage.append(host);
      this.keys = null;
      this.hooks.task?.(s, host, (right) => this.told(foot, right, s.why, 'You got there'));
    }
  }
  private pairs(s: Extract<Step, { k: 'pairs' }>, stage: HTMLElement, foot: HTMLElement): void {
    const mix = (n: number) => Array.from({ length: n }, (_, i) => i).sort(() => Math.random() - 0.5);
    const grid = el('div', 'pairs');
    let left: HTMLButtonElement | null = null;
    let slips = 0;
    let open = s.pairs.length;
    this.keys = null;
    const sides = ([0, 1] as const).map((side) =>
      mix(s.pairs.length).map((i) => {
        const b = button('option', s.pairs[i][side], () => {
          if (!left || left.dataset.side === String(side)) {
            left?.classList.remove('held');
            left = left === b ? null : b;
            left?.classList.add('held');
            return knock(0.25, 1600, 0.03);
          }
          const other = left;
          left = null;
          other.classList.remove('held');
          if (other.dataset.i === b.dataset.i) {
            for (const x of [other, b]) {
              x.classList.add('right');
              x.disabled = true;
            }
            knock(0.4, 1900, 0.05);
            if (!--open) this.told(foot, slips < 2, slips ? 'All matched.' : 'All matched without a slip.');
          } else {
            slips++;
            bad();
            for (const x of [other, b]) {
              x.classList.add('wrong');
              window.setTimeout(() => x.classList.remove('wrong'), 500);
            }
          }
        });
        b.dataset.i = String(i);
        b.dataset.side = String(side);
        return b;
      }),
    );
    for (let i = 0; i < s.pairs.length; i++) grid.append(sides[0][i], sides[1][i]);
    stage.append(grid);
  }
  /** The answer, and why. A wrong one comes back at the end. */
  private told(foot: HTMLElement, right: boolean, why: string, almost = 'Not quite'): void {
    if (right) good();
    else {
      bad();
      this.wrong++;
      this.queue.push(this.queue[this.at]);
    }
    const box = el('div', `verdict ${right ? 'yes' : 'no'}`);
    box.setAttribute('role', 'status');
    box.append(el('b', '', right ? ['Right', 'Yes', 'Well done', 'Exactly'][this.at % 4] : almost), el('span', '', right ? why : `${why} This one comes back at the end.`));
    foot.append(box);
    foot.classList.add(right ? 'yes' : 'no');
    this.goOn(foot, 'Continue');
  }
  private goOn(foot: HTMLElement, label: string, act?: () => void): void {
    let gone = false;
    const go = () => {
      if (gone) return;
      gone = true;
      if (act) return act();
      this.at++;
      this.step();
    };
    foot.append(button('go', label, go));
    const ready = performance.now() + 250; // the key that answered must not skip the reason as well
    this.keys = (e) => {
      if ((e.key !== 'Enter' && e.key !== ' ') || performance.now() < ready || e.repeat) return;
      e.preventDefault();
      go();
    };
  }
  private finish(): void {
    const l = this.lesson!;
    const stars = this.wrong === 0 ? 3 : this.wrong <= 2 ? 2 : 1;
    const before = this.saved.done[l.id] ?? 0;
    const won = (before ? 5 : 10) + (this.wrong === 0 ? 5 : 0);
    const today = dayOf(new Date());
    const firstToday = this.saved.day !== today;
    if (firstToday) this.saved.streak = this.streak() + 1;
    this.saved.day = today;
    this.saved.points += won;
    this.saved.done[l.id] = Math.max(before, stars);
    save(this.hooks.key, this.saved);
    good();
    const { stage, foot } = this.frame();
    stage.classList.add('finish');
    const row = el('p', 'big-stars', '★'.repeat(stars) + '☆'.repeat(3 - stars));
    row.setAttribute('aria-label', `${stars} of 3 stars`);
    const p = this.progress();
    stage.append(row, el('h2', '', p.done === p.all ? 'You finished every lesson' : 'Lesson done'), el('p', 'say', `${l.title}. ${won} points${this.wrong ? '' : ', no mistakes'}.${firstToday ? ` ${this.saved.streak} ${this.saved.streak === 1 ? 'day' : 'days'} in a row.` : ''}`));
    const next = this.lessons[this.lessons.indexOf(l) + 1];
    const { after } = this.hooks;
    if (after)
      foot.append(
        button('', after.label, () => {
          this.close();
          after.go();
        }),
      );
    foot.append(button('', 'All lessons', () => this.close()));
    if (next) this.goOn(foot, 'Next lesson', () => this.open(next));
    else this.goOn(foot, 'Done', () => this.close());
  }
}
