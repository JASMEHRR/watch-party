// Small things the board games share: finding elements, soft sounds with a switch, and saving.
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

let audio: AudioContext | null = null;
let soundOn = localStorage.getItem('games-sound') !== 'off';
/** A short soft knock. Deep for something heavy, bright for something small. A high ring makes it sound like metal. */
export function knock(volume = 0.4, pitch = 1400, long = 0.05, ring = 2.2): void {
  if (!soundOn) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
    const buf = audio.createBuffer(1, Math.round(audio.sampleRate * long), audio.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 4;
    const src = audio.createBufferSource();
    src.buffer = buf;
    const wood = audio.createBiquadFilter();
    wood.type = 'bandpass';
    wood.frequency.value = pitch;
    wood.Q.value = ring;
    const gain = audio.createGain();
    gain.gain.value = Math.min(1, volume) * 1.6 * Math.sqrt(ring / 2.2); // a narrow sound is a quieter one
    src.connect(wood).connect(gain).connect(audio.destination);
    src.start();
  } catch {
    // No sound device: play on silently.
  }
}
/** A coin that meets something hard: a dull knock below, and three short metal rings on top. */
export function clink(volume: number, size = 1): void {
  knock(volume, 330 * size, 0.08, 1);
  knock(volume * 0.8, 2350 * size, 0.26, 24);
  knock(volume * 0.6, 3870 * size, 0.22, 28);
  knock(volume * 0.35, 6120 * size, 0.15, 28);
}
export const good = () => {
  knock(0.4, 1500, 0.06);
  window.setTimeout(() => knock(0.45, 2300, 0.08), 90);
};
export const bad = () => knock(0.5, 260, 0.14);
export const isSoundOn = () => soundOn;
/** Wires the sound button on the bar. */
export function soundButton(changed?: () => void): void {
  const b = $('sound');
  b.setAttribute('aria-pressed', String(soundOn));
  b.addEventListener('click', () => {
    soundOn = !soundOn;
    localStorage.setItem('games-sound', soundOn ? 'on' : 'off');
    b.setAttribute('aria-pressed', String(soundOn));
    changed?.();
  });
}

export const newSeed = () => (Math.random() * 2 ** 31) | 0;

export function load<T>(key: string, or: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? or;
  } catch {
    return or;
  }
}
export function save(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // Storage is full or blocked: it lasts as long as this page.
  }
}
