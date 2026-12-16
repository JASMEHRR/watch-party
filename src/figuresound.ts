// Sounds for the hand figure, made in the browser (Web Audio), so there are no sound files to download or license.
// The idea is spinning metal: a ringing metal drone that wobbles in time with the spin (as a spinning coin or bowl
// does), a metallic whirr that rises with speed, struck-metal hits on shape changes, and a long bright echo tail
// (the afterglow). They play on this device only: the call hears your microphone, not these.
import type { FigureSounds } from './handfigure';

/**
 * Overtones of a struck metal plate, as multiples of the base pitch, with their loudness. They are deliberately
 * out of tune with each other: that is what makes metal sound like metal instead of a musical note.
 */
const PLATE: Array<[number, number]> = [
  [1, 0.55],
  [1.594, 0.7],
  [2.136, 0.6],
  [2.653, 0.45],
  [3.156, 0.32],
  [4.06, 0.2],
  [5.18, 0.1],
];
/** Pitch of the drone at normal size, in hertz; bigger figures ring lower. */
const DRONE_HZ = 330;

interface Partial {
  a: OscillatorNode;
  b: OscillatorNode;
  ratio: number;
}

export class FigureSound implements FigureSounds {
  private readonly ctx: BaseAudioContext;
  private readonly out: GainNode;
  private readonly verb: ConvolverNode;
  private readonly noise: AudioBuffer;
  private readonly partials: Partial[] = [];
  private readonly droneGain: GainNode;
  private readonly wobble: OscillatorNode;
  private readonly wobbleDepth: GainNode;
  private readonly whirGain: GainNode;
  private readonly whirComb: DelayNode;
  private readonly whirBand: BiquadFilterNode;
  private lastFlick = 0;
  private lastHit = 0;
  private present = false;
  private base = DRONE_HZ;

  /** Call from a click or key press: browsers only start sound after one. `ctx` is for rendering a demo offline. */
  constructor(volume = 0.9, context?: BaseAudioContext) {
    this.ctx = context ?? new AudioContext({ latencyHint: 'interactive' });
    const ctx = this.ctx;
    const squash = ctx.createDynamicsCompressor();
    squash.threshold.value = -20;
    squash.ratio.value = 3;
    squash.connect(ctx.destination);
    this.out = ctx.createGain();
    this.out.gain.value = volume;
    this.out.connect(squash);
    // The afterglow: a long, bright made-up echo tail, so every sound keeps ringing after it stops.
    this.verb = ctx.createConvolver();
    this.verb.buffer = this.hall(4.5);
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    this.verb.connect(wet).connect(this.out);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // The drone: each plate overtone played twice, slightly apart, so they beat against each other. The gap is set
    // from the spin speed, so the ring wobbles faster as the figure spins faster.
    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0;
    const tremolo = ctx.createGain();
    tremolo.gain.value = 0.75;
    this.droneGain.connect(tremolo);
    tremolo.connect(this.out);
    tremolo.connect(this.verb);
    this.wobble = ctx.createOscillator();
    this.wobble.frequency.value = 0.3;
    this.wobbleDepth = ctx.createGain();
    this.wobbleDepth.gain.value = 0.1;
    this.wobble.connect(this.wobbleDepth).connect(tremolo.gain);
    this.wobble.start();
    for (const [ratio, amp] of PLATE) {
      const g = ctx.createGain();
      g.gain.value = amp * 0.5;
      g.connect(this.droneGain);
      const a = ctx.createOscillator();
      const b = ctx.createOscillator();
      a.frequency.value = this.base * ratio;
      b.frequency.value = this.base * ratio;
      a.connect(g);
      b.connect(g);
      a.start();
      b.start();
      this.partials.push({ a, b, ratio });
    }

    // The whirr: noise through a very short echo that feeds back on itself (a comb), which rings like a metal tube.
    const whirSrc = ctx.createBufferSource();
    whirSrc.buffer = this.noise;
    whirSrc.loop = true;
    this.whirComb = ctx.createDelay(0.05);
    this.whirComb.delayTime.value = 1 / (this.base * 2);
    const feedback = ctx.createGain();
    feedback.gain.value = 0.94;
    this.whirComb.connect(feedback).connect(this.whirComb);
    this.whirBand = ctx.createBiquadFilter();
    this.whirBand.type = 'bandpass';
    this.whirBand.frequency.value = 1800;
    this.whirBand.Q.value = 3;
    this.whirGain = ctx.createGain();
    this.whirGain.gain.value = 0;
    const whirIn = ctx.createGain();
    whirIn.gain.value = 0.03;
    whirSrc.connect(whirIn).connect(this.whirComb);
    this.whirComb.connect(this.whirBand).connect(this.whirGain);
    this.whirGain.connect(this.out);
    this.whirGain.connect(this.verb);
    whirSrc.start();
  }

  /** Wakes the sound up after a click (browsers pause it until then). */
  resume(): void {
    if (this.ctx instanceof AudioContext && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  close(): void {
    if (this.ctx instanceof AudioContext) void this.ctx.close();
  }

  appear(): void {
    const t = this.ctx.currentTime;
    this.present = true;
    // The ring swells in, with a soft hit to start it.
    this.droneGain.gain.cancelScheduledValues(t);
    this.droneGain.gain.setTargetAtTime(0.05, t, 0.35);
    this.hit(this.base * 1.5, t, 0.18, 3);
  }

  shape(n: number): void {
    const t = this.ctx.currentTime;
    if (t - this.lastHit < 0.1) return;
    this.lastHit = t;
    // The same metal every time, struck a touch higher or lower per shape: a hit, not a tune.
    const pitch = this.base * 1.5 * (1 + (n - 2.5) * 0.035);
    this.hit(pitch, t, 0.42, 3.6);
    this.scrape(t, 0.16, 0.25);
  }

  flick(speed: number): void {
    const t = this.ctx.currentTime;
    if (t - this.lastFlick < 0.2) return;
    this.lastFlick = t;
    this.scrape(t, 0.12 + 0.28 * Math.min(1, speed / 6), 0.45);
  }

  motion(spin: number, scale: number, grow: number): void {
    if (!this.present) return;
    const t = this.ctx.currentTime;
    const speed = Math.abs(spin);
    // Bigger rings lower, like a larger plate; growing or shrinking bends it on the way.
    this.base = DRONE_HZ / Math.sqrt(scale);
    const beat = 0.15 + speed * 0.32;
    for (const p of this.partials) {
      const f = this.base * p.ratio;
      p.a.frequency.setTargetAtTime(f - beat / 2, t, 0.08);
      p.b.frequency.setTargetAtTime(f + beat / 2, t, 0.08);
    }
    this.wobble.frequency.setTargetAtTime(Math.max(0.2, speed / Math.PI), t, 0.1);
    this.wobbleDepth.gain.setTargetAtTime(Math.min(0.55, 0.1 + speed * 0.04), t, 0.1);
    this.droneGain.gain.setTargetAtTime(Math.min(0.13, 0.045 + speed * 0.008 + (grow ? 0.02 : 0)), t, 0.12);
    this.whirComb.delayTime.setTargetAtTime(1 / (this.base * 2), t, 0.08);
    this.whirBand.frequency.setTargetAtTime(1200 + speed * 160, t, 0.1);
    this.whirGain.gain.setTargetAtTime(Math.min(0.5, Math.max(0, speed - 0.8) * 0.045), t, 0.15);
  }

  leave(): void {
    const t = this.ctx.currentTime;
    this.present = false;
    // Spins down and settles, like a coin coming to rest.
    for (const p of this.partials) {
      p.a.frequency.setTargetAtTime(this.base * p.ratio * 0.82, t, 0.5);
      p.b.frequency.setTargetAtTime(this.base * p.ratio * 0.82 + 0.8, t, 0.5);
    }
    this.wobble.frequency.setTargetAtTime(0.4, t, 0.3);
    this.droneGain.gain.setTargetAtTime(0, t, 0.45);
    this.whirGain.gain.setTargetAtTime(0, t, 0.2);
  }

  // ---------- Building blocks ----------
  /** A struck metal plate: out-of-tune overtones, the high ones dying first, all ringing into the echo. */
  private hit(freq: number, t: number, level: number, decay: number): void {
    for (const [ratio, amp] of PLATE) {
      const o = this.ctx.createOscillator();
      o.frequency.value = freq * ratio * (1 + (Math.random() - 0.5) * 0.004);
      const g = this.ctx.createGain();
      const dec = decay / Math.sqrt(ratio);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(level * amp, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g);
      g.connect(this.out);
      g.connect(this.verb);
      o.start(t);
      o.stop(t + dec + 0.05);
    }
  }

  /** A metal swoosh: a burst of noise through a ringing comb, swept up and back down. */
  private scrape(t: number, level: number, dur: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const comb = this.ctx.createDelay(0.05);
    comb.delayTime.value = 1 / (this.base * 3);
    const fb = this.ctx.createGain();
    fb.gain.value = 0.8;
    comb.connect(fb).connect(comb);
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.1;
    band.frequency.setValueAtTime(600, t);
    band.frequency.exponentialRampToValueAtTime(4200, t + dur * 0.4);
    band.frequency.exponentialRampToValueAtTime(900, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + dur * 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const pre = this.ctx.createGain();
    pre.gain.value = 0.25;
    src.connect(pre).connect(comb);
    comb.connect(band).connect(g);
    g.connect(this.out);
    g.connect(this.verb);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  /** The echo tail: stereo noise, brighter at the start, fading slowly over `seconds`. */
  private hall(seconds: number): AudioBuffer {
    const rate = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(2, Math.round(rate * seconds), rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        const k = i / d.length;
        // Light smoothing that grows over time: the tail starts bright and gets darker, like a real room.
        const n = Math.random() * 2 - 1;
        last = last + (n - last) * (1 - 0.85 * k);
        d[i] = last * Math.pow(1 - k, 2.2);
      }
    }
    return buf;
  }
}
