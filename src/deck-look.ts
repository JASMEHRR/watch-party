// The look of the deck games: three looks, named by the deck. One button on the bar steps through them; the choice is
// kept on this device for all of them.
import { $, load, save } from './gamekit';

const LOOKS = ['1', '2', '3'];
const changed: ((t: string) => void)[] = [];
let look = String(load<string>('deck-look', '3'));
if (!LOOKS.includes(look)) look = '1';
let names = ['Look 1', 'Look 2', 'Look 3'];

export const lookNow = (): string => look;
export const onLook = (fn: (t: string) => void): void => void changed.push(fn);

function put(t: string): void {
  look = t;
  document.body.dataset.look = t;
  const b = document.getElementById('look');
  if (b) b.title = b.ariaLabel = `Look: ${names[LOOKS.indexOf(t)]}. Press for the next one`;
  for (const fn of changed) fn(t);
}
export function lookButton(named?: string[]): void {
  if (named?.length === 3) names = named;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'icon';
  b.id = 'look';
  b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-.9-.6-1.3-.6-2.1 0-.9.7-1.6 1.6-1.6H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10.5" cy="7.2" r="1.2"/><circle cx="15" cy="7.6" r="1.2"/></svg>';
  b.addEventListener('click', () => {
    const next = LOOKS[(LOOKS.indexOf(look) + 1) % LOOKS.length];
    save('deck-look', next);
    put(next);
    const chip = $('look-name');
    chip.textContent = names[LOOKS.indexOf(next)];
    chip.classList.remove('show');
    void chip.offsetWidth;
    chip.classList.add('show');
  });
  document.querySelector('.tools')?.prepend(b);
  const chip = document.createElement('span');
  chip.className = 'look-name';
  chip.id = 'look-name';
  chip.setAttribute('aria-live', 'polite');
  document.body.append(chip);
  put(look);
}
