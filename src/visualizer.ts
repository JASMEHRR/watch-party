// The music visualizer is the real Earthrise (public/earthrise, brought in by tools/originals/bring-in.mjs), running in a
// frame on the big screen. This file is what the room gives it: the song, where it is, and the sound for its bars.
//
// Everything is drawn on each person's own device. The bars follow the sound this device is playing (the movie or
// song, a shared tab, the voices). When the music can't be read (Spotify and YouTube keep their sound to themselves)
// they follow a made-up beat instead.

import type { FreeSong } from './music';

export interface Song {
  id: string;
  title: string;
  artist: string;
  album?: string;
  /** Address of the cover, or empty. */
  cover: string;
  /** Milliseconds, 0 when unknown. */
  duration: number;
}

export interface QueuedSong {
  title: string;
  artist?: string;
  cover?: string;
}

/** What Earthrise asks the room a few times a second (public/earthrise/room.js). */
export interface EarthriseState {
  song: Song | null;
  /** Milliseconds. */
  pos: number;
  playing: boolean;
  queue: QueuedSong[];
  /** This person may play, pause and skip. */
  drives: boolean;
  /** Offer the Connect Spotify button. */
  connect: boolean;
  /** Offer the button that adds a song file. */
  add: boolean;
  /** This person may use the music menu: search, the library, Up next. */
  menu: boolean;
  /** This person runs the visualizer. */
  mine: boolean;
  /** The name of whoever does. */
  who: string;
  /** Their Spotify can be used from here, and whether it covers playlists, liked and recent songs. */
  spotify: boolean;
  library: boolean;
  /** Nobody's Spotify is connected yet, and this person could connect theirs. */
  mayConnect: boolean;
  /** "Playing on ..." under the clock. */
  device: string;
  /** Pixels at the top and bottom that the room's own bars cover. */
  top: number;
  bottom: number;
  /** The top without the camera box, and how far that box reaches in from the right. */
  bar: number;
  side: number;
  /** What to say while nothing plays. Words between stars are set large. */
  idle: string;
  calm: boolean;
}

export interface EarthriseHost {
  state(): EarthriseState;
  /** Fills the 60 bar heights (0 to 1) and returns the bass. */
  bars(into: Float32Array): number;
  control(action: 'play' | 'pause' | 'next' | 'prev'): void;
  /** A song in Up next was picked. */
  pick(index: number): void;
  connect(): void;
  /** Add a song. */
  music(): void;
  /** One request to the Spotify of whoever runs it (music.ts says which ones are allowed). */
  api(method: string, path: string, body?: unknown): Promise<{ ok: boolean; status: number; why: string; json(): Promise<unknown> }>;
  /** Free songs and YouTube videos for the music menu. No words: this week's most played free songs. */
  find(words: string): Promise<{ songs: FreeSong[]; tube: { link: string; title: string; sub: string; thumb: string }[]; error: string }>;
  /** Play a free song for everyone, or put it in Up next. */
  free(id: string, later: boolean): void;
  tube(link: string): void;
  /** The mouse moved over it, so the room's own buttons should show. */
  poke(): void;
}

export interface EarHooks {
  /** The room's audio engine, once someone has clicked. */
  audio(): AudioContext | null;
  /** Streams with music in them: the movie's own sound and shared tabs. */
  music(): MediaStream[];
  /** Streams with voices in them. */
  voices(): MediaStream[];
  /** Where the song is, in ms. */
  position(): number;
  /** Playing, but its sound can't be read here. */
  silent(): boolean;
}

const TAU = Math.PI * 2;
const HALF = 60;
const BPM = 112; // the made-up beat
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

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

/** Turns the room's sound into Earthrise's bars. */
export class Ear {
  private readonly musicIn = new Listener();
  private readonly voiceIn = new Listener();
  private readonly voice = new Float32Array(HALF);
  private readonly phase = Array.from({ length: HALF }, () => [Math.random() * TAU, Math.random() * TAU, 0.7 + Math.random() * 0.6]);
  private syncAt = 0;
  /** What moves the bars right now (also read by the tests). */
  from: BarsFrom = 'still';

  constructor(private readonly hooks: EarHooks) {}

  stop(): void {
    this.musicIn.stop();
    this.voiceIn.stop();
    this.syncAt = 0;
    this.from = 'still';
  }

  bars(into: Float32Array): number {
    const t = performance.now();
    if (t - this.syncAt > 700) {
      this.syncAt = t;
      this.musicIn.sync(this.hooks.audio(), this.hooks.music());
      this.voiceIn.sync(this.hooks.audio(), this.hooks.voices());
    }
    let bass = this.musicIn.read(into, t);
    const v = this.voiceIn.read(this.voice, t);
    if (bass !== null && t - this.musicIn.heardAt < 1500) {
      this.from = 'music';
    } else if (this.hooks.silent()) {
      // Playing, but its sound can't be read here: a steady made-up beat.
      const beats = this.hooks.position() / (60000 / BPM);
      const kick = Math.exp(-(beats % 1) * 7);
      const snare = beats % 2 >= 1 ? Math.exp(-((beats % 2) - 1) * 9) : 0;
      for (let k = 0; k < HALF; k++) {
        const p = this.phase[k];
        let x = (0.2 + 0.16 * Math.sin(t * 0.004 * p[2] + p[0]) + 0.1 * Math.sin(t * 0.0093 * p[2] + p[1])) * (1 - (k / HALF) * 0.45);
        if (k < 10) x += kick * 0.55 * (1 - k / 10);
        if (k > 16 && k < 42) x += snare * 0.22;
        into[k] = clamp(x, 0, 1);
      }
      bass = kick * 0.85;
      this.from = 'beat';
    } else {
      for (let k = 0; k < HALF; k++) into[k] = 0.08 + 0.06 * Math.sin(t * 0.0016 + k * 0.45) + 0.03 * Math.sin(t * 0.0029 - k * 0.9);
      bass = 0;
      this.from = 'still';
    }
    if (v !== null && t - this.voiceIn.heardAt < 600) {
      for (let k = 0; k < HALF; k++) into[k] = Math.max(into[k], this.voice[k] * 0.85);
      if (this.from === 'still') this.from = 'voices';
    }
    return bass;
  }
}

/** The cover picture inside a song file (ID3v2 in an MP3), or null. Only the start of the file is read. */
export async function coverInFile(file: Blob): Promise<Blob | null> {
  const head = new DataView(await file.slice(0, 10).arrayBuffer());
  if (head.byteLength < 10 || head.getUint8(0) !== 0x49 || head.getUint8(1) !== 0x44 || head.getUint8(2) !== 0x33) return null;
  const version = head.getUint8(3);
  const synchsafe = (d: DataView, o: number) => ((d.getUint8(o) & 127) << 21) | ((d.getUint8(o + 1) & 127) << 14) | ((d.getUint8(o + 2) & 127) << 7) | (d.getUint8(o + 3) & 127);
  const size = Math.min(synchsafe(head, 6), 12_000_000);
  if (version < 3 || size < 20) return null;
  const d = new DataView(await file.slice(10, 10 + size).arrayBuffer());
  let at = 0;
  if (head.getUint8(5) & 0x40) at = version === 4 ? synchsafe(d, 0) : d.getUint32(0) + 4; // an extended header
  while (at + 10 < d.byteLength) {
    const id = String.fromCharCode(d.getUint8(at), d.getUint8(at + 1), d.getUint8(at + 2), d.getUint8(at + 3));
    const len = version === 4 ? synchsafe(d, at + 4) : d.getUint32(at + 4);
    if (!/^[A-Z0-9]{4}$/.test(id) || len <= 0 || at + 10 + len > d.byteLength) return null;
    if (id === 'APIC') {
      const start = at + 10;
      const wide = d.getUint8(start) === 1 || d.getUint8(start) === 2; // the description is in 16-bit letters
      let p = start + 1;
      let mime = '';
      while (p < start + len && d.getUint8(p)) mime += String.fromCharCode(d.getUint8(p++));
      p += 2; // the end of the type, then what kind of picture it is
      if (wide) {
        while (p + 1 < start + len && (d.getUint8(p) || d.getUint8(p + 1))) p += 2;
        p += 2;
      } else {
        while (p < start + len && d.getUint8(p)) p++;
        p++;
      }
      if (!/^image\/(jpe?g|png|webp)$/i.test(mime) || p >= start + len) return null;
      return new Blob([d.buffer.slice(p, start + len)], { type: mime });
    }
    at += 10 + len;
  }
  return null;
}
