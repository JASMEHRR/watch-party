// The TV home: a big screen of apps for the whole room, in the style of JasMehr's Glass Home for the Fire TV. Whoever
// opened it (or the captain) holds the remote; everyone else sees the same screen and the same highlight.
import { isScene, SCENES, Scenery, type SceneId } from './scenery';

export interface TvApp {
  name: string;
  /** An icon name from icons.ts, or the first letter of the name when there is none. */
  icon?: string;
  run(): void;
}
export interface TvHomeHooks {
  /** The apps everyone has, then this person's own saved sites. */
  apps(): TvApp[];
  sites(): TvApp[];
  mayDrive(): boolean;
  driver(): string;
  calm(): boolean;
  /** The remote moved: tell the room. */
  send(d: { i: number; s: string; x: string[] }): void;
  say(text: string): void;
}

const MAX_SITES = 6;

export class TvHome {
  private readonly dock: HTMLElement;
  private readonly drop: HTMLElement;
  private readonly label: HTMLElement;
  private readonly hello: HTMLElement;
  private readonly date: HTMLElement;
  private readonly remote: HTMLElement;
  private readonly view: Scenery;
  private tiles: HTMLButtonElement[] = [];
  private apps: TvApp[] = [];
  private at = 0;
  private scene: SceneId = 'voyage';
  private names: string[] = [];
  private up = false;
  private timer = 0;

  constructor(private readonly el: HTMLElement, private readonly hooks: TvHomeHooks) {
    const find = (s: string) => el.querySelector<HTMLElement>(s)!;
    this.dock = find('.tvh-dock');
    this.drop = find('.tvh-drop');
    this.label = find('.tvh-label');
    this.hello = find('.tvh-hello');
    this.date = find('.tvh-date');
    this.remote = find('.tvh-remote');
    this.view = new Scenery(find('canvas') as HTMLCanvasElement, { busy: () => !this.up, calm: hooks.calm, inRoom: () => true }, el, (c, w, h, base) => this.clock(c, w, h, base));
    el.addEventListener('keydown', (e) => this.key(e));
    new ResizeObserver(() => this.up && this.point()).observe(el);
  }

  get shown(): boolean {
    return this.up;
  }

  show(on: boolean): void {
    if (on === this.up) {
      if (on) this.whose();
      return;
    }
    this.up = on;
    this.el.hidden = !on;
    clearInterval(this.timer);
    if (!on) return;
    const mine = document.body.dataset.theme ?? '';
    if (this.hooks.mayDrive() && isScene(mine)) this.scene = mine;
    this.at = 0;
    this.names = [];
    this.view.set(this.scene);
    this.build();
    this.tick();
    this.timer = window.setInterval(() => this.tick(), 4000);
    if (this.hooks.mayDrive()) this.tiles[0]?.focus({ preventScroll: true });
  }

  /** What the person with the remote is doing, as it comes from another browser. */
  mirror(d: unknown): void {
    if (!this.up || !d || typeof d !== 'object') return;
    const m = d as { i?: unknown; s?: unknown; x?: unknown };
    if (typeof m.s === 'string' && isScene(m.s) && m.s !== this.scene) {
      this.scene = m.s;
      this.view.set(m.s);
    }
    const names = Array.isArray(m.x) ? m.x.filter((n): n is string => typeof n === 'string').slice(0, MAX_SITES).map((n) => n.slice(0, 30)) : [];
    if (names.join('\n') !== this.names.join('\n')) {
      this.names = names;
      this.build();
    }
    if (typeof m.i === 'number' && Number.isInteger(m.i) && m.i >= 0 && m.i < this.tiles.length) {
      this.at = m.i;
      this.point();
    }
  }

  nextScene(): void {
    const all = Object.keys(SCENES) as SceneId[];
    this.scene = all[(all.indexOf(this.scene) + 1) % all.length];
    this.view.set(this.scene);
    this.tell();
  }

  private build(): void {
    const own = this.hooks.mayDrive();
    const sites = own ? this.hooks.sites().slice(0, MAX_SITES) : this.names.map((name) => ({ name, run: () => undefined }));
    this.apps = [...this.hooks.apps(), ...sites];
    this.tiles.forEach((t) => t.remove());
    this.tiles = this.apps.map((a, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tvh-tile';
      b.setAttribute('aria-label', a.name);
      if (a.icon) b.dataset.icon = a.icon;
      else b.textContent = a.name.slice(0, 1).toUpperCase();
      b.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && this.move(i));
      b.addEventListener('focus', () => this.move(i));
      b.addEventListener('click', () => this.open(i));
      this.dock.append(b);
      return b;
    });
    this.at = Math.min(this.at, this.tiles.length - 1);
    this.whose();
    this.point();
  }
  private whose(): void {
    const own = this.hooks.mayDrive();
    this.el.classList.toggle('watching', !own);
    this.remote.textContent = own ? 'Arrow keys to move, Enter to open' : `${this.hooks.driver()} has the remote`;
    this.tiles.forEach((t) => (t.tabIndex = own ? 0 : -1));
  }
  private move(i: number): void {
    if (i === this.at || !this.hooks.mayDrive()) return;
    this.at = i;
    this.point();
    this.tell();
  }
  private open(i: number): void {
    if (!this.hooks.mayDrive()) return this.hooks.say(`${this.hooks.driver()} has the remote for this screen.`);
    this.move(i);
    this.apps[i]?.run();
  }
  private tell(): void {
    this.hooks.send({ i: this.at, s: this.scene, x: this.apps.slice(this.hooks.apps().length).map((a) => a.name.slice(0, 30)) });
  }
  /** Slides the glass drop under the chosen app and names it. */
  private point(): void {
    const t = this.tiles[this.at];
    if (!t) return;
    this.tiles.forEach((b) => b.classList.toggle('on', b === t));
    this.drop.style.transform = `translateX(${t.offsetLeft}px)`;
    this.drop.style.width = `${t.offsetWidth}px`;
    this.label.textContent = this.apps[this.at].name;
    const rail = this.dock.parentElement!;
    const mid = t.offsetLeft + t.offsetWidth / 2;
    rail.scrollTo({ left: mid - rail.clientWidth / 2, behavior: this.hooks.calm() ? 'auto' : 'smooth' });
    const over = Math.max(0, Math.min(mid - rail.clientWidth / 2, rail.scrollWidth - rail.clientWidth));
    const left = rail.getBoundingClientRect().left - this.el.getBoundingClientRect().left;
    const half = this.label.offsetWidth / 2 + 8;
    this.label.style.left = `${Math.max(half, Math.min(left + mid - over, this.el.clientWidth - half))}px`;
  }
  private key(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey || !this.hooks.mayDrive()) return;
    const n = this.tiles.length;
    const to = { ArrowRight: (this.at + 1) % n, ArrowLeft: (this.at + n - 1) % n, Home: 0, End: n - 1 }[e.key];
    if (to !== undefined) this.tiles[to].focus({ preventScroll: true });
    else if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown' && e.key !== 'Enter' && e.key !== ' ') return;
    // These keys are the remote here, not the film's
    e.stopPropagation();
    if (e.key !== 'Enter' && e.key !== ' ') e.preventDefault();
  }
  private tick(): void {
    const now = new Date();
    const hour = now.getHours();
    this.hello.textContent = `Good ${hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 21 ? 'evening' : 'night'}, crew`;
    this.date.textContent = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    this.whose();
    // Someone who just joined has not heard where the highlight is
    if (this.hooks.mayDrive()) this.tell();
  }
  /** The time hangs in the scene itself, so ships sail in front of it. */
  private clock(c: CanvasRenderingContext2D, w: number, h: number, base: number): void {
    const now = new Date();
    const text = `${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, '0')}`;
    const size = Math.min(w * 0.3, h * 0.47);
    c.save();
    c.font = `700 ${size}px "Plus Jakarta Sans Variable", sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    const y = h * base + size * 0.04;
    const g = c.createLinearGradient(0, y - size * 0.75, 0, y);
    const map = this.scene === 'map';
    g.addColorStop(0, map ? 'rgba(82,49,20,.82)' : 'rgba(255,255,255,.96)');
    g.addColorStop(1, map ? 'rgba(82,49,20,.5)' : 'rgba(255,255,255,.62)');
    c.fillStyle = g;
    c.fillText(text, w / 2, y);
    c.restore();
  }
}
