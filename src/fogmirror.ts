// Fog Mirror: a camera picture as a steamed-up mirror. Breath on the mic fogs it (spreading out from your mouth),
// a pinch or the mouse wipes clear lines through it, and the fog slowly clears. Used as a camera effect in the
// call (fx.ts draws it over what everyone sees) and on its own page (fog.html).

/** A point in the picture as you see it (mirrored like a mirror), 0 to 1 across and down. */
export interface FogPoint {
  x: number;
  y: number;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const NOISE_FLOOR_DB = -110;
/** Seconds of real sound the breath meter spends learning the room before it listens for breath. */
const WARM_UP = 1;
const CLEAR_SECONDS = 30; // a full fog clears in about this long
const STREAK_SECONDS = 40;

// ---------- The fog: a density grid, 0 clear to 1 white, plus a faint streak grid where it was wiped ----------
export class FogField {
  gw = 400;
  gh = 225;
  fog = new Float32Array(0);
  streak = new Float32Array(0);
  /** How fast each spot dries: a soft random grain, so the glass clears unevenly like a real mirror. */
  private grain = new Float32Array(0);

  constructor(aspect: number) {
    this.resize(aspect, true);
  }

  /** Keeps what is written when the shape only changes a little (a phone's address bar sliding away). */
  resize(aspect: number, force = false): void {
    const gh = Math.max(90, Math.min(600, Math.round(this.gw / Math.max(0.3, aspect))));
    if (!force && this.fog.length && Math.abs(gh - this.gh) / this.gh <= 0.12) return;
    this.gh = gh;
    const n = this.gw * gh;
    this.fog = new Float32Array(n);
    this.streak = new Float32Array(n);
    this.grain = new Float32Array(n);
    const seeds = Array.from({ length: 40 }, () => ({ x: Math.random() * this.gw, y: Math.random() * gh, r: 15 + Math.random() * 60, a: Math.random() }));
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < this.gw; x++) {
        let g = 0.75;
        for (const s of seeds) g += (s.a - 0.5) * 0.5 * Math.exp(-((x - s.x) ** 2 + (y - s.y) ** 2) / (s.r * s.r));
        this.grain[y * this.gw + x] = Math.max(0.45, Math.min(1.3, g + (Math.random() - 0.5) * 0.08));
      }
    }
  }

  /** Fogs the whole glass to at least this level (turning it on is like stepping out of a hot shower). */
  fill(level: number): void {
    for (let i = 0; i < this.fog.length; i++) this.fog[i] = Math.max(this.fog[i], level);
  }

  clear(): void {
    this.fog.fill(0);
    this.streak.fill(0);
  }

  /** Breath: adds fog around a point, strongest in the middle, with a ragged edge. Radius is a share of the height. */
  breathe(p: FogPoint, amount: number, radius: number): void {
    const { gw, gh } = this;
    const cx = p.x * gw;
    const cy = p.y * gh;
    const r = radius * gh;
    const blobs = [{ x: cx, y: cy, r }];
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * Math.PI * 2;
      blobs.push({ x: cx + Math.cos(a) * r * 0.55, y: cy + Math.sin(a) * r * 0.45, r: r * (0.35 + Math.random() * 0.3) });
    }
    for (const b of blobs) {
      const x0 = Math.max(0, Math.floor(b.x - b.r));
      const x1 = Math.min(gw - 1, Math.ceil(b.x + b.r));
      const y0 = Math.max(0, Math.floor(b.y - b.r));
      const y1 = Math.min(gh - 1, Math.ceil(b.y + b.r));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const d2 = ((x - b.x) ** 2 + (y - b.y) ** 2) / (b.r * b.r);
          if (d2 >= 1) continue;
          const i = y * gw + x;
          this.fog[i] = Math.min(1, this.fog[i] + amount * (1 - d2) * (1 - d2 * 0.5));
        }
      }
    }
  }

  /** A wipe along a line: clears the fog and leaves a faint streak. Radius is a share of the width. */
  wipe(a: FogPoint, b: FogPoint, radius: number): void {
    const { gw, gh } = this;
    const ax = a.x * gw;
    const ay = a.y * gh;
    const bx = b.x * gw;
    const by = b.y * gh;
    const r = radius * gw;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r - 1));
    const x1 = Math.min(gw - 1, Math.ceil(Math.max(ax, bx) + r + 1));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - r - 1));
    const y1 = Math.min(gh - 1, Math.ceil(Math.max(ay, by) + r + 1));
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
        const d = Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
        // How much of this spot the finger covers, with a soft edge one step wide. The fog is capped rather than
        // reduced, so where two parts of a line overlap the edge is not cleared twice (that shows as beads).
        const c = clamp01((r + 0.75 - d) / 1.5);
        if (c <= 0) continue;
        const i = y * gw + x;
        if (this.fog[i] > 0.05) this.streak[i] = Math.max(this.streak[i], c * Math.min(1, this.fog[i] * 2));
        this.fog[i] = Math.min(this.fog[i], 1 - c);
      }
    }
  }

  dry(dt: number): void {
    const f = dt / CLEAR_SECONDS;
    const s = dt / STREAK_SECONDS;
    for (let i = 0; i < this.fog.length; i++) {
      if (this.fog[i] > 0) this.fog[i] = Math.max(0, this.fog[i] - f * this.grain[i]);
      if (this.streak[i] > 0) this.streak[i] = Math.max(0, this.streak[i] - s);
    }
  }

  at(p: FogPoint): number {
    const x = Math.max(0, Math.min(this.gw - 1, Math.round(p.x * this.gw)));
    const y = Math.max(0, Math.min(this.gh - 1, Math.round(p.y * this.gh)));
    return this.fog[y * this.gw + x];
  }

  average(): number {
    let s = 0;
    for (let i = 0; i < this.fog.length; i++) s += this.fog[i];
    return s / (this.fog.length || 1);
  }
}

// ---------- The look: heavy frost, cool white, condensation beads ----------
type Ctx = CanvasRenderingContext2D;
function makeCanvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return [c, c.getContext('2d')!];
}
const FILTERS = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

export class FogPainter {
  private mask: [HTMLCanvasElement, Ctx] | null = null;
  private maskImg: ImageData | null = null;
  private frost: [HTMLCanvasElement, Ctx] | null = null;
  private tiny: [HTMLCanvasElement, Ctx] | null = null;
  private beads: HTMLCanvasElement | null = null;

  private fit(field: FogField, w: number, h: number): void {
    if (!this.mask || this.mask[0].width !== field.gw || this.mask[0].height !== field.gh) {
      this.mask = makeCanvas(field.gw, field.gh);
      this.maskImg = this.mask[1].createImageData(field.gw, field.gh);
      const d = this.maskImg.data;
      for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255;
    }
    // The frost is worked at a third of the size: it is blurred anyway, and that keeps it cheap.
    const fw = Math.max(64, Math.round(w / 3));
    const fh = Math.max(36, Math.round(h / 3));
    if (!this.frost || this.frost[0].width !== fw || this.frost[0].height !== fh) {
      this.frost = makeCanvas(fw, fh);
      this.tiny = makeCanvas(Math.max(16, Math.round(fw / 6)), Math.max(9, Math.round(fh / 6)));
      this.beads = beadTexture(fw, fh);
    }
  }

  /**
   * Draws the fog over a picture. `ctx` already holds the sharp picture at w by h; `src` is the same picture,
   * which the frost is made from.
   */
  paint(ctx: Ctx, src: CanvasImageSource, w: number, h: number, field: FogField): void {
    this.fit(field, w, h);
    const [maskCanvas, mctx] = this.mask!;
    const d = this.maskImg!.data;
    const fog = field.fog;
    // Half a fog already looks fully frosted, like the real thing; it only turns clear at the very end of drying.
    for (let i = 0; i < fog.length; i++) {
      const t = Math.min(1, fog[i] * 2);
      d[i * 4 + 3] = Math.round(t * t * (3 - 2 * t) * 255);
    }
    mctx.putImageData(this.maskImg!, 0, 0);

    const [frostCanvas, fctx] = this.frost!;
    const fw = frostCanvas.width;
    const fh = frostCanvas.height;
    fctx.globalCompositeOperation = 'source-over';
    fctx.globalAlpha = 1;
    fctx.imageSmoothingEnabled = true;
    fctx.imageSmoothingQuality = 'high';
    if (FILTERS) {
      fctx.filter = `blur(${Math.max(3, fw * 0.022).toFixed(1)}px) saturate(0.4) brightness(1.15) contrast(0.7)`;
      fctx.drawImage(src, -fw * 0.05, -fh * 0.05, fw * 1.1, fh * 1.1);
      fctx.filter = 'none';
    } else {
      // No canvas filters (Safari): shrink a lot and grow back, which blurs.
      const [tinyCanvas, tctx] = this.tiny!;
      tctx.imageSmoothingQuality = 'high';
      tctx.drawImage(src, 0, 0, tinyCanvas.width, tinyCanvas.height);
      fctx.drawImage(tinyCanvas, 0, 0, fw, fh);
    }
    // A cool white veil, then the beads of water that make it read as glass and not just blur.
    fctx.fillStyle = 'rgba(222, 230, 240, 0.5)';
    fctx.fillRect(0, 0, fw, fh);
    fctx.drawImage(this.beads!, 0, 0);
    fctx.globalCompositeOperation = 'destination-in';
    fctx.drawImage(maskCanvas, 0, 0, fw, fh);
    fctx.globalCompositeOperation = 'source-over';

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(frostCanvas, 0, 0, w, h);
    // A faint trace where a finger went through the fog.
    const streak = field.streak;
    for (let i = 0; i < streak.length; i++) d[i * 4 + 3] = Math.round(Math.min(1, streak[i]) * 30);
    mctx.putImageData(this.maskImg!, 0, 0);
    ctx.drawImage(maskCanvas, 0, 0, w, h);
    ctx.restore();
  }
}

/**
 * Condensation: very fine beads, a light dot with a faint darker lower edge, too small to see one by one. They give
 * the frost its slightly grainy, glassy feel. Made once per size, at the frost's (small) size.
 */
function beadTexture(w: number, h: number): HTMLCanvasElement {
  const [c, x] = makeCanvas(w, h);
  const n = Math.round((w * h) / 9);
  for (let i = 0; i < n; i++) {
    const px = Math.random() * w;
    const py = Math.random() * h;
    const r = 0.15 + Math.random() ** 4 * 0.6;
    x.fillStyle = `rgba(60, 70, 85, ${(0.03 + Math.random() * 0.05).toFixed(3)})`;
    x.fillRect(px - r, py, r * 2, r * 1.4);
    x.fillStyle = `rgba(255, 255, 255, ${(0.06 + Math.random() * 0.12).toFixed(3)})`;
    x.fillRect(px - r, py - r, r * 2, r * 1.6);
  }
  return c;
}

// ---------- Breath from the mic ----------
/**
 * Hears breath and blowing, and ignores voices, hums, fans and beeps.
 *
 * Breath on a mic is noise: it lifts the sound across a wide range of pitches at once, with no sharp peak. The
 * room's own sound (a fan, mains hum, traffic) is learnt as a floor per pitch band and taken off, so a soft "haaa"
 * counts even in a noisy room. A voice lifts only its harmonics, which stand far above their neighbours.
 */
export class BreathMeter {
  readonly analyser: AnalyserNode;
  private readonly ctx: AudioContext;
  private readonly freq: Float32Array<ArrayBuffer>;
  private readonly floor: Float32Array;
  private readonly bands: Array<[number, number]>;
  private readonly bandDb: Float32Array;
  private readonly bandFloor: Float32Array;
  private age = 0;
  private breathing = false;
  /** Whether the mic is sending real sound yet. Some mics send pure silence for a few seconds while they wake up. */
  private live = false;
  /** The last reading, for the meter and for tests. */
  last = { level: 0, broad: 0, peaky: 0, breath: 0 };

  private constructor(
    private readonly stream: MediaStream,
    private readonly owned: boolean,
  ) {
    this.ctx = new AudioContext();
    const srcNode = this.ctx.createMediaStreamSource(stream);
    this.analyser = this.ctx.createAnalyser();
    // About 12 Hz a step, so a voice's harmonics (at least 80 Hz apart) stand clear of the neighbours checked.
    this.analyser.fftSize = 4096;
    this.analyser.smoothingTimeConstant = 0.5;
    srcNode.connect(this.analyser);
    const n = this.analyser.frequencyBinCount;
    this.freq = new Float32Array(n);
    this.floor = new Float32Array(n).fill(-200);
    const binHz = this.ctx.sampleRate / 2 / n;
    // 20 bands, evenly spaced on a log scale from 120 Hz to 6 kHz.
    this.bands = [];
    for (let b = 0; b < 20; b++) {
      const lo = 120 * Math.pow(50, b / 20);
      const hi = 120 * Math.pow(50, (b + 1) / 20);
      this.bands.push([Math.max(1, Math.floor(lo / binHz)), Math.min(n - 1, Math.max(Math.floor(lo / binHz) + 1, Math.floor(hi / binHz)))]);
    }
    this.bandDb = new Float32Array(this.bands.length);
    this.bandFloor = new Float32Array(this.bands.length).fill(-200);
  }

  /** Opens the mic raw: noise suppression would take out the very hiss it listens for. */
  static async open(): Promise<BreathMeter> {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const m = new BreathMeter(stream, true);
    await m.ctx.resume().catch(() => undefined);
    return m;
  }

  /** How hard someone is breathing on the mic right now, 0 to 1. Call once a frame. */
  read(dt: number): number {
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
    this.analyser.getFloatFrequencyData(this.freq);
    const f = this.freq;
    let loudest = NOISE_FLOOR_DB;
    for (let i = 0; i < f.length; i++) {
      // Nothing counts below a real mic's own hiss, so digital silence does not make every sound look huge.
      f[i] = Number.isFinite(f[i]) ? Math.max(NOISE_FLOOR_DB, f[i]) : NOISE_FLOOR_DB;
      if (f[i] > loudest) loudest = f[i];
    }
    // Pure silence means the mic is not sending yet (or was muted). Learning the room from that silence would make
    // the room itself sound like breath once the mic wakes, so wait, and learn afresh when sound comes back.
    if (loudest <= NOISE_FLOOR_DB + 3) {
      this.live = false;
      this.age = 0;
      this.breathing = false;
      this.last = { level: 0, broad: 0, peaky: 0, breath: 0 };
      return 0;
    }
    const first = !this.live;
    this.live = true;
    this.age += dt;
    // The floor follows quiet quickly and loud slowly, and stands still while someone is breathing.
    const down = Math.min(1, dt * 4);
    // For the first moments it learns the room both ways quickly (a mic's own start-up thump settles then).
    // After that it rises slowly, and slower still (but never stops, so it cannot get stuck) while someone is breathing.
    const up = this.age < WARM_UP ? down : Math.min(1, dt * (this.breathing ? 0.03 : 0.15));
    for (let i = 0; i < f.length; i++) {
      if (first) this.floor[i] = f[i];
      else this.floor[i] += (f[i] - this.floor[i]) * (f[i] < this.floor[i] ? down : up);
    }
    let broad = 0;
    let level = 0;
    for (let b = 0; b < this.bands.length; b++) {
      const [lo, hi] = this.bands[b];
      let p = 0;
      for (let i = lo; i < hi; i++) p += Math.pow(10, f[i] / 10);
      const db = 10 * Math.log10(p / (hi - lo) + 1e-20);
      this.bandDb[b] = db;
      if (first) this.bandFloor[b] = db;
      else this.bandFloor[b] += (db - this.bandFloor[b]) * (db < this.bandFloor[b] ? down : up);
      const over = db - this.bandFloor[b];
      if (over > 5) broad++;
      level += Math.max(0, over);
    }
    broad /= this.bands.length;
    level /= this.bands.length;
    // Sharp peaks among the new sound: how far the strongest new pitch stands above its close neighbours.
    let peaky = 0;
    const binHz = this.ctx.sampleRate / 2 / f.length;
    const lo = Math.max(8, Math.floor(80 / binHz));
    const hi = Math.min(f.length - 8, Math.floor(4000 / binHz)); // where voices, hums and beeps are
    for (let i = lo; i < hi; i++) {
      if (f[i] - this.floor[i] < 8) continue;
      let near = 0;
      for (let k = 3; k <= 7; k++) near += Math.pow(10, f[i - k] / 20) + Math.pow(10, f[i + k] / 20);
      const ratio = Math.pow(10, f[i] / 20) / (near / 10 + 1e-12);
      if (ratio > peaky) peaky = ratio;
    }
    const warm = this.age > WARM_UP; // the first moments only learn the room
    const breath = warm && broad >= 0.45 && peaky < 8 ? clamp01((level - 3) / 12) : 0;
    this.breathing = breath > 0;
    this.last = { level, broad, peaky, breath };
    return breath;
  }

  stop(): void {
    if (this.owned) this.stream.getTracks().forEach((t) => t.stop());
    void this.ctx.close().catch(() => undefined);
  }
}

// ---------- Smooth writing ----------
/** The one-euro filter: steady when the hand is still, quick when it moves, so lines are smooth but not late. */
class OneEuro {
  private x: number | null = null;
  private dx = 0;
  constructor(
    private readonly minCutoff = 1.4,
    private readonly beta = 6,
  ) {}
  private static alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }
  filter(v: number, dt: number): number {
    if (this.x === null) {
      this.x = v;
      return v;
    }
    const d = (v - this.x) / dt;
    this.dx += (d - this.dx) * OneEuro.alpha(1, dt);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += (v - this.x) * OneEuro.alpha(cutoff, dt);
    return this.x;
  }
  reset(): void {
    this.x = null;
    this.dx = 0;
  }
}

type Landmark = { x: number; y: number };

/** The whole effect: the fog, the breath, your mouth and the pen, drawn over a picture. */
export class FogMirror {
  readonly field: FogField;
  private readonly painter = new FogPainter();
  breath: BreathMeter | null = null;
  /** Your mouth in the picture as you see it, from the face model; breath fogs outward from here. */
  mouth: FogPoint | null = null;
  /** Brush radius as a share of the picture's width. */
  brush = 0.024;
  /** Breath for tests, or from a button when there is no mic: 0 to 1. */
  extraBreath = 0;
  /** Smoothed breath, 0 to 1, for a meter. */
  level = 0;
  /** Where the pen is (picture as you see it), and whether it is writing. */
  pen: (FogPoint & { down: boolean }) | null = null;
  private last: FogPoint | null = null;
  private pinched = false;
  private readonly fx = new OneEuro();
  private readonly fy = new OneEuro();
  private micFor = 0;
  private blowFor = 0;
  private prev = 0;
  private aspect: number;

  constructor(aspect: number) {
    this.aspect = aspect;
    this.field = new FogField(aspect);
    // Turning it on fogs the glass, so there is something to write in straight away.
    this.field.fill(0.85);
  }

  resize(aspect: number): void {
    this.aspect = aspect;
    this.field.resize(aspect);
  }

  /** Moves the pen; `down` writes. Points are in the picture as you see it. */
  move(p: FogPoint, down: boolean): void {
    if (down) this.field.wipe(this.last ?? p, p, this.brush);
    this.last = down ? p : null;
    this.pen = { ...p, down };
  }

  lift(): void {
    this.last = null;
    if (this.pen) this.pen = { ...this.pen, down: false };
  }

  /**
   * Hands from the hand model (points 0 to 1 in the camera picture). A pinch of thumb and first finger writes, at
   * the point between them. `mirrored`: the picture is shown mirrored, so x is flipped.
   */
  hands(hands: ReadonlyArray<ReadonlyArray<Landmark>>, mirrored: boolean, now = performance.now()): void {
    const h = hands[0];
    if (!h || h.length < 9) {
      this.pinched = false;
      this.fx.reset();
      this.fy.reset();
      this.last = null;
      this.pen = null;
      return;
    }
    const size = Math.hypot(h[0].x - h[5].x, (h[0].y - h[5].y) / this.aspect) || 0.1;
    const gap = Math.hypot(h[4].x - h[8].x, (h[4].y - h[8].y) / this.aspect) / size;
    // Two thresholds so a pinch doesn't flicker on and off at the edge.
    if (!this.pinched && gap < 0.32) this.pinched = true;
    else if (this.pinched && gap > 0.5) {
      this.pinched = false;
      this.last = null;
    }
    const dt = Math.max(1 / 120, Math.min(0.2, (now - (this.prevHand || now - 33)) / 1000));
    this.prevHand = now;
    const rx = (h[4].x + h[8].x) / 2;
    const ry = (h[4].y + h[8].y) / 2;
    const p = { x: this.fx.filter(mirrored ? 1 - rx : rx, dt), y: this.fy.filter(ry, dt) };
    if (this.pinched) this.move(p, true);
    else this.pen = { ...p, down: false };
  }
  private prevHand = 0;

  /** Breath in, fog out, glass dries. Call once a frame. */
  update(now = performance.now()): void {
    const dt = this.prev ? Math.min(0.1, (now - this.prev) / 1000) : 1 / 30;
    this.prev = now;
    const mic = this.breath ? this.breath.read(dt) : 0;
    // A breath has to last a moment: a cough, a clap or a click does not fog the glass.
    this.micFor = mic > 0 ? this.micFor + dt : 0;
    const heard = Math.max(this.micFor > 0.15 ? mic : 0, this.extraBreath);
    this.level += (heard - this.level) * Math.min(1, dt * 8);
    if (this.level > 0.05) {
      const m = this.mouth ?? { x: 0.5, y: 0.62 };
      // The longer you keep breathing, the further the fog spreads, until it covers the whole glass.
      this.blowFor = Math.min(3, this.blowFor + dt);
      this.field.breathe({ x: m.x, y: m.y + 0.04 }, this.level * dt * 3.5, 0.3 + this.level * 0.25 + this.blowFor * 0.7);
    } else this.blowFor = Math.max(0, this.blowFor - dt * 2);
    this.field.dry(dt);
  }

  /** Draws the fog over the picture already in `ctx` (`src` is the same picture). */
  paint(ctx: CanvasRenderingContext2D, src: CanvasImageSource, w: number, h: number): void {
    this.painter.paint(ctx, src, w, h, this.field);
  }

  stop(): void {
    this.breath?.stop();
    this.breath = null;
  }
}
