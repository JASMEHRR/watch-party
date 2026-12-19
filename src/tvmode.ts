// TV mode: the room page as a big screen run with a TV remote. Only the movie shows; a glass bar with the
// title, time and progress comes up on any button and while paused. Keys: OK or Play/Pause plays and pauses,
// left and right skip 10 seconds, rewind and fast forward 30, up shows the bar, down hides it, Back twice leaves.
// Inside Glass Home (the TV's home screen app) Back and the remote's keys arrive as messages from it.

import type { Party } from './party';
import type { MediaLike } from './youtube';

export interface TvHooks {
  media: () => MediaLike;
  party: () => Party | undefined;
  togglePlay: () => void;
  seekBy: (seconds: number) => void;
  leave: () => Promise<void>;
}

/** How long the bar stays up after a button. */
const SHOW_MS = 4000;
/** A second Back within this long leaves. */
const BACK_MS = 4000;

function clock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec % 60);
  const m = Math.floor(sec / 60) % 60;
  const h = Math.floor(sec / 3600);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

export function startTvMode(h: TvHooks): void {
  document.body.classList.add('tv');
  const inGlassHome = window.parent !== window;

  const osd = document.createElement('div');
  osd.className = 'tv-osd';
  osd.setAttribute('aria-live', 'polite');
  osd.innerHTML =
    '<div class="tv-osd-top"><span class="tv-state"></span><span class="tv-title"></span></div>' +
    '<div class="tv-bar"><i></i></div>' +
    '<div class="tv-osd-row"><span class="tv-time"></span><span class="tv-hint"></span><span class="tv-dur"></span></div>';
  const waitCard = document.createElement('div');
  waitCard.className = 'tv-wait';
  waitCard.innerHTML = '<p class="tv-wait-k">On the TV</p><p class="tv-wait-t">Connecting…</p><p class="tv-wait-s"></p>';
  document.body.append(osd, waitCard);
  const $ = <T extends Element>(root: Element, sel: string): T => root.querySelector(sel) as T;
  const stateEl = $<HTMLElement>(osd, '.tv-state');
  const titleEl = $<HTMLElement>(osd, '.tv-title');
  const fill = $<HTMLElement>(osd, '.tv-bar i');
  const timeEl = $<HTMLElement>(osd, '.tv-time');
  const durEl = $<HTMLElement>(osd, '.tv-dur');
  const hintEl = $<HTMLElement>(osd, '.tv-hint');
  const waitTitle = $<HTMLElement>(waitCard, '.tv-wait-t');
  const waitSub = $<HTMLElement>(waitCard, '.tv-wait-s');

  const HINT = 'OK play or pause   ◀ ▶ 10 s   ⏪ ⏩ 30 s   Back twice to leave';
  let showUntil = 0;
  let note = '';
  let backUntil = 0;

  function show(text = ''): void {
    showUntil = Date.now() + SHOW_MS;
    note = text;
    paint();
  }

  function paint(): void {
    const party = h.party();
    const movie = party?.movie.get() ?? null;
    const m = h.media();
    waitCard.hidden = !!movie;
    document.body.classList.toggle('tv-idle', !movie);
    if (!movie) {
      waitTitle.textContent = party?.selfId ? 'Connected' : 'Connecting…';
      waitSub.textContent = party?.selfId ? 'Pick a movie on your laptop and it plays here.' : '';
    }
    const visible = !!movie && (m.paused || Date.now() < showUntil);
    osd.classList.toggle('show', visible);
    if (!visible) return;
    titleEl.textContent = movie.name;
    stateEl.textContent = m.paused ? 'Paused' : 'Playing';
    stateEl.classList.toggle('paused', m.paused);
    const dur = m.duration;
    timeEl.textContent = clock(m.currentTime);
    durEl.textContent = Number.isFinite(dur) ? clock(dur) : '';
    fill.style.width = Number.isFinite(dur) && dur > 0 ? `${Math.min(100, (m.currentTime / dur) * 100)}%` : '0%';
    hintEl.textContent = Date.now() < showUntil && note ? note : HINT;
  }
  window.setInterval(paint, 250);
  // Inside Glass Home: say so while a movie plays, so its sleep timer does not turn the TV off mid-film.
  if (inGlassHome) {
    window.setInterval(() => {
      if (h.party()?.movie.get() && !h.media().paused) window.parent.postMessage({ opi: 'playing' }, '*');
    }, 30_000);
  }

  /** Back: the first press shows the bar and asks, a second one within a few seconds leaves. */
  function back(): 'stay' | 'leave' {
    if (Date.now() < backUntil) {
      void leave();
      return 'leave';
    }
    backUntil = Date.now() + BACK_MS;
    show('Press Back again to leave the room');
    return 'stay';
  }

  async function leave(): Promise<void> {
    sessionStorage.removeItem('opi-tv');
    await Promise.race([h.leave().catch(() => undefined), new Promise((r) => setTimeout(r, 1200))]);
    if (!inGlassHome) location.href = './tv.html';
  }

  function act(k: string): boolean {
    switch (k) {
      case 'ok':
      case 'playpause':
        h.togglePlay();
        show();
        return true;
      case 'play':
        if (h.media().paused) h.togglePlay();
        show();
        return true;
      case 'pause':
        if (!h.media().paused) h.togglePlay();
        show();
        return true;
      case 'left':
        h.seekBy(-10);
        show('Back 10 seconds');
        return true;
      case 'right':
        h.seekBy(10);
        show('Forward 10 seconds');
        return true;
      case 'rew':
        h.seekBy(-30);
        show('Back 30 seconds');
        return true;
      case 'ff':
        h.seekBy(30);
        show('Forward 30 seconds');
        return true;
      case 'up':
      case 'menu':
        show();
        return true;
      case 'down':
        showUntil = 0;
        paint();
        return true;
      case 'back':
        back();
        return true;
    }
    return false;
  }

  const KEYS: Record<string, string> = {
    Enter: 'ok',
    ' ': 'ok',
    MediaPlayPause: 'playpause',
    MediaPlay: 'play',
    MediaPause: 'pause',
    ArrowLeft: 'left',
    ArrowRight: 'right',
    MediaRewind: 'rew',
    MediaTrackPrevious: 'rew',
    MediaFastForward: 'ff',
    MediaTrackNext: 'ff',
    ArrowUp: 'up',
    ArrowDown: 'down',
    ContextMenu: 'menu',
    Escape: 'back',
    Backspace: 'back',
    GoBack: 'back',
    BrowserBack: 'back',
  };
  // Android key codes some TV browsers report with an empty key name.
  const CODES: Record<number, string> = { 23: 'ok', 85: 'playpause', 126: 'play', 127: 'pause', 89: 'rew', 90: 'ff', 82: 'menu', 4: 'back' };
  addEventListener(
    'keydown',
    (e) => {
      if (document.querySelector('dialog[open]')) return; // a dialog (a toast's choice) takes its own keys
      const k = KEYS[e.key] ?? CODES[e.keyCode];
      if (!k || e.repeat && (k === 'ok' || k === 'back' || k === 'playpause')) return;
      if (act(k)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true,
  );

  addEventListener('message', (e) => {
    const m = e.data as { glasshome?: string; k?: string } | null;
    if (!m || typeof m !== 'object' || e.source !== window.parent) return;
    if (m.glasshome === 'back') (e.source as Window).postMessage({ opi: back() }, '*');
    else if (m.glasshome === 'key' && typeof m.k === 'string') act(m.k);
  });

  // Glass Home sends its keys to whichever page has the focus: keep it on this one.
  window.focus();
  show();
}

/** On the captain's laptop: a TV that joined with Send to TV may always play, pause and seek. */
export function grantTvs(party: Party): void {
  if (!party.isHost()) return;
  const c = party.control.get();
  if (c.everyone) return;
  const tvs = Object.entries(party.profiles.getAll())
    .filter(([id, p]) => p?.tv && party.online().has(id) && !c.users.includes(id))
    .map(([id]) => id);
  if (tvs.length) party.control.set({ everyone: false, users: [...c.users, ...tvs] }).catch(() => undefined);
}
