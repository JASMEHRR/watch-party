// All graphics off (Settings, Look, or the button on the start page): one switch for this device that stops
// everything drawn only for looks. The inline script in index.html sets the class before the first paint;
// plain.css does the page, and whatever draws by itself asks plainOn().

const KEY = 'opi-plain';
const EVENT = 'opi-plain';

/** It is off because this computer is weak, not because someone chose it. */
export function plainByItself(): boolean {
  try {
    return plainOn() && localStorage.getItem(KEY) === null;
  } catch {
    return false;
  }
}
export const plainOn = (): boolean => document.documentElement.classList.contains('plain');
export function setPlain(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Private window: it holds until the page closes.
  }
  document.documentElement.classList.toggle('plain', on);
  dispatchEvent(new Event(EVENT));
}
export const onPlain = (then: () => void): void => addEventListener(EVENT, then);
