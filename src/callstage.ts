// Camera on camera: while nothing plays, the main screen is the call. The other person fills it and you sit small on
// top, like a video call. Tap the small picture to swap, drag it to any corner. The sound comes from the camera tiles,
// so every picture here is silent.

export interface Face {
  id: string;
  name: string;
  self: boolean;
  stream: MediaStream | null;
  /** The camera is on and there is a picture to show. */
  cam: boolean;
  micOff: boolean;
}

interface Tile {
  el: HTMLElement;
  video: HTMLVideoElement;
  initial: HTMLElement;
  name: HTMLElement;
  word: HTMLElement;
  stream: MediaStream | null;
}

const CORNERS = ['tl', 'tr', 'bl', 'br'] as const;
type Corner = (typeof CORNERS)[number];
const CORNER_KEY = 'opi-call-corner';
const readCorner = (): Corner | null => {
  const v = localStorage.getItem(CORNER_KEY) as Corner | null;
  return v && CORNERS.includes(v) ? v : null;
};

export class CallStage {
  private readonly tiles = new Map<string, Tile>();
  private corner = readCorner();
  private readonly bigEl: HTMLElement;
  private readonly smallEl: HTMLElement;
  private readonly watch: ResizeObserver;

  constructor(
    private readonly root: HTMLElement,
    private readonly onSwap: (id: string) => void,
  ) {
    this.bigEl = root.querySelector('.call-big')!;
    this.smallEl = root.querySelector('.call-small')!;
    this.watch = new ResizeObserver(() => this.fitAll());
    this.watch.observe(root);
    this.dragging();
  }

  /** Who is big (one, or a grid of several) and who sits small on top. `busyCorner`: something else is in the top right. */
  render(big: Face[], small: Face[], busyCorner = false): void {
    const all = new Set([...big, ...small].map((f) => f.id));
    for (const [id, t] of this.tiles) {
      if (all.has(id)) continue;
      t.video.srcObject = null;
      t.el.remove();
      this.tiles.delete(id);
    }
    this.root.dataset.count = String(big.length);
    const upright = this.root.clientHeight > this.root.clientWidth;
    const cols = big.length === 1 ? 1 : big.length === 2 ? (upright ? 1 : 2) : upright && big.length < 7 ? 2 : Math.ceil(Math.sqrt(big.length));
    this.bigEl.style.setProperty('--cols', String(cols));
    this.smallEl.dataset.corner = this.corner ?? (busyCorner ? 'br' : 'tr');
    big.forEach((f, i) => this.put(f, this.bigEl, i, false));
    small.forEach((f, i) => this.put(f, this.smallEl, i, true));
    this.fitAll();
  }

  /** Nothing to show: let go of the cameras, so nothing is drawn behind a film. */
  clear(): void {
    for (const t of this.tiles.values()) {
      t.video.srcObject = null;
      t.el.remove();
    }
    this.tiles.clear();
  }

  speaking(id: string, on: boolean): void {
    this.tiles.get(id)?.el.classList.toggle('speaking', on);
  }

  private put(f: Face, home: HTMLElement, i: number, small: boolean): void {
    let t = this.tiles.get(f.id);
    if (!t) {
      t = this.make(f.id);
      this.tiles.set(f.id, t);
    }
    if (home.children[i] !== t.el) {
      home.insertBefore(t.el, home.children[i] ?? null);
      if (t.stream) t.video.play().catch(() => undefined); // moving a video in the page pauses it
    }
    t.el.classList.toggle('self', f.self);
    if (t.stream !== f.stream) {
      t.stream = f.stream;
      t.video.srcObject = f.stream;
      if (f.stream) t.video.play().catch(() => undefined);
    }
    t.video.hidden = !f.cam;
    t.initial.hidden = f.cam;
    t.initial.textContent = f.name.slice(0, 1).toUpperCase();
    t.word.textContent = f.self ? 'You' : f.name;
    t.name.classList.toggle('mic-off', f.micOff);
    t.name.title = f.micOff ? `${f.self ? 'Your' : `${f.name}'s`} mic is off` : '';
    if (small) {
      const says = `${f.self ? 'You' : f.name}: tap to make this the big picture, drag to move it`;
      t.el.setAttribute('role', 'button');
      t.el.tabIndex = 0;
      t.el.title = says;
      t.el.setAttribute('aria-label', says);
    } else {
      for (const a of ['role', 'tabindex', 'title', 'aria-label']) t.el.removeAttribute(a);
    }
  }

  private make(id: string): Tile {
    const el = document.createElement('div');
    el.className = 'call-face';
    el.dataset.id = id;
    const video = document.createElement('video');
    video.autoplay = true;
    video.playsInline = true;
    video.muted = true;
    const initial = document.createElement('span');
    initial.className = 'call-initial';
    const name = document.createElement('span');
    name.className = 'call-name';
    const word = document.createElement('span');
    name.append(word);
    el.append(video, initial, name);
    video.addEventListener('resize', () => this.fitAll());
    video.addEventListener('loadedmetadata', () => this.fitAll());
    return { el, video, initial, name, word, stream: null };
  }

  /** Fill the space when the camera's shape is close to it; show the whole picture when filling would cut off faces. */
  private fitAll(): void {
    for (const t of this.tiles.values()) {
      const { videoWidth: w, videoHeight: h } = t.video;
      if (!w || !h) continue;
      if (t.el.parentElement === this.smallEl) {
        t.el.style.aspectRatio = `${w} / ${h}`;
        t.el.classList.toggle('upright', h > w);
        t.el.classList.remove('whole');
        continue;
      }
      t.el.style.aspectRatio = '';
      t.el.classList.remove('upright');
      const box = t.el.clientWidth / Math.max(1, t.el.clientHeight);
      const off = box / (w / h);
      t.el.classList.toggle('whole', Math.max(off, 1 / off) > 1.75);
    }
  }

  private dragging(): void {
    const s = this.smallEl;
    let drag: { id: number; x: number; y: number; moved: boolean; face: string } | null = null;
    const faceAt = (e: Event) => (e.target as Element).closest<HTMLElement>('.call-face')?.dataset.id ?? '';
    s.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, face: faceAt(e) };
      s.setPointerCapture(e.pointerId);
    });
    s.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 7) return;
      drag.moved = true;
      s.classList.add('dragging');
      s.style.translate = `${dx}px ${dy}px`;
    });
    const end = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { moved, face } = drag;
      drag = null;
      if (!moved) {
        if (e.type === 'pointerup' && face) this.onSwap(face);
        return;
      }
      const r = s.getBoundingClientRect();
      const home = this.root.getBoundingClientRect();
      const right = r.left + r.width / 2 > home.left + home.width / 2;
      const low = r.top + r.height / 2 > home.top + home.height / 2;
      this.corner = `${low ? 'b' : 't'}${right ? 'r' : 'l'}` as Corner;
      localStorage.setItem(CORNER_KEY, this.corner);
      // Slide from where it was let go into the corner
      s.dataset.corner = this.corner;
      s.style.translate = 'none';
      const to = s.getBoundingClientRect();
      s.style.translate = `${r.left - to.left}px ${r.top - to.top}px`;
      s.getBoundingClientRect();
      s.classList.remove('dragging');
      s.style.translate = '';
    };
    s.addEventListener('pointerup', end);
    s.addEventListener('pointercancel', end);
    s.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      e.stopPropagation();
      const face = faceAt(e);
      if (face) this.onSwap(face);
    });
  }
}
