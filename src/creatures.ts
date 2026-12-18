// ASCII creatures on the site. As a screensaver: when nobody has touched the page for a few minutes they run
// across it, see-through, and any move, tap or key sends them away. To play with: full screen, with a bar to pick
// the creature, how they move (across, around, or a school of koi crossing on a diagonal), how many, their colour
// and the backdrop. The pointer is food they swim after, and the page under them keeps working. They are drawn in
// fine characters, about ten times as many as the desktop pond uses. The drawing code (public/creatures/pond.js)
// loads only the first time they appear.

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
  opts: { transparent: boolean; mono?: string | null; tints?: boolean; cell?: number };
  w: number;
  h: number;
  box: { x0: number; y0: number; x1: number; y1: number };
  spawn(kind: string, n: number, from?: 'edge'): void;
  start(): void;
  stop(): void;
  render(): void;
  lure(x: number, y: number): void;
  school(n: number, fromRight: boolean): void;
}
interface PondLib {
  World: new (
    canvas: HTMLCanvasElement,
    opts: { transparent: boolean; theme: string; zoom: number; region: null; cell: number; mono: string | null; tints: boolean },
  ) => PondWorld;
  ORDER: string[];
  CREATURES: Record<string, { label: string }>;
}

/** What the play bar is set to; kept on this device. */
interface PlayChoice {
  kind: string; // a creature, or 'mixed' for all seven
  move: 'run' | 'swim' | 'school';
  count: number;
  clear: boolean; // see-through over the site, or dark water
  color: string; // a key of COLOURS
  follow: boolean; // they swim after the pointer
  v?: number; // 2 once the colour default became 'each'
}
const PLAY_KEY = 'opi-creatures';
const MOVES: Record<PlayChoice['move'], string> = { run: 'Run across', swim: 'Swim around', school: 'Koi school' };
/** Each creature in one colour of its own ('each'), all in one colour, or their natural patterns. */
const COLOURS: Record<string, { label: string; hex: string | null }> = {
  each: { label: 'Each its own', hex: null },
  white: { label: 'White', hex: '#e8eef7' },
  gold: { label: 'Gold', hex: '#f5c451' },
  sea: { label: 'Sea blue', hex: '#7fd6ea' },
  coral: { label: 'Coral', hex: '#ff8f6b' },
  natural: { label: 'Natural', hex: null },
};
const DEFAULT_CHOICE: PlayChoice = { kind: 'mixed', move: 'run', count: 16, clear: true, color: 'each', follow: true, v: 2 };
/** Character size: a third of the desktop pond's each way, so about ten times as many characters. */
const FINE = 0.33;
/** In a school, how far apart new schools set off (as a share of one crossing). */
const SCHOOL_GAP = 0.5;

function savedChoice(): PlayChoice {
  try {
    const saved = JSON.parse(localStorage.getItem(PLAY_KEY) || '{}') as Partial<PlayChoice>;
    const c = { ...DEFAULT_CHOICE, ...saved };
    if (saved.v !== 2) c.color = 'each'; // saved before each creature had its own colour
    c.v = 2;
    if (!(c.move in MOVES)) c.move = DEFAULT_CHOICE.move;
    if (!(c.color in COLOURS)) c.color = DEFAULT_CHOICE.color;
    c.count = Math.max(4, Math.min(60, Number(c.count) || DEFAULT_CHOICE.count));
    return c;
  } catch {
    return { ...DEFAULT_CHOICE }; // a bad saved value: the defaults stand
  }
}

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
  private choice: PlayChoice = { ...DEFAULT_CHOICE };
  private lureAt: [number, number] | null = null;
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
    this.paint(world, savedChoice().color);
    this.parade(pond, world, 'mixed', Math.round(Math.max(0.5, Math.min(1.5, (innerWidth * innerHeight) / (1920 * 1080))) * 16));
  }

  private setUp(pond: PondLib): PondWorld {
    this.pond = pond;
    if (!this.canvas) {
      const c = document.createElement('canvas');
      c.className = 'creatures';
      c.setAttribute('aria-hidden', 'true');
      document.body.append(c);
      this.canvas = c;
      this.world = new pond.World(c, { transparent: true, theme: 'dark', zoom: 1.6, region: null, cell: FINE, mono: null, tints: true });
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
    let sends = 0;
    const send = (): void => {
      if (world.list.length >= most) return;
      // Now and then a school of koi crosses on a diagonal among them.
      if (only === 'mixed' && ++sends % 5 === 0) {
        world.school(14, this.side > 0);
        this.side = -this.side;
        return;
      }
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

  /** Schools of small koi cross on a diagonal, bottom corner to the opposite top corner, one corner then the other. */
  private schools(world: PondWorld, size: number): void {
    const send = (): void => {
      world.school(size, this.side > 0);
      this.side = -this.side;
    };
    send();
    // One crossing takes the diagonal (plus the way in and out) at about 77 a second.
    const crossMs = ((Math.hypot(world.w, world.h) + 220) / 77) * 1000;
    this.sendTimer = window.setInterval(send, Math.max(4000, crossMs * SCHOOL_GAP));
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
    this.choice = savedChoice();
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
    addEventListener('pointermove', this.onPointer, { passive: true });
    document.addEventListener('fullscreenchange', this.onFull);
  }

  private paint(world: PondWorld, colour: string): void {
    world.opts.mono = COLOURS[colour]?.hex ?? null;
    world.opts.tints = colour === 'each';
  }

  /** The pointer is food: they swim after it (once a frame at most). Clicks still reach the page. */
  private readonly onPointer = (e: PointerEvent): void => {
    if (!this.choice.follow) return;
    if (!this.lureAt) {
      requestAnimationFrame(() => {
        if (this.lureAt) this.world?.lure(this.lureAt[0], this.lureAt[1]);
        this.lureAt = null;
      });
    }
    this.lureAt = [e.clientX, e.clientY];
  };

  /** Closes play mode and leaves full screen. */
  stopPlay(): void {
    if (!this.playing) return;
    this.playing = false;
    document.body.classList.remove('creatures-play');
    removeEventListener('keydown', this.onKey, true);
    removeEventListener('pointermove', this.onPointer);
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
    this.paint(world, this.choice.color);
    if (this.choice.move === 'run') this.parade(pond, world, this.choice.kind, this.choice.count);
    else if (this.choice.move === 'school') this.schools(world, this.choice.count);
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
      for (const [k, label] of Object.entries(MOVES)) move.add(new Option(label, k));
      const colour = document.createElement('select');
      colour.className = 'btn select';
      colour.setAttribute('aria-label', 'Colour');
      for (const [k, c] of Object.entries(COLOURS)) colour.add(new Option(c.label, k));
      const countWrap = document.createElement('label');
      countWrap.className = 'creatures-count';
      countWrap.textContent = 'How many';
      const count = document.createElement('input');
      count.type = 'range';
      count.min = '4';
      count.max = '60';
      countWrap.append(count);
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'btn';
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'btn';
      close.textContent = 'Close';
      close.title = 'Esc';
      const follow = document.createElement('button');
      follow.type = 'button';
      follow.className = 'btn creatures-follow';
      follow.textContent = 'Follow cursor';
      follow.title = 'They swim after your pointer';
      bar.append(kind, move, colour, countWrap, follow, back, close);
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
        this.choice.move = move.value in MOVES ? (move.value as PlayChoice['move']) : 'run';
        kind.disabled = this.choice.move === 'school'; // a school is always koi
        this.apply();
      });
      colour.addEventListener('change', () => {
        this.choice.color = colour.value in COLOURS ? colour.value : 'each';
        if (this.world) this.paint(this.world, this.choice.color);
        localStorage.setItem(PLAY_KEY, JSON.stringify(this.choice));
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
      follow.addEventListener('click', () => {
        this.choice.follow = !this.choice.follow;
        follow.setAttribute('aria-pressed', String(this.choice.follow));
        if (!this.choice.follow) this.world?.lure(-1e5, -1e5); // the food goes away: they roam again
        localStorage.setItem(PLAY_KEY, JSON.stringify(this.choice));
      });
      close.addEventListener('click', () => this.stopPlay());
      this.syncBar = () => {
        kind.value = this.choice.kind;
        kind.disabled = this.choice.move === 'school';
        move.value = this.choice.move;
        colour.value = this.choice.color;
        follow.setAttribute('aria-pressed', String(this.choice.follow));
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
