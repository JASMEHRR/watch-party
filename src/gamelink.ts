// Inside a game page: plays against the people in the room through the page that holds the game.
// The room page answers a hello with who is here, then passes messages both ways. Opened on its own
// (no room around it), a game gets null and plays alone.

export interface Mate {
  id: string;
  name: string;
}
export interface Invite {
  from: string;
  d: unknown;
}
export interface GameLink {
  self: Mate;
  /** Everyone else in the room right now. */
  mates: Mate[];
  /** An invite the person tapped Join on before this game opened. */
  invite: Invite | null;
  /** The room's private deck, when the room unlocked it; null otherwise. */
  deck: unknown;
  onDeck(fn: (deck: unknown) => void): void;
  /** Sends to one person, or to everyone when to is left out. */
  send(d: unknown, to?: string): void;
  onMessage(fn: (d: unknown, from: string) => void): void;
  onMates(fn: (mates: Mate[]) => void): void;
  nameOf(id: string): string;
}

const isMate = (m: unknown): m is Mate =>
  !!m && typeof (m as Mate).id === 'string' && typeof (m as Mate).name === 'string';

/** Outside a room the game has its own full screen button; in a room the bar above it has one. F works in both. */
let inRoom = false;
function full(): void {
  if (inRoom) return window.parent.postMessage({ opi: 'game-full' }, location.origin);
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  else void document.documentElement.requestFullscreen?.().catch(() => undefined);
}
function fullKey(): void {
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyF' || e.repeat || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || document.body.classList.contains('sketch') || (e.target as Element).closest?.('input, textarea, select')) return;
    e.preventDefault();
    full();
  });
}
/** The ? on every game's bar, and the H key. */
function howButton(game: string): void {
  const show = () => void import('./howto').then((m) => m.showHow(game, document.title.split(/ [-|:·] /)[0])).catch(() => undefined);
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'icon';
  b.id = 'how';
  b.title = 'How to play (H)';
  b.ariaLabel = 'How to play';
  b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 9a3.5 3.5 0 1 1 5.4 2.9c-1.2.8-1.9 1.5-1.9 2.8"/><path d="M12 18.6v.1"/></svg>';
  b.addEventListener('click', show);
  document.querySelector('.tools')?.prepend(b);
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyH' || e.repeat || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest?.('input, textarea, select')) return;
    show();
  });
}
function fullButton(): void {
  const tools = document.querySelector('.tools');
  if (!tools || !document.fullscreenEnabled) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'icon';
  b.id = 'full';
  const named = () => {
    const on = !!document.fullscreenElement;
    b.title = b.ariaLabel = on ? 'Leave full screen' : 'Full screen';
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${on ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'}"/></svg>`;
  };
  named();
  document.addEventListener('fullscreenchange', named);
  b.addEventListener('click', full);
  tools.append(b);
}

export async function connect(game: string, waitMs = 1500): Promise<GameLink | null> {
  fullKey();
  howButton(game);
  const link = await reach(game, waitMs);
  inRoom = !!link;
  if (!link) fullButton();
  return link;
}
function reach(game: string, waitMs: number): Promise<GameLink | null> {
  if (window.parent === window) return Promise.resolve(null);
  return new Promise((resolve) => {
    const onMsg: ((d: unknown, from: string) => void)[] = [];
    const onMates: ((m: Mate[]) => void)[] = [];
    const onDeck: ((deck: unknown) => void)[] = [];
    let link: GameLink | null = null;
    const timer = window.setTimeout(() => resolve(null), waitMs);
    addEventListener('message', (e) => {
      if (e.source !== window.parent || e.origin !== location.origin) return;
      const m = e.data as { opi?: string; [k: string]: unknown };
      if (m?.opi === 'game-ready' && !link) {
        window.clearTimeout(timer);
        if (!isMate(m.self)) return resolve(null);
        const mates = Array.isArray(m.mates) ? m.mates.filter(isMate) : [];
        const inv = m.invite as Invite | null;
        link = {
          self: m.self,
          mates,
          invite: inv && typeof inv.from === 'string' ? inv : null,
          deck: m.deck ?? null,
          onDeck: (fn) => void onDeck.push(fn),
          send: (d, to) => window.parent.postMessage({ opi: 'game-send', d, to }, location.origin),
          onMessage: (fn) => void onMsg.push(fn),
          onMates: (fn) => void onMates.push(fn),
          nameOf: (id) => (id === link!.self.id ? link!.self.name : link!.mates.find((x) => x.id === id)?.name ?? 'Someone'),
        };
        resolve(link);
      } else if (m?.opi === 'game-msg' && link && typeof m.from === 'string') {
        for (const fn of onMsg) fn(m.d, m.from);
      } else if (m?.opi === 'game-deck' && link) {
        link.deck = m.deck ?? null;
        for (const fn of onDeck) fn(link.deck);
      } else if (m?.opi === 'game-mates' && link && Array.isArray(m.mates)) {
        link.mates = m.mates.filter(isMate);
        for (const fn of onMates) fn(link.mates);
      }
    });
    // Escape inside the game closes the games panel, as it would anywhere else on the site.
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape') window.parent.postMessage({ opi: 'game-esc' }, location.origin);
    });
    window.parent.postMessage({ opi: 'game-hello', game }, location.origin);
  });
}
