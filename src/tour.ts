// The walkthrough inside a room: it lights up one button at a time and says what it is for. It opens by itself the first
// time someone starts a room on this device, and any time from More, Show me around. Nothing is pressed for you.

export interface TourStop {
  title: string;
  text: string;
  /** What to light up. A stop whose thing is not on screen is skipped; no target means the middle of the screen. */
  at?: () => HTMLElement | null;
}

const PAD = 8;
let close: (() => void) | null = null;
export const tourOpen = (): boolean => !!close;

const onScreen = (el: HTMLElement | null): el is HTMLElement => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight;
};

export function startTour(all: readonly TourStop[], done?: () => void): void {
  close?.();
  const stops = all.filter((s) => !s.at || onScreen(s.at()));
  if (!stops.length) return;
  const before = document.activeElement as HTMLElement | null;
  const root = document.createElement('div');
  root.className = 'tour';
  root.id = 'tour';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'tour-title');
  root.innerHTML = `<div class="tour-light"></div>
    <div class="tour-card">
      <h2 id="tour-title"></h2>
      <p id="tour-text" aria-live="polite"></p>
      <div class="tour-foot"><span class="tour-count"></span><button class="btn ghost mini" id="tour-skip" type="button">Skip</button><button class="btn mini" id="tour-back" type="button">Back</button><button class="btn primary mini" id="tour-next" type="button">Next</button></div>
    </div>`;
  document.body.append(root);
  const $ = <T extends HTMLElement>(s: string): T => root.querySelector<T>(s)!;
  const light = $('.tour-light');
  const card = $('.tour-card');
  let i = 0;

  const place = (): void => {
    const el = stops[i].at?.() ?? null;
    const r = onScreen(el) ? el.getBoundingClientRect() : null;
    light.classList.toggle('none', !r);
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    if (!r) {
      light.style.cssText = `left:${innerWidth / 2}px;top:${innerHeight / 2}px;width:0;height:0`;
      card.style.translate = `${Math.round((innerWidth - cw) / 2)}px ${Math.round((innerHeight - ch) / 2)}px`;
      return;
    }
    const x = Math.max(4, r.left - PAD);
    const y = Math.max(4, r.top - PAD);
    const w = Math.min(innerWidth - 4, r.right + PAD) - x;
    const h = Math.min(innerHeight - 4, r.bottom + PAD) - y;
    const round = Math.min(parseFloat(getComputedStyle(el!).borderTopLeftRadius) || 16, 40) + PAD;
    light.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;border-radius:${Math.min(round, h / 2)}px`;
    // Under it, or over it, or (something large) laid on its lower part: always whole and on screen
    let top = y + h + 14;
    if (top + ch > innerHeight - 10) top = y - ch - 14;
    if (top < 10) top = Math.min(innerHeight - ch - 10, Math.max(10, y + h - ch - 18));
    const left = Math.min(innerWidth - cw - 10, Math.max(10, x + w / 2 - cw / 2));
    card.style.translate = `${Math.round(left)}px ${Math.round(top)}px`;
  };
  const show = (n: number): void => {
    i = Math.max(0, Math.min(stops.length - 1, n));
    $('#tour-title').textContent = stops[i].title;
    $('#tour-text').textContent = stops[i].text;
    $('.tour-count').textContent = `${i + 1} of ${stops.length}`;
    $('#tour-back').hidden = i === 0;
    $('#tour-skip').hidden = i === stops.length - 1;
    $('#tour-next').textContent = i === stops.length - 1 ? 'Done' : 'Next';
    place();
    $('#tour-next').focus({ preventScroll: true });
  };
  const end = (): void => {
    removeEventListener('resize', place);
    document.removeEventListener('keydown', keys, true);
    clearInterval(follow);
    root.remove();
    close = null;
    before?.focus?.({ preventScroll: true });
    done?.();
  };
  const keys = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') end();
    else if (e.key === 'ArrowRight') show(i + 1);
    else if (e.key === 'ArrowLeft') show(i - 1);
    else if (e.key === 'Tab') {
      // Keep the focus on the card's own buttons
      const b = [...card.querySelectorAll<HTMLButtonElement>('button:not([hidden])')];
      const at = b.indexOf(document.activeElement as HTMLButtonElement);
      b[(at + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus();
    } else if (e.key !== 'Enter' && e.key !== ' ') return void e.stopPropagation(); // no shortcuts under it
    else return void e.stopPropagation();
    e.preventDefault();
    e.stopPropagation();
  };
  $('#tour-next').addEventListener('click', () => (i === stops.length - 1 ? end() : show(i + 1)));
  $('#tour-back').addEventListener('click', () => show(i - 1));
  $('#tour-skip').addEventListener('click', end);
  root.addEventListener('click', (e) => e.stopPropagation());
  addEventListener('resize', place);
  document.addEventListener('keydown', keys, true);
  const follow = window.setInterval(place, 400); // the room can move under it: someone joins, a film starts
  close = end;
  show(0);
}
