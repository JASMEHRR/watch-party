// OnePieceIt Camera FX: the toolbar popup. Settings save as they change; the Vanish button and Alt+Shift+V tell
// the call tab to vanish or come back.
import { EFFECTS, FREE_FX, HAND_SIGNS, isFxQuality, isHandSign, isTrailStyle } from '../../src/fx';
import { hashCode, normalizeCode } from '../../src/procode';
import { load, proOn, save, type ExtSettings } from './settings';

const LIST_URL = 'https://onepieceit.vercel.app/pro-codes.json';
const DAY = 86_400_000;
const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};

let s: ExtSettings;

async function activeTab(): Promise<number | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id ?? null;
}

async function tabState(): Promise<{ cameras: number; gone: boolean } | null> {
  const id = await activeTab();
  if (id === null) return null;
  try {
    return (await chrome.tabs.sendMessage(id, { type: 'state' })) as { cameras: number; gone: boolean };
  } catch {
    return null;
  }
}

async function renderTab(): Promise<void> {
  const st = await tabState();
  const go = $<HTMLButtonElement>('go');
  go.disabled = !st || st.cameras === 0;
  go.textContent = st?.gone ? 'Come back' : 'Vanish';
  $('where').textContent = !st
    ? 'Open a call in Meet, Teams, Zoom, Discord, Whereby or Jitsi.'
    : st.cameras === 0
      ? 'Ready. Turn your camera on in the call.'
      : 'Running on your camera in this tab.';
}

function render(): void {
  const pro = proOn(s);
  $<HTMLInputElement>('on').checked = s.on;
  document.querySelectorAll<HTMLButtonElement>('#grid button').forEach((b) => {
    b.classList.toggle('on', b.dataset.fx === s.effect);
    b.classList.toggle('locked', !pro && !FREE_FX.includes(b.dataset.fx as never));
  });
  $<HTMLSelectElement>('hand').value = s.hand ?? 'none';
  $('hand-how').textContent = HAND_SIGNS.find((h) => h.id === s.hand)?.how ?? 'Off. Use the button or the shortcut.';
  $<HTMLInputElement>('trail').checked = s.trail && pro;
  $<HTMLInputElement>('figure').checked = s.figure && pro;
  $<HTMLSelectElement>('trail-style').value = s.trailStyle;
  $<HTMLSelectElement>('quality').value = s.quality;
  if (pro && s.pro) {
    const when = s.pro.until === null ? 'for good' : `until ${new Date(s.pro.until).toLocaleDateString()}`;
    $('pro-state').textContent = `Pro is on ${when}. Every effect and Afterimage are unlocked.`;
  }
}

async function change(next: Partial<ExtSettings>): Promise<void> {
  s = { ...s, ...next };
  render();
  await save(s);
}

function note(text: string): void {
  $('pro-note').textContent = text;
}

async function unlock(raw: string): Promise<void> {
  const body = normalizeCode(raw);
  if (!body) return note('That does not look like a code. It looks like OPI-XXXX-XXXX-XXXX.');
  note('Checking...');
  try {
    const res = await fetch(LIST_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error(`the list answered ${res.status}`);
    const list = (await res.json()) as { codes?: Array<{ h: string; days?: number; until?: string }> };
    const h = await hashCode(body);
    const entry = list.codes?.find((c) => c.h === h);
    if (!entry) return note('That code is not valid. Check it and try again.');
    let until: number | null = null;
    if (entry.until && /^\d{4}-\d{2}-\d{2}$/.test(entry.until)) {
      const [y, m, d] = entry.until.split('-').map(Number);
      until = new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
    } else if (typeof entry.days === 'number' && entry.days > 0) until = Date.now() + entry.days * DAY;
    if (until !== null && until < Date.now()) return note('That code has run out.');
    await change({ pro: { code: body, until } });
    note('Pro is on.');
  } catch (err) {
    note(`Couldn't check the code: ${err instanceof Error ? err.message : String(err)}. Are you online?`);
  }
}

async function main(): Promise<void> {
  s = await load();
  for (const fx of EFFECTS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.fx = fx.id;
    b.textContent = fx.name;
    b.addEventListener('click', () => {
      if (!proOn(s) && !FREE_FX.includes(fx.id)) return note('That effect is part of Pro. Enter a code below.');
      void change({ effect: fx.id });
    });
    $('grid').append(b);
  }
  const hand = $<HTMLSelectElement>('hand');
  hand.add(new Option('None', 'none'));
  for (const h of HAND_SIGNS) hand.add(new Option(h.name, h.id));
  hand.addEventListener('change', () => void change({ hand: isHandSign(hand.value) ? hand.value : null }));
  $<HTMLInputElement>('on').addEventListener('change', (e) => void change({ on: (e.target as HTMLInputElement).checked }));
  $<HTMLInputElement>('trail').addEventListener('change', (e) => {
    const on = (e.target as HTMLInputElement).checked;
    if (on && !proOn(s)) {
      (e.target as HTMLInputElement).checked = false;
      return note('Afterimage is part of Pro. Enter a code below.');
    }
    void change({ trail: on });
  });
  const trailStyle = $<HTMLSelectElement>('trail-style');
  trailStyle.addEventListener('change', () => void change({ trailStyle: isTrailStyle(trailStyle.value) ? trailStyle.value : 'ghost' }));
  $<HTMLInputElement>('figure').addEventListener('change', (e) => {
    const on = (e.target as HTMLInputElement).checked;
    if (on && !proOn(s)) {
      (e.target as HTMLInputElement).checked = false;
      return note('The hand figure is part of Pro. Enter a code below.');
    }
    void change({ figure: on });
  });
  const quality = $<HTMLSelectElement>('quality');
  quality.addEventListener('change', () => void change({ quality: isFxQuality(quality.value) ? quality.value : 'auto' }));
  $('go').addEventListener('click', async () => {
    const id = await activeTab();
    if (id !== null) await chrome.tabs.sendMessage(id, { type: 'toggle' }).catch(() => undefined);
    setTimeout(() => void renderTab(), 400);
    setTimeout(() => void renderTab(), 2400);
  });
  $('pro-form').addEventListener('submit', (e) => {
    e.preventDefault();
    void unlock($<HTMLInputElement>('code').value);
  });
  render();
  await renderTab();
}

void main();
