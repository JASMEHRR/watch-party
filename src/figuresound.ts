// Sounds for the hand figure, made in the browser (Web Audio), so there are no sound files to download or license.
// No sustained ringing tone: every style is built from air and short hits, so nothing sounds like a bell or an alarm.
// They play on this device only: the call hears your microphone, not these.
import type { FigureSounds } from './handfigure';

/** swoosh: airy whoosh that swirls with the spin, a short "shing" on shape change.
 *  hum: a low soft energy hum that rises with the spin, a deep "thoom" on shape change.
 *  sparkle: tiny glinting grains that come faster as it spins, a soft swell on shape change. */
export type FigureSoundStyle = 'swoosh' | 'hum' | 'sparkle';
export const FIGURE_SOUND_STYLES: Array<{ id: FigureSoundStyle; name: string }> = [
  { id: 'swoosh', name: 'Swoosh' },
  { id: 'hum', name: 'Hum' },
  { id: 'sparkle', name: 'Sparkle' },
];
export const isFigureSoundStyle = (v: unknown): v is FigureSoundStyle => FIGURE_SOUND_STYLES.some((s) => s.id === v);

export class FigureSound implements FigureSounds {
  private readonly ctx: BaseAudioContext;
  private readonly out: GainNode;
  private readonly verb: ConvolverNode;
  private readonly noise: AudioBuffer;
  // The spin whoosh: looped noise, band-passed, panned round as the figure turns, pulsing once per half turn.
  private readonly airBand: BiquadFilterNode;
  private readonly airPan: StereoPannerNode;
  private readonly airGain: GainNode;
  private readonly airPulse: OscillatorNode;
  private readonly airPulseDepth: GainNode;
  // The hum (hum style only).
  private readonly humOsc: OscillatorNode[] = [];
  private readonly humGain: GainNode;
  private angle = 0;
  private lastMotion = 0;
  private lastShape = 0;
  private lastFlick = 0;
  private present = false;
  style: FigureSoundStyle;

  /** Call from a click or key press: browsers only start sound after one. `context` is for rendering a demo offline. */
  constructor(style: FigureSoundStyle = 'swoosh', volume = 0.8, context?: BaseAudioContext) {
    this.style = style;
    this.ctx = context ?? new AudioContext({ latencyHint: 'interactive' });
    const ctx = this.ctx;
    const squash = ctx.createDynamicsCompressor();
    squash.threshold.value = -18;
    squash.ratio.value = 3;
    squash.connect(ctx.destination);
    this.out = ctx.createGain();
    this.out.gain.value = volume;
    this.out.connect(squash);
    // The afterglow: a soft made-up room, so sounds fade out instead of stopping dead.
    this.verb = ctx.createConvolver();
    this.verb.buffer = this.room(3);
    const wet = ctx.createGain();
    wet.gain.value = 0.4;
    this.verb.connect(wet).connect(this.out);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const air = ctx.createBufferSource();
    air.buffer = this.noise;
    air.loop = true;
    this.airBand = ctx.createBiquadFilter();
    this.airBand.type = 'bandpass';
    this.airBand.frequency.value = 500;
    this.airBand.Q.value = 1.2;
    this.airPan = ctx.createStereoPanner();
    const pulse = ctx.createGain();
    pulse.gain.value = 0.7;
    this.airPulse = ctx.createOscillator();
    this.airPulse.frequency.value = 0.5;
    this.airPulseDepth = ctx.createGain();
    this.airPulseDepth.gain.value = 0;
    this.airPulse.connect(this.airPulseDepth).connect(pulse.gain);
    this.airPulse.start();
    this.airGain = ctx.createGain();
    this.airGain.gain.value = 0;
    air.connect(this.airBand).connect(pulse).connect(this.airPan).connect(this.airGain);
    this.airGain.connect(this.out);
    this.airGain.connect(this.verb);
    air.start();

    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0;
    const humLow = ctx.createBiquadFilter();
    humLow.type = 'lowpass';
    humLow.frequency.value = 260;
    humLow.connect(this.humGain);
    this.humGain.connect(this.out);
    for (const [type, mult, level] of [
      ['sine', 1, 1],
      ['triangle', 2, 0.35],
      ['sine', 1.004, 0.6],
    ] as Array<[OscillatorType, number, number]>) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = 55 * mult;
      const g = ctx.createGain();
      g.gain.value = level;
      o.connect(g).connect(humLow);
      o.start();
      this.humOsc.push(o);
    }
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
    this.sweep(t, 300, 2400, 0.55, 0.16);
    if (this.style === 'hum') this.humGain.gain.setTargetAtTime(0.05, t, 0.4);
    if (this.style === 'sparkle') for (let i = 0; i < 5; i++) this.glint(t + 0.15 + i * 0.07, 0.03);
  }

  shape(n: number): void {
    const t = this.ctx.currentTime;
    if (t - this.lastShape < 0.12) return;
    this.lastShape = t;
    if (this.style === 'swoosh') this.shing(t, 0.22, 1 + (n - 2.5) * 0.04);
    else if (this.style === 'hum') {
      this.thoom(t, 0.5);
      this.shing(t, 0.06, 1);
    } else {
      this.swell(t, 0.12);
      for (let i = 0; i < 10; i++) this.glint(t + 0.22 + Math.random() * 0.25, 0.035);
    }
  }

  flick(speed: number): void {
    const t = this.ctx.currentTime;
    if (t - this.lastFlick < 0.2) return;
    this.lastFlick = t;
    this.sweep(t, 500, 3200 + speed * 300, 0.3, 0.12 + 0.2 * Math.min(1, speed / 6));
  }

  motion(spin: number, scale: number, grow: number): void {
    if (!this.present) return;
    const t = this.ctx.currentTime;
    const dt = this.lastMotion ? Math.min(0.2, t - this.lastMotion) : 0;
    this.lastMotion = t;
    const speed = Math.abs(spin);
    this.angle += spin * dt;
    // Air: quiet while still, swelling and swirling side to side as it spins. Bigger figures sound lower.
    const low = 1 / Math.sqrt(scale);
    this.airBand.frequency.setTargetAtTime((380 + speed * 220) * low, t, 0.1);
    this.airPan.pan.setTargetAtTime(Math.sin(this.angle) * Math.min(0.8, speed * 0.15), t, 0.05);
    this.airPulse.frequency.setTargetAtTime(Math.max(0.3, speed / Math.PI), t, 0.1);
    this.airPulseDepth.gain.setTargetAtTime(Math.min(0.5, speed * 0.06), t, 0.1);
    const air = this.style === 'sparkle' ? 0.04 : 0.11;
    this.airGain.gain.setTargetAtTime(Math.min(air * 3, Math.max(0, speed - 0.7) * air * 0.35 + (grow ? air * 0.3 : 0)), t, 0.12);
    if (this.style === 'hum') {
      const f = (50 + speed * 5) * low;
      this.humOsc.forEach((o, i) => o.frequency.setTargetAtTime(f * [1, 2, 1.004][i], t, 0.15));
      this.humGain.gain.setTargetAtTime(Math.min(0.12, 0.045 + speed * 0.008), t, 0.15);
    }
    if (this.style === 'sparkle' && dt > 0 && Math.random() < dt * (1.5 + speed * 3)) this.glint(t, 0.02 + Math.min(0.02, speed * 0.003));
  }

  leave(): void {
    const t = this.ctx.currentTime;
    if (this.present) this.sweep(t, 1800, 250, 0.6, 0.1);
    this.present = false;
    this.lastMotion = 0;
    this.airGain.gain.setTargetAtTime(0, t, 0.2);
    this.humGain.gain.setTargetAtTime(0, t, 0.35);
  }

  // ---------- Building blocks ----------
  /** A whoosh: noise through a band that slides from one pitch to another. */
  private sweep(t: number, from: number, to: number, dur: number, level: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.4;
    band.frequency.setValueAtTime(from, t);
    band.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + dur * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(band).connect(g);
    g.connect(this.out);
    g.connect(this.verb);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  /** A blade "shing": a bright noise burst, rising fast, with a faint metallic sheen, gone in a third of a second. */
  private shing(t: number, level: number, pitch: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const high = this.ctx.createBiquadFilter();
    high.type = 'highpass';
    high.frequency.value = 2500;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 3;
    band.frequency.setValueAtTime(3200 * pitch, t);
    band.frequency.exponentialRampToValueAtTime(8500 * pitch, t + 0.12);
    const sheen = this.ctx.createDelay(0.01);
    sheen.delayTime.value = 1 / (3600 * pitch);
    const fb = this.ctx.createGain();
    fb.gain.value = 0.3;
    sheen.connect(fb).connect(sheen);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    src.connect(high).connect(band).connect(sheen);
    band.connect(g);
    sheen.connect(g);
    g.connect(this.out);
    g.connect(this.verb);
    src.start(t, Math.random());
    src.stop(t + 0.4);
  }

  /** A deep soft "thoom": a low sine dropping in pitch. */
  private thoom(t: number, level: number): void {
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.45);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    o.connect(g);
    g.connect(this.out);
    g.connect(this.verb);
    o.start(t);
    o.stop(t + 0.65);
  }

  /** A swell that builds and cuts, like a sound played backwards. */
  private swell(t: number, level: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 0.9;
    band.frequency.setValueAtTime(900, t);
    band.frequency.exponentialRampToValueAtTime(5000, t + 0.25);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.24);
    g.gain.linearRampToValueAtTime(0, t + 0.27);
    src.connect(band).connect(g);
    g.connect(this.out);
    g.connect(this.verb);
    src.start(t, Math.random());
    src.stop(t + 0.3);
  }

  /** One tiny glint: a very short, high tick of noise (not a tone, so the echo cannot stretch it into a whistle). */
  private glint(t: number, level: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 4000 + Math.random() * 4000;
    band.Q.value = 2.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level * 4, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    const send = this.ctx.createGain();
    send.gain.value = 0.3;
    src.connect(band).connect(g).connect(pan);
    pan.connect(this.out);
    pan.connect(send).connect(this.verb);
    src.start(t, Math.random());
    src.stop(t + 0.05);
  }

  /** The echo tail: stereo noise, darkening and fading over `seconds`. */
  private room(seconds: number): AudioBuffer {
    const rate = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(2, Math.round(rate * seconds), rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        const k = i / d.length;
        last += (Math.random() * 2 - 1 - last) * (1 - 0.8 * k);
        d[i] = last * Math.pow(1 - k, 2.5);
      }
    }
    return buf;
  }
}
