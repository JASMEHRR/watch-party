// The TV home on the big screen is the real Glass Home (public/glass, brought in by tools/originals/bring-in.mjs), running
// in a frame. Whoever opened it (or the captain) holds the remote; everyone else sees the same screens and the same
// highlight. This file is the room's side of it; public/glass/room.js and room-ui.js are the other side.

export interface TvApp {
  /** Glass Home's own app ids where it has a line icon for them, so its icons are used. */
  id: string;
  name: string;
  run(): void;
}
export interface GlassApp {
  id: string;
  label: string;
}
/** What can be asked of the room from inside Glass Home, besides opening an app. */
export type GlassAsk =
  | { do: 'stremio'; type: string; id: string }
  | { do: 'search'; where: 'stremio' | 'youtube' | 'spotify'; text: string }
  | { do: 'media'; action: string }
  | { do: 'sleep'; minutes: number }
  | { do: 'invite' | 'music' | 'share' | 'games' | 'send' | 'settings' | 'close' };

export interface TvHomeHooks {
  apps(): TvApp[];
  mayDrive(): boolean;
  driver(): string;
  calm(): boolean;
  /** How many people are in the room. */
  crew(): number;
  /** When the sleep timer ends, or 0. */
  sleepAt(): number;
  nowPlaying(): { title: string; artist: string; app: string; duration: number; position: number; playing: boolean } | null;
  ask(what: GlassAsk): void;
  /** The remote moved: tell the room. */
  send(d: unknown): void;
  say(text: string): void;
}

/** What the frame reads as parent.opiGlass. */
export interface GlassHost extends Omit<TvHomeHooks, 'apps'> {
  apps(): GlassApp[];
  launch(id: string): boolean;
  /** The last thing the person with the remote did, for a viewer's copy. */
  last(): unknown;
}

const MAX_APPS = 24;

export class TvHome {
  private up = false;
  private lastSeen: unknown = null;
  readonly host: GlassHost;

  constructor(private readonly frame: HTMLIFrameElement, private readonly hooks: TvHomeHooks) {
    this.host = {
      ...hooks,
      apps: () => hooks.apps().slice(0, MAX_APPS).map((a) => ({ id: a.id, label: a.name.slice(0, 30) })),
      launch: (id) => {
        if (!hooks.mayDrive()) return true;
        const app = hooks.apps().find((a) => a.id === id);
        app?.run();
        return !!app;
      },
      last: () => this.lastSeen,
    };
  }

  get shown(): boolean {
    return this.up;
  }

  show(on: boolean): void {
    if (on === this.up) return;
    this.up = on;
    this.frame.hidden = !on;
    this.lastSeen = null;
    // Unloaded while it is away, so it draws nothing behind a film
    if (!on) this.frame.removeAttribute('src');
    else {
      this.frame.src = 'glass/index.html';
      if (this.hooks.mayDrive()) this.frame.addEventListener('load', () => this.focus(), { once: true });
    }
  }

  focus(): void {
    if (this.up) this.frame.contentWindow?.focus();
  }

  /** What the person with the remote is doing, as it comes from another browser. The frame checks every value. */
  mirror(d: unknown): void {
    if (this.up && d && typeof d === 'object') this.lastSeen = d;
  }

  /** A remote key pressed while the room, not the frame, had the keyboard. True when it was used. */
  key(k: string): boolean {
    const ui = (this.frame.contentWindow as unknown as { UI?: { key(k: string): void } } | null)?.UI;
    if (!this.up || !ui || !this.hooks.mayDrive()) return false;
    ui.key(k);
    return true;
  }
}
