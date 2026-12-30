// "Plays itself": a card, dice or wheel game goes on without anyone pressing. The screen whose turn it is presses the
// game's own buttons after giving everyone time, every screen can have the card read aloud, and a tap on the card
// stays on it. Stop, Slow and every button still work as always.
import { $, load, save } from './gamekit';
import { secondsIn } from './deck-stakes';
import { isStopped, whenSlowed, whenStopped } from './deck-safe';
import { awake, hush, reading, say, setReading } from './deck-speak';
import type { GameLink } from './gamelink';

const READ = 6;
const PLAIN = 38;
export function autoPlay(link: GameLink, w: { on: string; hint: string; stay: string; read: string; pace?: number }): void {
  let on = false;
  let held = false;
  let card = '';
  let since = Date.now();
  let paused = 0;
  let wait = 0;
  const bar = Object.assign(document.createElement('div'), { className: 'auto-bar' });
  const flip = (text: string, id: string, act: () => void) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', id, textContent: text });
    b.addEventListener('click', act);
    bar.append(b);
    return b;
  };
  const sw = flip(w.on, 'auto', () => set(!on, false, true));
  const rd = flip(w.read, 'auto-read', () => {
    setReading(!reading());
    if (reading()) say(card);
    draw();
  });
  const hint = Object.assign(document.createElement('p'), { className: 'said auto-hint' });
  $('far').after(bar);
  $('table').append(hint);
  const draw = () => {
    document.body.classList.toggle('auto', on);
    document.body.classList.toggle('held', on && held);
    sw.setAttribute('aria-pressed', String(on));
    rd.setAttribute('aria-pressed', String(reading()));
    rd.hidden = !on;
    hint.textContent = on ? (held ? w.stay : w.hint) : '';
  };
  function set(v: boolean, h: boolean, tell: boolean): void {
    // Time spent staying does not count against the card
    if (h && !held) paused = Date.now();
    if (!h && held) since += Date.now() - paused;
    if (v && !on) since = Date.now();
    on = v;
    held = v && h;
    awake(on);
    if (!on) hush();
    else if (tell) save('deck-auto', true);
    if (tell) {
      if (!on) save('deck-auto', false);
      link.send({ t: 'auto', on, held });
    }
    draw();
  }
  const q = (sel: string) => document.querySelector<HTMLButtonElement>(sel);
  /** One press, then time for it to land: pressing again would start a spin or a roll over. */
  const press = (b?: HTMLButtonElement | null, land = 1000): void => {
    wait = Date.now() + land;
    b?.click();
  };
  const seen = (e: HTMLElement | null): e is HTMLElement => !!e && e.getClientRects().length > 0;
  link.onMessage((raw) => {
    const m = raw as { t?: unknown; on?: unknown; held?: unknown } | null;
    if (m?.t === 'hi' && on) link.send({ t: 'auto', on, held });
    if (m?.t === 'auto' && typeof m.on === 'boolean' && typeof m.held === 'boolean' && (m.on !== on || m.held !== held)) set(m.on, m.held, false);
  });
  for (const id of ['deal', 'dice']) document.getElementById(id)?.addEventListener('click', (e) => on && !(e.target as HTMLElement).closest('button') && set(true, !held, true));
  whenStopped(() => set(false, false, false));
  whenSlowed(() => on && set(true, true, false));
  /** What the card says now, empty while it is still landing. */
  const text = (): string => {
    const line = document.getElementById('for')?.textContent || document.getElementById('deal-text')?.textContent || '';
    return line === '…' || document.querySelector('.rolling') ? '' : line;
  };
  window.setInterval(() => {
    const now = `${document.body.dataset.stake ?? ''}|${text()}`;
    const fresh = now !== card;
    if (fresh) {
      card = now;
      since = Date.now();
      paused = since;
      wait = 0;
      const out = document.querySelector('.stake-said.out')?.textContent;
      const open = document.body.dataset.stake === 'open' || seen(document.getElementById('answers'));
      if (on && (out || open)) say(out ?? text());
      return;
    }
    if (!on || held || isStopped() || document.body.classList.contains('asking') || Date.now() < wait) return;
    const been = ((Date.now() - since) / 1000) * (w.pace ?? 1);
    const stake = document.body.dataset.stake ?? '';
    if (stake === 'win') return set(false, false, false); // a prize is picked by a person
    const go = [q('#roll'), q('#spin')].find((b) => b && !b.hidden);
    const modes = [...document.querySelectorAll<HTMLButtonElement>('#modes button:not(:disabled)')].filter((b) => b.dataset.mode !== 'race');
    const mine = !!go || !q('#next')?.hidden || modes.length > 0;
    if (!mine) return;
    if (!stake && !q('#next')?.hidden && document.getElementById('answers')?.hidden === false) return void (been > PLAIN && press(q('#next')));
    if (!stake) {
      if (been < 1.5) return;
      // A few cards at one level, and the next level starts by itself
      const up = q('#heat .nudge');
      if (up && !up.disabled) return press(up);
      return press(go ?? modes[Math.floor(Math.random() * modes.length)], 5000);
    }
    if (stake === 'open') {
      const secs = secondsIn(document.getElementById('dice') ? [0, 1, 2].map((i) => document.getElementById(`d${i}`)?.textContent ?? '').join(' ') : text());
      const start = q('.stake-go');
      if (secs && start && !document.querySelector('.stake-time') && been > READ) return press(start);
      if (been < (secs ? secs + READ + 5 : PLAIN)) return;
      const did = document.querySelectorAll<HTMLButtonElement>('.stake-did');
      // Two buttons is a race: only the two of them know who won, so nobody scores and the night goes on
      return press(did.length === 1 ? did[0] : q('#next'));
    }
    if (stake === 'out' && been > PLAIN) press(q('#next'));
  }, 500);
  draw();
  if (load<boolean>('deck-auto', false)) window.setTimeout(() => !on && set(true, false, true), 1200);
}
