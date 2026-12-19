// The TV pairing page: shows a code, waits for a laptop to send a room, then opens that room in TV mode
// (the movie full screen, run with the remote). Inside Glass Home it answers Back by leaving straight away.

import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/jetbrains-mono';
import { newCode, waitForRoom } from './tvpair';

const LAST_KEY = 'opi-tv-last';
/** A code stays up this long, then a new one replaces it (an old one may have been seen by others). */
const CODE_MS = 10 * 60_000;

const codeEl = document.getElementById('code')!;
const waitEl = document.getElementById('wait')!;
const rejoin = document.getElementById('rejoin') as HTMLButtonElement;

function openRoom(room: string): void {
  try {
    localStorage.setItem(LAST_KEY, room);
  } catch {
    /* private storage: the room still opens, it just is not remembered */
  }
  location.href = `./#room=${encodeURIComponent(room)}&tv=1`;
}

let stop: (() => void) | null = null;
async function showCode(): Promise<void> {
  stop?.();
  const code = newCode();
  codeEl.textContent = `${code.slice(0, 3)} ${code.slice(3)}`;
  waitEl.textContent = 'Waiting for your laptop…';
  try {
    stop = await waitForRoom(code, (room) => {
      waitEl.textContent = 'Got it. Opening your room…';
      openRoom(room);
    });
  } catch {
    waitEl.textContent = 'Could not reach the internet. Trying again…';
    window.setTimeout(() => void showCode(), 8000);
  }
}

const last = (() => {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
})();
if (last) {
  rejoin.hidden = false;
  rejoin.textContent = `Rejoin ${last.replace(/-[a-z0-9]{3}$/, '').replace(/-/g, ' ')}`;
  rejoin.addEventListener('click', () => openRoom(last));
  rejoin.focus();
}

// Glass Home (the TV's home screen) passes Back and the remote's keys in when its own page has the focus.
addEventListener('message', (e) => {
  const m = e.data as { glasshome?: string; k?: string } | null;
  if (!m || typeof m !== 'object') return;
  if (m.glasshome === 'back') (e.source as Window | null)?.postMessage({ opi: 'leave' }, '*');
  else if (m.glasshome === 'key' && m.k === 'ok' && !rejoin.hidden) rejoin.click();
});

void showCode();
window.setInterval(() => void showCode(), CODE_MS);
