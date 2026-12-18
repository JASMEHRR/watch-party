// ASCII creatures on the site. As a screensaver: when nobody has touched the page for a few minutes they run
// across it, see-through, and any move, tap or key sends them away. To play with: full screen, with a bar to pick
// the creature, how they move, how many and the backdrop; a click scatters them and feeds the koi. The drawing code
// (public/creatures/pond.js) loads only the first time they appear.

interface PondCreature {
  kind: string;
  x: number;
  heading: number;
  leaving: boolean;
  dir?: number;
  run?: number;
}
interface PondWorld {
  list: PondCreature[];
  opts: { transparent: boolean };
  box: { x0: number; y0: number; x1: number; y1: number };
  spawn(kind: string, n: number, from?: 'edge'): void;
  start(): void;
  stop(): void;
  render(): void;
  poke(x: number, y: number): void;
}
interface PondLib {
  World: new (canvas: HTMLCanvasElement, opts: { transparent: boolean; theme: string; zoom: number; region: null }) => PondWorld;
  ORDER: string[];
  CREATURES: Record<string, { label: string }>;
}

/** What the play bar is set to; kept on this device. */
interface PlayChoice {
  kind: string; // a creature, or 'mixed' for all seven
  move: 'run' | 'swim';
  count: number;
  clear: boolean; // see-through over the site, or dark water
}
const PLAY_KEY = 'opi-creatures';

/** How long the page must sit untouched before they come. */
const IDLE_MS = 3 * 60_000;
/** While a movie plays or someone else is in the call, look again this much later. */
const RETRY_MS = 30_000;
/** A new group sets off this often, until the screen holds enough. */
const SEND_EVERY_MS = 2600;
const GROUP: Record<string, number> = { koi: 3, butterfly: 4, jellyfish: 2, dragonfly: 2, frog: 2, crane: 1, crab: 3 };
const INPUTS = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

let lib: Promise<PondLib> | null = null;
function loadPond(): Promise<PondLib> {
  lib ??= new Promise<PondLib>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'creatures/pond.js';
    s.onload = () => {
      const pond = (window as unknown as { AsciiPond?: PondLib }).AsciiPond;
      if (pond) resolve(pond);
      else reject(new Error('the creatures did not load'));
    };
    s.onerror = () => reject(new Error('the creatures did not load'));
    document.head.append(s);
  }).catch((err: unknown) => {
    lib = null; // try again next time
    throw err;
  });
  return lib;
}

export class Screensaver {
  private on = false;
  private idleTimer = 0;
  private sendTimer = 0;
  private hideTimer = 0;
  private canvas: HTMLCanvasElement | null = null;
  private world: PondWorld | null = null;
  private side = Math.random() < 0.5 ? 1 : -1;
  private shownAt = 0;
  private pond: PondLib | null = null;
  private bar: HTMLElement | null = null;
  private choice: PlayChoice = { kind: 'mixed', move: 'run', count: 16, clear: true };
  private wentFull = false;
  showing = false;
  /** In play mode (opened with the Creatures button) rather than as a screensaver. */
  playing = false;

  /** busy: true while they should stay away (a movie playing, other people in the call, a dialog open). */
  constructor(
    private readonly busy: () => boolean,
    private readonly idleMs = IDLE_MS,
  ) {
    for (const t of INPUTS) addEventListener(t, this.touched, { passive: true, capture: true });
    document.addEventListener('visibilitychange', this.touched);
  }

  set enabled(on: boolean) {
    this.on = on;
    if (!on) this.hide();
    this.restart();
  }

  /** How many creatures are on screen (for tests). */
  get count(): number {
    return this.showing && this.world ? this.world.list.length : 0;
  }

  private readonly touched = (): void => {
    if (this.playing) return;
    // The first moment after they appear is ignored, so the same move that woke the page does not end them.
    if (this.showing && performance.now() - this.shownAt > 600) this.hide();
    this.restart();
  };

  private restart(): void {
    clearTimeout(this.idleTimer);
    if (this.on && document.visibilityState === 'visible') this.idleTimer = window.setTimeout(this.wake, this.idleMs);
  }

  private readonly wake = (): void => {
    if (!this.on || this.showing || this.playing) return;
    if (this.busy()) {
      this.idleTimer = window.setTimeout(this.wake, RETRY_MS);
      return;
    }
    void this.show();
  };

  /** Brings them out now. */
  async show(): Promise<void> {
    if (this.showing) return;
    this.showing = true;
    this.shownAt = performance.now();
    clearTimeout(this.hideTimer);
    let pond: PondLib;
    try {
      pond = await loadPond();
    } catch {
      this.showing = false;
      return;
    }
    if (!this.showing) return; // touched while it loaded
    const world = this.setUp(pond);
    world.opts.transparent = true;
    this.parade(pond, world, 'mixed', Math.round(Math.max(0.5, Math.min(1.5, (innerWidth * innerHeight) / (1920 * 1080))) * 16));
  }

  private setUp(pond: PondLib): PondWorld {
    this.pond = pond;
    if (!this.canvas) {
      const c = document.createElement('canvas');
      c.className = 'creatures';
      c.setAttribute('aria-hidden', 'true');
      c.addEventListener('pointerdown', (e) => this.playing && this.world?.poke(e.clientX, e.clientY));
      document.body.append(c);
      this.canvas = c;
      this.world = new pond.World(c, { transparent: true, theme: 'dark', zoom: 1.6, region: null });
    }
    const world = this.world!;
    clearTimeout(this.hideTimer);
    clearInterval(this.sendTimer);
    world.list = [];
    this.canvas.hidden = false;
    requestAnimationFrame(() => this.canvas?.classList.add('on'));
    return world;
  }

  /** Small groups set off from alternate edges and cross to the other side, up to `most` at once. */
  private parade(pond: PondLib, world: PondWorld, only: string, most: number): void {
    const send = (): void => {
      if (world.list.length >= most) return;
      const kind = only !== 'mixed' ? only : pond.ORDER[Math.floor(Math.random() * pond.ORDER.length)];
      const before = world.list.length;
      world.spawn(kind, GROUP[kind] ?? 2, 'edge'); // in at the right-hand edge, heading left
      const b = world.box;
      for (const c of world.list.slice(before)) {
        c.leaving = true; // they keep going and are gone once off the far side
        if (this.side > 0) {
          // Mirrored, to come in at the left instead, heading right.
          c.x = b.x0 - (c.x - b.x1);
          c.heading = Math.PI - c.heading;
          if (kind === 'crab') c.dir = 1;
        }
        if (kind === 'crab') c.run = 30;
      }
      this.side = -this.side;
    };
    send();
    window.setTimeout(send, 900);
    this.sendTimer = window.setInterval(send, only === 'mixed' ? SEND_EVERY_MS : SEND_EVERY_MS / 2);
    world.start();
  }

  /** They swim, flutter and hop around the whole screen and stay. */
  private swim(pond: PondLib, world: PondWorld, only: string, count: number): void {
    for (let i = 0; i < count; i++) world.spawn(only === 'mixed' ? pond.ORDER[i % pond.ORDER.length] : only, 1);
    world.start();
  }

  // ---------- Play mode ----------
  /** Opens the creatures full screen to play with. Call from a click (full screen needs one). */
  async play(): Promise<void> {
    if (this.playing) return;
    this.hide();
    let pond: PondLib;
    try {
      pond = await loadPond();
    } catch {
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem(PLAY_KEY) || '{}') as Partial<PlayChoice>;
      this.choice = { ...this.choice, ...saved };
    } catch {
      /* a bad saved value: the defaults stand */
    }
    this.pond = pond;
    this.playing = true;
    this.showing = true;
    document.body.classList.add('creatures-play');
    this.wentFull = false;
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      try {
        await document.documentElement.requestFullscreen();
        this.wentFull = true;
      } catch {
        /* no full screen here (an embedded page, some phones): play in the window */
      }
    }
    this.buildBar(pond);
    this.apply();
    addEventListener('keydown', this.onKey, true);
    document.addEventListener('fullscreenchange', this.onFull);
  }

  /** Closes play mode and leaves full screen. */
  stopPlay(): void {
    if (!this.playing) return;
    this.playing = false;
    document.body.classList.remove('creatures-play');
    removeEventListener('keydown', this.onKey, true);
    document.removeEventListener('fullscreenchange', this.onFull);
    if (this.bar) this.bar.hidden = true;
    if (this.wentFull && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    this.wentFull = false;
    this.showing = true; // so hide() runs
    this.hide();
    this.restart();
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.stopPlay();
    }
  };

  private readonly onFull = (): void => {
    // Leaving full screen (Esc, F11) ends play too.
    if (this.wentFull && !document.fullscreenElement) {
      this.wentFull = false;
      this.stopPlay();
    }
  };

  /** Puts the current choice on screen. */
  private apply(): void {
    const pond = this.pond;
    if (!pond || !this.playing) return;
    localStorage.setItem(PLAY_KEY, JSON.stringify(this.choice));
    const world = this.setUp(pond);
    world.opts.transparent = this.choice.clear;
    if (this.choice.move === 'run') this.parade(pond, world, this.choice.kind, this.choice.count);
    else this.swim(pond, world, this.choice.kind, this.choice.count);
  }

  private buildBar(pond: PondLib): void {
    if (!this.bar) {
      const bar = document.createElement('div');
      bar.className = 'creatures-bar';
      bar.setAttribute('role', 'toolbar');
      bar.setAttribute('aria-label', 'Creatures');
      const kind = document.createElement('select');
      kind.className = 'btn select';
      kind.setAttribute('aria-label', 'Creature');
      kind.add(new Option('All seven', 'mixed'));
      for (const k of pond.ORDER) kind.add(new Option(pond.CREATURES[k]?.label ?? k, k));
      const move = document.createElement('select');
      move.className = 'btn select';
      move.setAttribute('aria-label', 'How they move');
      move.add(new Option('Run across', 'run'));
      move.add(new Option('Swim around', 'swim'));
      const countWrap = document.createElement('label');
      countWrap.className = 'creatures-count';
      countWrap.textContent = 'How many';
      const count = document.createElement('input');
      count.type = 'range';
      count.min = '4';
      count.max = '40';
      countWrap.append(count);
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'btn';
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'btn';
      close.textContent = 'Close';
      close.title = 'Esc';
      bar.append(kind, move, countWrap, back, close);
      document.body.append(bar);
      this.bar = bar;
      const showBack = (): void => {
        back.textContent = this.choice.clear ? 'See-through' : 'Dark water';
        back.setAttribute('aria-pressed', String(!this.choice.clear));
      };
      kind.addEventListener('change', () => {
        this.choice.kind = kind.value;
        this.apply();
      });
      move.addEventListener('change', () => {
        this.choice.move = move.value === 'swim' ? 'swim' : 'run';
        this.apply();
      });
      count.addEventListener('change', () => {
        this.choice.count = Number(count.value);
        this.apply();
      });
      back.addEventListener('click', () => {
        this.choice.clear = !this.choice.clear;
        if (this.world) this.world.opts.transparent = this.choice.clear;
        showBack();
        localStorage.setItem(PLAY_KEY, JSON.stringify(this.choice));
      });
      close.addEventListener('click', () => this.stopPlay());
      this.syncBar = () => {
        kind.value = this.choice.kind;
        move.value = this.choice.move;
        count.value = String(this.choice.count);
        showBack();
      };
    }
    this.bar.hidden = false;
    this.syncBar();
  }

  private syncBar: () => void = () => undefined;

  /** Sends them away (a quick fade). */
  hide(): void {
    if (!this.showing) return;
    this.showing = false;
    clearInterval(this.sendTimer);
    const c = this.canvas;
    const world = this.world;
    if (!c || !world) return;
    c.classList.remove('on');
    this.hideTimer = window.setTimeout(() => {
      world.stop();
      world.list = [];
      world.render();
      c.hidden = true;
    }, 500);
  }
}
