// YouTube links: an embedded YouTube player wrapped so it looks like a <video>
// to the sync code (paused, currentTime, play(), pause() and the same events).
// Everyone streams from YouTube directly; nothing is sent peer to peer.

/** The parts of a media element that playback sync uses. A <video> already fits. */
export interface MediaLike extends EventTarget {
  readonly paused: boolean;
  currentTime: number;
  readonly duration: number;
  readonly readyState: number;
  readonly seeking: boolean;
  playbackRate: number;
  muted: boolean;
  volume: number;
  play(): Promise<void>;
  pause(): void;
}

interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  mute(): void;
  unMute(): void;
  setVolume(v: number): void;
  setPlaybackRate(r: number): void;
  destroy(): void;
}

interface YTNamespace {
  Player: new (
    el: HTMLElement,
    opts: {
      videoId: string;
      width?: string;
      height?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
        onError?: (e: { data: number }) => void;
      };
    },
  ) => YTPlayer;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const STATE = { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3 } as const;

/** Returns the 11 character video id from any common YouTube link, or null. */
export function youtubeId(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else {
      const m = /^\/(?:embed|shorts|live|v)\/([^/?#]+)/.exec(url.pathname);
      id = m ? m[1] : null;
    }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

/** Best effort title lookup; YouTube's oEmbed endpoint allows cross-site reads. */
export async function youtubeTitle(id: string): Promise<string | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`,
      { signal: ctrl.signal },
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: unknown };
    return typeof data.title === 'string' ? data.title.slice(0, 120) : null;
  } catch {
    return null;
  }
}

let apiPromise: Promise<YTNamespace> | null = null;

function loadApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ??= new Promise<YTNamespace>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT) resolve(window.YT);
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => {
      apiPromise = null;
      script.remove();
      reject(new Error("Couldn't load YouTube. Check your internet and try again."));
    };
    document.head.append(script);
  });
  return apiPromise;
}

export const YT_ERRORS: Record<number, string> = {
  2: 'That YouTube link looks broken.',
  5: "YouTube couldn't play this video in the browser.",
  100: 'That YouTube video was removed or is private.',
  101: "The owner of this YouTube video doesn't allow it to play on other sites.",
  150: "The owner of this YouTube video doesn't allow it to play on other sites.",
};

export class YTMedia extends EventTarget implements MediaLike {
  private player: YTPlayer | null = null;
  private ready = false;
  private state = -1;
  private rate = 1;
  private vol = 1;
  private mutedNow = false;
  private lastTime = 0;
  private lastWall = 0;
  private quietSeekUntil = 0;
  private poll: number | null = null;
  private readonly box: HTMLDivElement;
  readonly seeking = false;

  constructor(container: HTMLElement, readonly videoId: string) {
    super();
    this.box = document.createElement('div');
    this.box.className = 'yt-box';
    container.append(this.box);
    loadApi()
      .then((YT) => {
        if (!this.box.isConnected) return;
        const inner = document.createElement('div'); // YouTube swaps this for its iframe
        this.box.append(inner);
        this.player = new YT.Player(inner, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: { playsinline: 1, rel: 0, origin: location.origin },
          events: {
            onReady: () => {
              this.ready = true;
              this.player?.setVolume(Math.round(this.vol * 100));
              if (this.mutedNow) this.player?.mute();
              this.emit('loadedmetadata');
              this.emit('canplay');
            },
            onStateChange: (e) => this.onState(e.data),
            onError: (e) => this.dispatchEvent(new CustomEvent('yterror', { detail: e.data })),
          },
        });
        this.poll = window.setInterval(() => this.watchForSeeks(), 500);
      })
      .catch((err: unknown) => this.dispatchEvent(new CustomEvent('yterror', { detail: err instanceof Error ? err.message : 5 })));
  }

  private emit(type: string): void {
    this.dispatchEvent(new Event(type));
  }

  private get moving(): boolean {
    return this.state === STATE.PLAYING || this.state === STATE.BUFFERING;
  }

  private onState(next: number): void {
    const wasMoving = this.moving;
    this.state = next;
    if (next === STATE.BUFFERING) this.emit('waiting');
    if (next === STATE.PLAYING) this.emit('playing');
    if (!wasMoving && this.moving) this.emit('play');
    if (wasMoving && next === STATE.PAUSED) this.emit('pause');
    if (next === STATE.ENDED) {
      if (wasMoving) this.emit('pause');
      this.emit('ended');
    }
    this.mark();
  }

  private mark(): void {
    this.lastTime = this.currentTime;
    this.lastWall = performance.now();
  }

  /** YouTube has no seek event; a jump in time that playing does not explain is someone scrubbing. */
  private watchForSeeks(): void {
    if (!this.ready) return;
    const now = performance.now();
    const expected = this.lastTime + (this.state === STATE.PLAYING ? ((now - this.lastWall) / 1000) * this.rate : 0);
    const actual = this.currentTime;
    if (now > this.quietSeekUntil && Math.abs(actual - expected) > 1.5) this.emit('seeked');
    this.lastTime = actual;
    this.lastWall = now;
  }

  get paused(): boolean {
    return !this.moving;
  }

  get readyState(): number {
    if (!this.ready) return 0;
    return this.state === STATE.BUFFERING ? 2 : 4;
  }

  get currentTime(): number {
    return this.player && this.ready ? this.player.getCurrentTime() : 0;
  }

  set currentTime(t: number) {
    if (!this.player || !this.ready) return;
    this.player.seekTo(t, true);
    this.quietSeekUntil = performance.now() + 1500;
    this.lastTime = t;
    this.lastWall = performance.now();
    setTimeout(() => this.emit('seeked'), 0);
  }

  get duration(): number {
    const d = this.player && this.ready ? this.player.getDuration() : 0;
    return d > 0 ? d : NaN;
  }

  /** YouTube only supports a few speeds, so the small catch-up speeds are skipped; sync seeks instead. */
  get playbackRate(): number {
    return this.rate;
  }

  set playbackRate(r: number) {
    if (r === this.rate) return;
    this.rate = r;
    if (this.ready && (r === 1 || r === 0.5 || r === 1.5 || r === 2)) this.player?.setPlaybackRate(r);
  }

  get volume(): number {
    return this.vol;
  }

  set volume(v: number) {
    this.vol = Math.min(1, Math.max(0, v));
    if (this.ready) this.player?.setVolume(Math.round(this.vol * 100));
  }

  get muted(): boolean {
    return this.mutedNow;
  }

  set muted(m: boolean) {
    this.mutedNow = m;
    if (!this.ready) return;
    if (m) this.player?.mute();
    else this.player?.unMute();
  }

  /** Resolves once YouTube starts; rejects like a blocked autoplay if it does not start. */
  play(): Promise<void> {
    if (!this.player || !this.ready) return Promise.reject(new DOMException('YouTube is still loading', 'AbortError'));
    if (this.moving) return Promise.resolve();
    this.player.playVideo();
    return new Promise<void>((resolve, reject) => {
      const started = Date.now();
      const check = () => {
        if (this.moving) resolve();
        else if (Date.now() - started > 2500) reject(new DOMException('Playback needs a click first', 'NotAllowedError'));
        else setTimeout(check, 150);
      };
      check();
    });
  }

  pause(): void {
    if (this.ready) this.player?.pauseVideo();
  }

  destroy(): void {
    if (this.poll !== null) clearInterval(this.poll);
    this.poll = null;
    try {
      this.player?.destroy();
    } catch {
      // already gone
    }
    this.player = null;
    this.ready = false;
    this.box.remove();
  }
}
