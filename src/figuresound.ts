// Sounds for the hand figure, made in the browser (Web Audio), so there are no sound files to download or license.
// Bell chimes when the shape changes (each shape its own note), a shimmer when it appears, a whoosh on a flick, a
// hum that rises and falls while it grows or shrinks, and a soft fall when it leaves. They play on this device only:
// the call hears your microphone, not these.
import type { FigureSounds } from './handfigure';

/** A bright major pentatonic run, one note per shape (0 to 5 fingers), in hertz. */
const NOTES = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];

export class FigureSound implements FigureSounds {
  private readonly ctx: AudioContext;
  private readonly out: GainNode;
  private readonly verb: ConvolverNode;
  private readonly noise: AudioBuffer;
  private readonly humOsc: OscillatorNode;
  private readonly humGain: GainNode;
  private readonly humFilter: BiquadFilterNode;
  private lastFlick = 0;
  private lastShape = 0;

  /** Call from a click or key press: browsers only start sound after one. */
  constructor(volume = 0.5) {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    const ctx = this.ctx;
    const squash = ctx.createDynamicsCompressor();
    squash.threshold.value = -18;
    squash.ratio.value = 4;
    squash.connect(ctx.destination);
    this.out = ctx.createGain();
    this.out.gain.value = volume;
    this.out.connect(squash);
    // A small hall: a made-up echo tail of fading noise, so chimes ring out instead of stopping dead.
    this.verb = ctx.createConvolver();
    this.verb.buffer = this.hall(2.2);
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    this.verb.connect(wet).connect(this.out);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // The resize hum runs all the time at zero volume and is faded in while the size changes.
    this.humOsc = ctx.createOscillator();
    this.humOsc.type = 'sawtooth';
    this.humFilter = ctx.createBiquadFilter();
    this.humFilter.type = 'lowpass';
    this.humFilter.frequency.value = 900;
    this.humFilter.Q.value = 6;
    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0;
    this.humOsc.connect(this.humFilter).connect(this.humGain).connect(this.out);
    this.humGain.connect(this.verb);
    this.humOsc.start();
  }

  get volume(): number {
    return this.out.gain.value;
  }

  set volume(v: number) {
    this.out.gain.setTargetAtTime(Math.max(0, Math.min(1, v)), this.ctx.currentTime, 0.02);
  }

  /** Wakes the sound up after a click (browsers pause it until then). */
  resume(): void {
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  close(): void {
    void this.ctx.close();
  }

  appear(): void {
    const t = this.ctx.currentTime;
    // A rising sweep with a sparkle of high notes on top.
    this.sweep(220, 660, 0.4, 0.12, t);
    [4, 5, 3, 5].forEach((n, i) => this.bell(NOTES[n] * 2, t + 0.08 + i * 0.05, 0.04, 0.7));
  }

  shape(n: number): void {
    const t = this.ctx.currentTime;
    if (t - this.lastShape < 0.08) return;
    this.lastShape = t;
    const f = NOTES[Math.max(0, Math.min(NOTES.length - 1, n))];
    this.bell(f, t, 0.22, 1.8);
    this.bell(f * 1.5, t + 0.012, 0.07, 1.2);
    this.tick(t);
  }

  flick(speed: number): void {
    const t = this.ctx.currentTime;
    if (t - this.lastFlick < 0.25) return;
    this.lastFlick = t;
    const strength = Math.min(1, speed / 6);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.4;
    band.frequency.setValueAtTime(350, t);
    band.frequency.exponentialRampToValueAtTime(2600 + 2000 * strength, t + 0.18);
    band.frequency.exponentialRampToValueAtTime(700, t + 0.42);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18 + 0.3 * strength, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    src.connect(band).connect(g).connect(this.out);
    g.connect(this.verb);
    src.start(t);
    src.stop(t + 0.5);
  }

  resize(dir: number, scale: number): void {
    const t = this.ctx.currentTime;
    // Pitch follows the size: bigger is lower, like a larger bell.
    this.humOsc.frequency.setTargetAtTime(170 / Math.sqrt(scale), t, 0.05);
    this.humFilter.frequency.setTargetAtTime(dir > 0 ? 1400 : 700, t, 0.1);
    this.humGain.gain.setTargetAtTime(dir ? 0.045 : 0, t, dir ? 0.06 : 0.12);
  }

  leave(): void {
    this.sweep(520, 170, 0.45, 0.08, this.ctx.currentTime);
  }

  // ---------- Building blocks ----------
  /** A bell: a few out-of-tune overtones, each dying away at its own speed, like struck metal. */
  private bell(freq: number, t: number, level: number, decay: number): void {
    const partials: Array<[number, number, number]> = [
      [1, 1, decay],
      [2.76, 0.42, decay * 0.55],
      [5.4, 0.2, decay * 0.3],
      [8.93, 0.08, decay * 0.18],
    ];
    for (const [ratio, amp, dec] of partials) {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq * ratio;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(level * amp, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g).connect(this.out);
      g.connect(this.verb);
      o.start(t);
      o.stop(t + dec + 0.05);
    }
  }

  /** A tiny bright click at the start of a chime, so it feels struck. */
  private tick(t: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 5000;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    src.connect(hp).connect(g).connect(this.out);
    src.start(t);
    src.stop(t + 0.04);
  }

  /** A soft glassy tone gliding from one pitch to another. */
  private sweep(from: number, to: number, dur: number, level: number, t: number): void {
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out);
    g.connect(this.verb);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** The echo tail: stereo noise fading away over `seconds`. */
  private hall(seconds: number): AudioBuffer {
    const rate = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(2, Math.round(rate * seconds), rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    }
    return buf;
  }
}
