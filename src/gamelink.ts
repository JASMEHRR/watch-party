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
  /** Sends to one person, or to everyone when to is left out. */
  send(d: unknown, to?: string): void;
  onMessage(fn: (d: unknown, from: string) => void): void;
  onMates(fn: (mates: Mate[]) => void): void;
  nameOf(id: string): string;
}

const isMate = (m: unknown): m is Mate =>
  !!m && typeof (m as Mate).id === 'string' && typeof (m as Mate).name === 'string';

export function connect(game: string, waitMs = 1500): Promise<GameLink | null> {
  if (window.parent === window) return Promise.resolve(null);
  return new Promise((resolve) => {
    const onMsg: ((d: unknown, from: string) => void)[] = [];
    const onMates: ((m: Mate[]) => void)[] = [];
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
          send: (d, to) => window.parent.postMessage({ opi: 'game-send', d, to }, location.origin),
          onMessage: (fn) => void onMsg.push(fn),
          onMates: (fn) => void onMates.push(fn),
          nameOf: (id) => (id === link!.self.id ? link!.self.name : link!.mates.find((x) => x.id === id)?.name ?? 'Someone'),
        };
        resolve(link);
      } else if (m?.opi === 'game-msg' && link && typeof m.from === 'string') {
        for (const fn of onMsg) fn(m.d, m.from);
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
