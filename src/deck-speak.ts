// Reads a line aloud, so nobody has to look at a screen. Only a voice that lives on this device is used: some
// browsers offer voices that send the text to a server, and those are never picked.
import { load, save } from './gamekit';

const KEY = 'deck-read';
let on = load<boolean>(KEY, true) !== false;
export const reading = (): boolean => on;
const own = (): SpeechSynthesisVoice[] => ('speechSynthesis' in window ? speechSynthesis.getVoices().filter((v) => v.localService && /^en/i.test(v.lang)) : []);
/** False until the device has listed its voices, and for good when it has none. */
export const canRead = (): boolean => own().length > 0;
export function setReading(v: boolean): void {
  save(KEY, (on = v));
  if (!v) hush();
}
export function hush(): void {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}
export function say(text: string): void {
  if (!on || !text) return;
  const v = own().sort((a, b) => Number(/natural|zira|samantha|karen|female/i.test(b.name)) - Number(/natural|zira|samantha|karen|female/i.test(a.name)))[0];
  if (!v) return;
  hush();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = v;
  u.lang = v.lang;
  u.rate = 0.86;
  u.pitch = 0.9;
  u.volume = 0.8;
  speechSynthesis.speak(u);
}
if ('speechSynthesis' in window) speechSynthesis.getVoices(); // starts the list loading
/** Keeps the screen from going dark while hands are elsewhere. */
let lock: { release: () => Promise<void> } | null = null;
let want = false;
async function hold(): Promise<void> {
  if (!want || lock || document.visibilityState !== 'visible') return;
  try {
    const l = await navigator.wakeLock.request('screen');
    lock = l;
    l.addEventListener('release', () => (lock = null));
    if (!want) await l.release();
  } catch {
    // Not offered here, or the battery is low: the screen follows the device's own setting
  }
}
export function awake(v: boolean): void {
  want = v;
  if (v) void hold();
  else void lock?.release().catch(() => undefined);
}
document.addEventListener('visibilitychange', () => void hold());
