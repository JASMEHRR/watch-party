// One question at a time: a progress line, Back and Next, and big choices. Used by the form about you, the sheet and
// the first day of the habits game. All words come from the caller.
export interface Page {
  title: string;
  /** Why this is asked, in one line. */
  why?: string;
  body: () => HTMLElement;
  /** False keeps Next off. */
  ok?: () => boolean;
  next?: string;
}
export interface StepWords {
  back?: string;
  next?: string;
  of?: string;
}
export interface Steps {
  /** Draws the page again; by moves on. */
  go: (by?: number) => void;
  to: (n: number) => void;
}
const el = (tag: string, cls = '', text = ''): HTMLElement => Object.assign(document.createElement(tag), { className: cls, textContent: text });
/** pages is asked again on every draw, so an answer can add or drop later pages. */
export function steps(root: HTMLElement, w: StepWords, pages: () => Page[], done: () => void, at = 0): Steps {
  const draw = (moved = true) => {
    const all = pages();
    at = Math.max(0, Math.min(all.length - 1, at));
    const p = all[at];
    const bar = el('div', 'steps-bar');
    bar.setAttribute('role', 'progressbar');
    bar.ariaLabel = (w.of ?? '{n} of {m}').replace('{n}', String(at + 1)).replace('{m}', String(all.length));
    bar.append(...all.map((_, i) => el('i', i <= at ? 'on' : '')), el('small', '', bar.ariaLabel));
    const head = el('h2', '', p.title);
    head.tabIndex = -1;
    const foot = el('div', 'steps-foot');
    const back = Object.assign(document.createElement('button'), { type: 'button', className: 'steps-back', textContent: w.back ?? 'Back', hidden: at === 0 });
    back.addEventListener('click', () => api.go(-1));
    const next = Object.assign(document.createElement('button'), { type: 'button', className: 'go steps-next', textContent: p.next ?? w.next ?? 'Next', disabled: p.ok ? !p.ok() : false });
    next.addEventListener('click', () => (at >= pages().length - 1 ? done() : api.go(1)));
    foot.append(back, next);
    root.replaceChildren(bar, head, ...(p.why ? [el('p', 'said', p.why)] : []), p.body(), foot);
    if (moved) {
      root.scrollTop = 0;
      head.focus({ preventScroll: true });
    }
  };
  const api: Steps = {
    go(by = 0) {
      at += by;
      draw(by !== 0);
    },
    to(n) {
      at = n;
      draw();
    },
  };
  draw();
  return api;
}
/** Big buttons to choose from. Choosing calls take with everything now chosen. */
export function choices(items: { id: string; name: string; small?: string }[], on: string[], many: boolean, take: (on: string[]) => void): HTMLElement {
  const box = el('div', `picks${many ? ' many' : ''}`);
  for (const it of items) {
    const b = Object.assign(document.createElement('button'), { type: 'button' });
    b.dataset.pick = it.id;
    b.append(el('span', '', it.name));
    if (it.small) b.append(el('small', '', it.small));
    b.setAttribute('aria-pressed', String(on.includes(it.id)));
    b.addEventListener('click', () => {
      on = many ? (on.includes(it.id) ? on.filter((x) => x !== it.id) : [...on, it.id]) : [it.id];
      for (const x of box.querySelectorAll<HTMLElement>('button')) x.setAttribute('aria-pressed', String(on.includes(x.dataset.pick!)));
      take(on);
    });
    box.append(b);
  }
  return box;
}
