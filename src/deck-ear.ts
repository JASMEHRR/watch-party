// Soft sounds that move from ear to ear, made here with Web Audio (no files). One person picks them, the other hears
// them. The level is capped low, every sound fades in, and silence() cuts everything at once.
export const SOUNDS = ['breath', 'taps', 'brush', 'heart', 'rain', 'creak', 'chain', 'crackle', 'snap'] as const;
export const PATHS = ['left', 'right', 'sway', 'circle', 'near', 'away'] as const;
export type Sound = (typeof SOUNDS)[number];
export type Path = (typeof PATHS)[number];
const CAP = 0.22;
let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let pan: StereoPannerNode | null = null;
let far: GainNode | null = null;
let stopSound: (() => void) | null = null;
let mover = 0;
let noise: AudioBuffer | null = null;

function ready(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext();
    out = ctx.createGain();
    out.gain.value = 0;
    pan = ctx.createStereoPanner();
    far = ctx.createGain();
    far.connect(pan).connect(out);
    const cap = ctx.createDynamicsCompressor();
    cap.threshold.value = -24;
    cap.ratio.value = 12;
    out.connect(cap).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  return ctx;
}
/** A burst or a bed of filtered noise. */
function hiss(c: AudioContext, type: BiquadFilterType, hz: number, q: number, level: number, at: number, long: number, attack = 0.005): AudioBufferSourceNode {
  const s = c.createBufferSource();
  s.buffer = noise;
  s.loop = true;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = hz;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(level, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + long);
  s.connect(f).connect(g).connect(far!);
  s.start(at, Math.random());
  s.stop(at + long + 0.05);
  return s;
}
/** Each sound as one beat, how often it comes, and what it plays. */
const BEATS: Record<Sound, [number, (c: AudioContext, t: number) => void]> = {
  breath: [3.8, (c, t) => (hiss(c, 'bandpass', 900, 0.7, 0.5, t, 1.5, 0.7), hiss(c, 'bandpass', 600, 0.7, 0.6, t + 1.8, 1.8, 0.4))],
  taps: [0.62, (c, t) => void hiss(c, 'bandpass', 1500 + Math.random() * 500, 5, 1.4, t + Math.random() * 0.08, 0.06)],
  brush: [1.5, (c, t) => void hiss(c, 'highpass', 3200, 0.5, 0.35, t, 1.3, 0.5)],
  heart: [1.05, (c, t) => (hiss(c, 'lowpass', 75, 3, 5, t, 0.18, 0.02), hiss(c, 'lowpass', 62, 3, 3.5, t + 0.28, 0.2, 0.02))],
  rain: [0.11, (c, t) => void hiss(c, 'highpass', 2200 + Math.random() * 2600, 0.8, 0.25, t + Math.random() * 0.1, 0.09)],
  creak: [2.6, (c, t) => { for (let i = 0; i < 9; i++) hiss(c, 'bandpass', 420 + i * 26, 14, 1.1, t + i * 0.07 + Math.random() * 0.03, 0.05); }],
  chain: [2.4, (c, t) => { for (let i = 0; i < 6; i++) hiss(c, 'bandpass', 2600 + Math.random() * 3200, 30, 1.6, t + i * 0.09 + Math.random() * 0.05, 0.16); }],
  crackle: [0.3, (c, t) => { if (Math.random() < 0.7) hiss(c, 'highpass', 2600, 1, 0.9, t + Math.random() * 0.25, 0.02); }],
  snap: [0, (c, t) => void hiss(c, 'bandpass', 2300, 2.4, 2.6, t, 0.07)],
};
export const isSound = (v: unknown): v is Sound => SOUNDS.includes(v as Sound);
export const isPath = (v: unknown): v is Path => PATHS.includes(v as Path);

export function silence(): void {
  stopSound?.();
  stopSound = null;
  window.clearInterval(mover);
  if (ctx && out) {
    out.gain.cancelScheduledValues(ctx.currentTime);
    out.gain.setValueAtTime(0, ctx.currentTime);
  }
}
/** level is 0 to 1, of a low cap. */
export function play(sound: Sound, path: Path, level: number): void {
  silence();
  const c = ready();
  const [every, beat] = BEATS[sound];
  out!.gain.setValueAtTime(0.0001, c.currentTime);
  out!.gain.exponentialRampToValueAtTime(Math.max(0.002, Math.min(1, level) * CAP), c.currentTime + (every ? 0.9 : 0.01));
  const from = performance.now();
  const move = () => {
    const s = (performance.now() - from) / 1000;
    const x = path === 'left' ? -0.95 : path === 'right' ? 0.95 : path === 'sway' ? Math.sin(s * 0.9) * 0.95 : path === 'circle' ? Math.sin(s * 0.7) : 0;
    const near = path === 'circle' ? 0.7 + 0.3 * Math.cos(s * 0.7) : path === 'near' ? 1.3 : path === 'away' ? Math.max(0.05, 1 - s / 14) : 1;
    pan!.pan.setTargetAtTime(x, c.currentTime, 0.05);
    far!.gain.setTargetAtTime(near, c.currentTime, 0.08);
  };
  move();
  mover = window.setInterval(move, 50);
  let at = c.currentTime + 0.05;
  beat(c, at);
  if (!every) return;
  const t = window.setInterval(() => {
    while (at + every < c.currentTime + 0.6) beat(c, (at = Math.max(c.currentTime, at + every)));
  }, 100);
  stopSound = () => window.clearInterval(t);
}
export const playing = (): boolean => !!stopSound;
/** A short recorded voice, moved between the ears like the other sounds. */
export async function playVoice(bytes: ArrayBuffer, path: Path, level: number): Promise<void> {
  const c = ready();
  const clip = await c.decodeAudioData(bytes);
  play('snap', path, 0.0001); // sets the way it moves
  out!.gain.cancelScheduledValues(c.currentTime);
  out!.gain.setValueAtTime(Math.min(1, level) * 0.9, c.currentTime);
  const s = c.createBufferSource();
  s.buffer = clip;
  s.connect(far!);
  s.start();
  stopSound = () => s.stop();
}
