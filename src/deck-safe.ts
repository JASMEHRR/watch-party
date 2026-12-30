// Slow and Stop, on every deck game. Stop covers every screen at once and ends whatever is running; the table goes on
// only when everyone has pressed the button. Nothing else in a game may block these two.
import type { GameLink } from './gamelink';

export interface CareWords {
  slow?: string;
  stop?: string;
  slowed?: string;
  stopped?: string;
  lines?: string[];
  on?: string;
  wait?: string;
}
const onStop: (() => void)[] = [];
export const whenStopped = (fn: () => void): void => void onStop.push(fn);
const onSlow: (() => void)[] = [];
export const whenSlowed = (fn: () => void): void => void onSlow.push(fn);
let stopNow: () => void = () => undefined;
export const stopAll = (): void => stopNow();
let stopped = false;
export const isStopped = (): boolean => stopped;

export function careButtons(link: GameLink, w: CareWords = {}): void {
  const ready = new Set<string>();
  /** Only people at the table count: someone in the call without the deck cannot press anything. */
  const here = new Set<string>([link.self.id]);
  const btn = (cls: string, text: string, act: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = text;
    b.addEventListener('click', act);
    return b;
  };
  const cover = document.createElement('section');
  cover.className = 'care-cover';
  cover.id = 'care-cover';
  cover.hidden = true;
  cover.setAttribute('role', 'alertdialog');
  cover.setAttribute('aria-labelledby', 'care-title');
  const title = Object.assign(document.createElement('h2'), { id: 'care-title', textContent: w.stopped ?? 'Stopped' });
  const list = document.createElement('ul');
  for (const l of w.lines ?? ['Take your time.']) list.append(Object.assign(document.createElement('li'), { textContent: l }));
  const state = Object.assign(document.createElement('p'), { className: 'said' });
  state.setAttribute('aria-live', 'polite');
  const go = btn('go', w.on ?? 'Carry on', () => {
    ready.add(link.self.id);
    link.send({ t: 'care', k: 'on' });
    look();
  });
  cover.append(title, list, state, go);
  const note = Object.assign(document.createElement('p'), { className: 'care-note', id: 'care-note', hidden: true });
  note.setAttribute('role', 'status');
  const look = () => {
    const all = [...here].filter((id) => id === link.self.id || link.mates.some((m) => m.id === id));
    if (stopped && all.every((id) => ready.has(id))) stopped = false;
    cover.hidden = !stopped;
    go.disabled = ready.has(link.self.id);
    state.textContent = go.disabled ? (w.wait ?? 'Waiting for the others.') : '';
  };
  const stop = () => {
    stopped = true;
    ready.clear();
    for (const fn of onStop) fn();
    look();
    go.focus();
  };
  let hush = 0;
  const slow = () => {
    for (const fn of onSlow) fn();
    note.textContent = w.slowed ?? 'Slow down';
    note.hidden = false;
    window.clearTimeout(hush);
    hush = window.setTimeout(() => (note.hidden = true), 12000);
  };
  stopNow = () => {
    link.send({ t: 'care', k: 'stop' });
    stop();
  };
  const bar = document.createElement('div');
  bar.className = 'care';
  bar.append(
    btn('care-slow', w.slow ?? 'Slow', () => {
      link.send({ t: 'care', k: 'slow' });
      slow();
    }),
    btn('care-stop', w.stop ?? 'Stop', stopNow),
  );
  bar.lastElementChild!.id = 'care-stop';
  document.body.append(bar, note, cover);
  link.onMessage((raw, from) => {
    const m = raw as { t?: unknown; k?: unknown } | null;
    here.add(from);
    if (m?.t !== 'care') return;
    if (m.k === 'stop') stop();
    else if (m.k === 'slow') slow();
    else if (m.k === 'on') {
      ready.add(from);
      look();
    }
  });
  link.onMates(look);
}
