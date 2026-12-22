// The Earthrise music visualizer on the room's big screen: the song's cover spins as a record with 120 sound bars
// around it, and synced lyrics come in word by word. Ported from the earthrise-visualizer project.
//
// Everything is drawn on each person's own device. The bars follow the sound this device is playing (the movie or
// song, a shared tab, the voices). When the music can't be read (Spotify and YouTube keep their sound to themselves)
// they follow a made-up beat instead.

export interface Song {
  id: string;
  title: string;
  artist: string;
  album?: string;
  /** https address of the cover, or empty. */
  cover: string;
  /** Milliseconds, 0 when unknown. */
  duration: number;
}

export interface VisualizerHooks {
  /** The room's audio engine, once someone has clicked. */
  audio(): AudioContext | null;
  /** Streams with music in them: the movie's own sound and shared tabs. */
  music(): MediaStream[];
  /** Streams with voices in them. */
  voices(): MediaStream[];
  song(): Song | null;
  /** Where the song is, in ms. */
  position(): number;
  playing(): boolean;
  calm(): boolean;
}

export interface LyricLine {
  t: number;
  text: string;
}

const TAU = Math.PI * 2;
const BARS = 120;
const HALF = BARS / 2;
const BPM = 112; // the made-up beat
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

// Small words, English plus romanised Hindi and Punjabi: these are set small so the line reads like a poster.
const SMALL = new Set(
  (
    'a an and are as at be been but by can could did do does for from get got had has have he her him his how i if im in into is it its just ' +
    'let like me my no not of oh on or our out over she so that the their them then there they this to too up us was we were what when where ' +
    'who will with yeah you your ya ooh uh ah hey cause dont cant wont aint ill ive id youre ' +
    'hai ki ka ke mein main tu tera teri mera meri ho na se jo ye wo toh bhi hi nahi yeh woh hain kya'
  ).split(' '),
);
const norm = (w: string): string => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

export function parseLrc(text: string): LyricLine[] | null {
  const out: LyricLine[] = [];
  for (const line of text.split(/\r?\n/)) {
    const times = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)].map((m) => (Number(m[1]) * 60 + Number(m[2])) * 1000);
    const words = line.replace(/\[[^\]]*\]/g, '').trim();
    for (const t of times) out.push({ t: Math.round(t), text: words });
  }
  out.sort((a, b) => a.t - b.t);
  return out.length ? out : null;
}

export function lineAt(lines: LyricLine[], ms: number): number {
  let ans = -1;
  for (let i = 0; i < lines.length && lines[i].t <= ms; i++) ans = i;
  return ans;
}

/** "03. Artist - Song (Official Video).mp3" -> artist and title, for lyrics of a song file. */
export function songFromFile(name: string): { title: string; artist: string } {
  const clean = name
    .replace(/\.[a-z0-9]{2,4}$/i, '')
    .replace(/_/g, ' ')
    .replace(/\s*[([][^)\]]*(official|lyric|audio|video|remaster|hq|hd|kbps)[^)\]]*[)\]]/gi, '')
    .replace(/^\d{1,3}\s*[.-]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const at = clean.indexOf(' - ');
  return at > 0 ? { artist: clean.slice(0, at).trim(), title: clean.slice(at + 3).trim() } : { artist: '', title: clean || name };
}

/** A lyric line as rows of words, big ones for what matters. */
function layoutLine(text: string, maxWeight: number): Array<Array<{ w: string; big: boolean }>> {
  const items = text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => ({ w, big: norm(w).length >= 3 && !SMALL.has(norm(w)) }));
  if (!items.length) return [];
  if (!items.some((x) => x.big)) items.reduce((a, b) => (norm(b.w).length > norm(a.w).length ? b : a)).big = true;
  const rows: Array<typeof items> = [];
  let row: typeof items = [];
  let weight = 0;
  for (const x of items) {
    const w = x.w.length * (x.big ? 1.9 : 1) + 1;
    if (row.length && weight + w > maxWeight) {
      rows.push(row);
      row = [];
      weight = 0;
    }
    row.push(x);
    weight += w;
  }
  rows.push(row);
  return rows;
}

const lyricCache = new Map<string, Promise<LyricLine[] | null>>();
/** Synced lyrics from LRCLIB (free, no key). Null when there are none. */
function findLyrics(song: Song): Promise<LyricLine[] | null> {
  let p = lyricCache.get(song.id);
  if (!p) {
    p = (async () => {
      const artist = song.artist.split(', ')[0];
      const secs = Math.round(song.duration / 1000);
      type Hit = { syncedLyrics?: string | null; duration?: number };
      if (artist && secs && song.album) {
        const res = await fetch(`https://lrclib.net/api/get?${new URLSearchParams({ track_name: song.title, artist_name: artist, album_name: song.album, duration: String(secs) })}`);
        if (res.ok) {
          const hit = (await res.json()) as Hit;
          if (hit.syncedLyrics) return parseLrc(hit.syncedLyrics);
        }
      }
      if (!artist) return null; // a bare file name finds the wrong song too often
      const res = await fetch(`https://lrclib.net/api/search?${new URLSearchParams({ track_name: song.title, artist_name: artist })}`);
      const all = res.ok ? ((await res.json()) as Hit[]) : [];
      const synced = Array.isArray(all) ? all.filter((x) => x.syncedLyrics) : [];
      const hit = secs ? synced.find((x) => Math.abs((x.duration ?? 0) - secs) < 4) : synced[0];
      return hit?.syncedLyrics ? parseLrc(hit.syncedLyrics) : null;
    })().catch(() => {
      lyricCache.delete(song.id); // offline: try again next time this song comes on
      return null;
    });
    lyricCache.set(song.id, p);
  }
  return p;
}

/** A lively colour from the cover, bright enough for a black screen, or null when it is basically grey. */
function accentOf(img: CanvasImageSource): [number, number, number] | null {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 24;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, 24, 24);
    const d = g.getImageData(0, 0, 24, 24).data;
    const sum = [0, 0, 0];
    let total = 0;
    for (let i = 0; i < d.length; i += 4) {
      const mx = Math.max(d[i], d[i + 1], d[i + 2]);
      const mn = Math.min(d[i], d[i + 1], d[i + 2]);
      const sat = mx ? (mx - mn) / mx : 0;
      const w = sat * sat * (mx / 255) * (mx > 51 ? 1 : 0.1);
      for (let k = 0; k < 3; k++) sum[k] += d[i + k] * w;
      total += w;
    }
    if (total < 11) return null;
    const rgb = sum.map((v) => v / total);
    const mx = Math.max(...rgb);
    if (mx - Math.min(...rgb) < 18) return null;
    return rgb.map((v) => Math.round((v * 235) / mx)) as [number, number, number];
  } catch {
    return null; // a picture from another site that does not allow reading it
  }
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The record: the cover (or colours made from the song's name) with grooves, a label ring and a hole. */
function makeDisc(img: HTMLImageElement | null, title: string, px: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d')!;
  const R = px / 2;
  g.translate(R, R);
  g.beginPath();
  g.arc(0, 0, R, 0, TAU);
  g.clip();
  if (img) {
    const s = Math.max(px / img.naturalWidth, px / img.naturalHeight);
    g.drawImage(img, (-img.naturalWidth * s) / 2, (-img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
  } else {
    const hue = hash(title) % 360;
    const base = g.createConicGradient(0, 0, 0);
    [0, 0.25, 0.5, 0.75, 1].forEach((at, i) => base.addColorStop(at, `hsl(${(hue + [0, 40, 90, 35, 0][i]) % 360} 62% ${[34, 20, 30, 16, 34][i]}%)`));
    g.fillStyle = base;
    g.fillRect(-R, -R, px, px);
  }
  const v = g.createRadialGradient(0, 0, R * 0.35, 0, 0, R);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,.32)');
  g.fillStyle = v;
  g.fillRect(-R, -R, px, px);
  g.lineWidth = Math.max(0.5, R / 300);
  for (let rr = R * 0.37, k = 0; rr < R * 0.985; rr += Math.max(1.6, R / 70), k++) {
    g.strokeStyle = `rgba(0,0,0,${k % 3 ? 0.07 : 0.13})`;
    g.beginPath();
    g.arc(0, 0, rr, 0, TAU);
    g.stroke();
  }
  g.strokeStyle = 'rgba(255,255,255,.35)';
  g.lineWidth = Math.max(1, R / 140);
  g.beginPath();
  g.arc(0, 0, R * 0.34, 0, TAU);
  g.stroke();
  g.beginPath();
  g.arc(0, 0, R * 0.035, 0, TAU);
  g.fillStyle = '#030303';
  g.fill();
  return c;
}

/** Listens to a changing set of streams without playing them. */
class Listener {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private readonly nodes = new Map<string, MediaStreamAudioSourceNode>();
  private data = new Uint8Array(0);
  /** When there was last something to hear. */
  heardAt = -Infinity;

  sync(ctx: AudioContext | null, streams: MediaStream[]): void {
    if (ctx !== this.ctx) this.stop();
    if (!ctx) return;
    if (!this.analyser) {
      this.ctx = ctx;
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.72;
      this.data = new Uint8Array(this.analyser.frequencyBinCount);
    }
    // A source node keeps the track it started with, so nodes go by track: a new song means a new node.
    const live = new Map(streams.flatMap((s) => s.getAudioTracks().filter((t) => t.readyState === 'live')).map((t) => [t.id, t]));
    for (const [id, node] of this.nodes) {
      if (live.has(id)) continue;
      node.disconnect();
      this.nodes.delete(id);
    }
    for (const [id, track] of live) {
      if (this.nodes.has(id)) continue;
      try {
        const node = ctx.createMediaStreamSource(new MediaStream([track]));
        node.connect(this.analyser);
        this.nodes.set(id, node);
      } catch {
        // this one can't be read
      }
    }
  }

  /** Fills `into` with bar heights (0 to 1) and returns the bass, or null when nothing is heard. */
  read(into: Float32Array, now: number): number | null {
    if (!this.analyser || !this.nodes.size) return null;
    const f = this.data;
    this.analyser.getByteFrequencyData(f);
    let top = 0;
    for (let k = 0; k < HALF; k++) {
      const v = f[Math.min(f.length - 1, Math.floor(2 * Math.pow(90, k / (HALF - 1))))] / 255;
      top = Math.max(top, v);
      into[k] = clamp(((v - 0.22) / 0.78) * (1 + (k / HALF) * 0.9), 0, 1);
    }
    if (top > 0.12) this.heardAt = now;
    return clamp(((f[1] + f[2] + f[3] + f[4]) / 4 / 255 - 0.55) / 0.45, 0, 1);
  }

  stop(): void {
    for (const node of this.nodes.values()) node.disconnect();
    this.nodes.clear();
    this.analyser = null;
    this.ctx = null;
    this.heardAt = -Infinity;
  }
}

export type BarsFrom = 'music' | 'voices' | 'beat' | 'still';

export class Visualizer {
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly lyricsEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly artistEl: HTMLElement;
  private readonly musicIn = new Listener();
  private readonly voiceIn = new Listener();
  private readonly target = new Float32Array(HALF);
  private readonly voice = new Float32Array(HALF);
  private readonly bars = new Float32Array(HALF);
  private readonly phase = Array.from({ length: HALF }, () => [Math.random() * TAU, Math.random() * TAU, 0.7 + Math.random() * 0.6]);
  private bass = 0;
  private angle = 0;
  private last = 0;
  private syncAt = 0;
  private on = false;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private r = 0;
  private cx = 0;
  private cy = 0;
  private songKey = '';
  private changedAt = 0;
  private cover: HTMLImageElement | null = null;
  private disc: HTMLCanvasElement | null = null;
  private backdrop: HTMLCanvasElement | null = null;
  private rim: HTMLCanvasElement | null = null;
  private accent = [255, 255, 255];
  private accentTo = [255, 255, 255];
  private lyrics: LyricLine[] | null = null;
  private lyricKey = '';
  /** What moves the bars right now (also read by the tests). */
  from: BarsFrom = 'still';

  constructor(
    private readonly root: HTMLElement,
    private readonly hooks: VisualizerHooks,
  ) {
    this.canvas = root.querySelector('canvas')!;
    this.g = this.canvas.getContext('2d', { alpha: false })!;
    this.lyricsEl = root.querySelector('.viz-lyrics')!;
    this.titleEl = root.querySelector('.viz-title')!;
    this.artistEl = root.querySelector('.viz-artist')!;
    new ResizeObserver(() => this.resize()).observe(root);
  }

  start(): void {
    if (this.on) return;
    this.on = true;
    this.last = 0;
    this.syncAt = 0;
    this.resize();
    this.next();
  }

  stop(): void {
    this.on = false;
    this.musicIn.stop();
    this.voiceIn.stop();
    this.lyricsEl.replaceChildren();
    this.lyricKey = '';
    this.from = 'still';
  }

  /** The window it is really in: the pop-out window keeps drawing while the room's own tab is hidden. */
  private next(): void {
    (this.root.ownerDocument.defaultView ?? window).requestAnimationFrame((t) => this.loop(t));
  }

  private loop(t: number): void {
    if (!this.on) return;
    this.next();
    if (this.root.clientWidth < 2) return; // this layout has no big screen
    // Weak or calm devices: a still scene is fine at about 30 frames a second.
    if (this.last && t >= this.last && t - this.last < (this.hooks.calm() || this.from === 'still' ? 30 : 12)) return;
    const dt = clamp((t - (this.last || t)) / 1000, 0, 0.05);
    this.last = t;
    if (t - this.syncAt > 700 || t < this.syncAt) {
      this.syncAt = t;
      this.musicIn.sync(this.hooks.audio(), this.hooks.music());
      this.voiceIn.sync(this.hooks.audio(), this.hooks.voices());
    }
    this.watchSong(t);
    this.sample(t);
    this.draw(dt);
    this.tickLyrics(t);
  }

  private resize(): void {
    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    if (!this.on || !w || !h) return;
    this.w = w;
    this.h = h;
    this.dpr = Math.min(1.5, this.root.ownerDocument.defaultView?.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    const tall = h > w * 0.9;
    this.root.classList.toggle('tall', tall);
    this.r = tall ? Math.min(w * 0.2, h * 0.14) : Math.min(h * 0.19, w * 0.14);
    this.cx = tall ? w / 2 : w * 0.56;
    this.cy = tall ? h * 0.66 : h * 0.46;
    this.rim = null;
    this.paintSong();
  }

  private watchSong(t: number): void {
    const s = this.hooks.song();
    const key = s ? `${s.id}|${s.cover}` : '';
    if (key === this.songKey && this.changedAt) return;
    this.songKey = key;
    this.changedAt = t || 1;
    this.titleEl.textContent = s?.title ?? '';
    this.artistEl.textContent = s?.artist ?? '';
    this.cover = null;
    this.accentTo = [255, 255, 255];
    this.lyrics = null;
    this.lyricKey = '';
    this.paintSong();
    if (!s) return;
    if (s.artist) {
      void findLyrics(s).then((lines) => {
        if (this.songKey === key) this.lyrics = lines;
      });
    }
    if (!s.cover) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (this.songKey !== key) return;
      this.cover = img;
      this.accentTo = accentOf(img) ?? [255, 255, 255];
      this.paintSong();
    };
    img.src = s.cover;
  }

  /** The parts that only change with the song or the size, painted once. */
  private paintSong(): void {
    if (!this.r) return;
    this.disc = makeDisc(this.cover, this.hooks.song()?.title ?? '', clamp(Math.ceil(this.r * 2 * this.dpr), 64, 1024));
    if (!this.cover) {
      this.backdrop = null;
      return;
    }
    // The cover, very blurred and dark, by drawing it tiny and stretching it.
    const c = document.createElement('canvas');
    c.width = 48;
    c.height = 27;
    const g = c.getContext('2d')!;
    g.filter = 'blur(3px)';
    const s = Math.max(60 / this.cover.naturalWidth, 60 / this.cover.naturalHeight);
    g.drawImage(this.cover, 24 - (this.cover.naturalWidth * s) / 2, 13.5 - (this.cover.naturalHeight * s) / 2, this.cover.naturalWidth * s, this.cover.naturalHeight * s);
    g.filter = 'none';
    g.fillStyle = 'rgba(0,0,0,.68)';
    g.fillRect(0, 0, 48, 27);
    this.backdrop = c;
  }

  private sample(t: number): void {
    const { target, voice, bars } = this;
    let b = this.musicIn.read(target, t);
    const v = this.voiceIn.read(voice, t);
    if (b !== null && t - this.musicIn.heardAt < 1500) {
      this.from = 'music';
    } else if (this.hooks.playing()) {
      // Playing, but its sound can't be read here: a steady made-up beat.
      const beats = this.hooks.position() / (60000 / BPM);
      const kick = Math.exp(-(beats % 1) * 7);
      const snare = beats % 2 >= 1 ? Math.exp(-((beats % 2) - 1) * 9) : 0;
      for (let k = 0; k < HALF; k++) {
        const p = this.phase[k];
        let x = (0.2 + 0.16 * Math.sin(t * 0.004 * p[2] + p[0]) + 0.1 * Math.sin(t * 0.0093 * p[2] + p[1])) * (1 - (k / HALF) * 0.45);
        if (k < 10) x += kick * 0.55 * (1 - k / 10);
        if (k > 16 && k < 42) x += snare * 0.22;
        target[k] = clamp(x, 0, 1);
      }
      b = kick * 0.85;
      this.from = 'beat';
    } else {
      for (let k = 0; k < HALF; k++) target[k] = 0.08 + 0.06 * Math.sin(t * 0.0016 + k * 0.45) + 0.03 * Math.sin(t * 0.0029 - k * 0.9);
      b = 0;
      this.from = 'still';
    }
    if (v !== null && t - this.voiceIn.heardAt < 600) {
      for (let k = 0; k < HALF; k++) target[k] = Math.max(target[k], voice[k] * 0.85);
      if (this.from === 'still') this.from = 'voices';
    }
    for (let k = 0; k < HALF; k++) bars[k] += (target[k] - bars[k]) * (target[k] > bars[k] ? 0.55 : 0.12);
    this.bass += (b - this.bass) * (b > this.bass ? 0.6 : 0.14);
  }

  private tint(a: number, white: number): string {
    const [r, g, b] = this.accent.map((v) => Math.round(v + (255 - v) * white));
    return `rgba(${r},${g},${b},${a})`;
  }

  private draw(dt: number): void {
    const { g, w, h, cx, cy, r } = this;
    if (!w) return;
    for (let i = 0; i < 3; i++) this.accent[i] += (this.accentTo[i] - this.accent[i]) * Math.min(1, dt * 1.5);
    const pulse = this.hooks.calm() ? 0 : this.bass;
    const sc = 1 + pulse * 0.045;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    if (this.backdrop) g.drawImage(this.backdrop, 0, 0, w, h);

    const glow = g.createRadialGradient(cx, cy, r * 0.8, cx, cy, r * 3.2);
    glow.addColorStop(0, this.tint(0.22 + pulse * 0.22, 0.35));
    glow.addColorStop(0.35, this.tint(0.08 + pulse * 0.08, 0.15));
    glow.addColorStop(1, this.tint(0, 0.15));
    g.fillStyle = glow;
    g.fillRect(0, 0, w, h);

    const r0 = r * sc * 1.08;
    g.lineWidth = Math.max(1, ((TAU * r0) / BARS) * 0.5);
    for (let i = 0; i < BARS; i++) {
      const v = this.bars[Math.min(HALF - 1, i <= HALF ? i : BARS - i)];
      const a = -Math.PI / 2 + (i / BARS) * TAU;
      const len = r * (0.05 + Math.pow(v, 1.35) * 0.85);
      g.strokeStyle = this.tint(0.5 + 0.5 * v, 0.45 - 0.4 * v);
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      g.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len));
      g.stroke();
    }

    const song = this.hooks.song();
    if (song?.duration) {
      const rr = r * sc * 1.04;
      g.lineWidth = Math.max(2, r * 0.012);
      g.strokeStyle = this.tint(0.95, 0.2);
      g.beginPath();
      g.arc(cx, cy, rr, -Math.PI / 2, -Math.PI / 2 + clamp(this.hooks.position() / song.duration, 0, 1) * TAU);
      g.stroke();
    }

    this.angle += dt * (this.from === 'still' ? 0.15 : this.hooks.calm() ? 0.4 : 1.1);
    if (this.disc) {
      g.save();
      g.translate(cx, cy);
      g.scale(sc, sc);
      g.rotate(this.angle);
      g.drawImage(this.disc, -r, -r, r * 2, r * 2);
      g.restore();
    }
    // Light on the vinyl, which stays put while the record turns.
    const sheen = g.createConicGradient(-Math.PI / 4, cx, cy);
    for (const [at, a] of [[0, 0], [0.07, 0.14], [0.15, 0], [0.5, 0], [0.57, 0.1], [0.65, 0], [1, 0]]) sheen.addColorStop(at, `rgba(255,255,255,${a})`);
    g.fillStyle = sheen;
    g.beginPath();
    g.arc(cx, cy, r * sc, 0, TAU);
    g.fill();
    const rim = this.rimGlow();
    g.drawImage(rim, cx - (rim.width / 2) * sc, cy - (rim.height / 2) * sc, rim.width * sc, rim.height * sc);
    this.lyricsEl.style.transform = pulse ? `scale(${1 + pulse * 0.025})` : '';
    this.root.style.setProperty('--viz-accent', this.tint(1, 0));
  }

  /** The glowing white edge, drawn once: a live shadow every frame is slow. */
  private rimGlow(): HTMLCanvasElement {
    if (this.rim) return this.rim;
    const pad = Math.ceil(this.r * 0.5);
    const c = document.createElement('canvas');
    c.width = c.height = Math.ceil(this.r * 2 + pad * 2);
    const g = c.getContext('2d')!;
    g.beginPath();
    g.arc(c.width / 2, c.width / 2, this.r, 0, TAU);
    g.strokeStyle = 'rgba(255,255,255,.9)';
    g.lineWidth = Math.max(1.5, this.r * 0.016);
    g.shadowColor = 'rgba(255,255,255,.95)';
    g.shadowBlur = this.r * 0.22;
    g.stroke();
    this.rim = c;
    return c;
  }

  private tickLyrics(t: number): void {
    let key = '';
    let text = '';
    let next = '';
    let dur = 4000;
    if (this.lyrics && t - this.changedAt > 2500) {
      const i = lineAt(this.lyrics, this.hooks.position() + 250);
      if (i >= 0) {
        key = `${this.songKey}:${i}`;
        text = this.lyrics[i].text;
        next = this.lyrics[i + 1]?.text ?? '';
        if (this.lyrics[i + 1]) dur = this.lyrics[i + 1].t - this.lyrics[i].t;
      }
    }
    if (key === this.lyricKey) return;
    this.lyricKey = key;
    this.showLine(text, next, dur);
  }

  private showLine(text: string, next: string, dur: number): void {
    const doc = this.root.ownerDocument;
    for (const old of this.lyricsEl.querySelectorAll('.viz-line:not(.out)')) {
      old.classList.add('out');
      window.setTimeout(() => old.remove(), 420);
    }
    const rows = layoutLine(text, this.root.classList.contains('tall') ? 22 : 19);
    const count = rows.reduce((n, r) => n + r.length, 0);
    if (!count) return;
    const line = doc.createElement('div');
    line.className = `viz-line${count > 8 ? ' dense' : ''}`;
    const words: HTMLElement[] = [];
    for (const r of rows) {
      const row = doc.createElement('div');
      row.className = 'viz-row';
      for (const x of r) {
        const s = doc.createElement('span');
        s.className = `viz-w${x.big ? ' big' : ''}`;
        s.textContent = x.w;
        words.push(s);
        row.append(s);
      }
      line.append(row);
    }
    if (next) {
      const n = doc.createElement('div');
      n.className = 'viz-next';
      n.textContent = next;
      line.append(n);
    }
    this.lyricsEl.append(line);
    const step = this.hooks.calm() ? 0 : Math.min(110, (dur * 0.45) / words.length);
    words.forEach((el, k) => window.setTimeout(() => el.classList.add('on'), 60 + k * step));
  }
}
