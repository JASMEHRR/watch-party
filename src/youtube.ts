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
  getVideoLoadedFraction(): number;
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

const apiPromises = new WeakMap<Window, Promise<YTNamespace>>();

/** Loads YouTube's player script into a window: the page itself, or a pop-out window. */
function loadApi(win: Window = window): Promise<YTNamespace> {
  if (win.YT?.Player) return Promise.resolve(win.YT);
  let promise = apiPromises.get(win);
  if (!promise) {
    promise = new Promise<YTNamespace>((resolve, reject) => {
      const previous = win.onYouTubeIframeAPIReady;
      win.onYouTubeIframeAPIReady = () => {
        previous?.();
        if (win.YT) resolve(win.YT);
      };
      const script = win.document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.onerror = () => {
        apiPromises.delete(win);
        script.remove();
        reject(new Error("Couldn't load YouTube. Check your internet and try again."));
      };
      win.document.head.append(script);
    });
    apiPromises.set(win, promise);
  }
  return promise;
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
  private box: HTMLDivElement;
  private build = 0;
  lastError: number | null = null;
  readonly seeking = false;

  constructor(
    private container: HTMLElement,
    readonly videoId: string,
  ) {
    super();
    this.box = this.makeBox();
    this.start(0, false);
  }

  private makeBox(): HTMLDivElement {
    const box = this.container.ownerDocument.createElement('div');
    box.className = 'yt-box';
    this.container.append(box);
    return box;
  }

  /** Creates the YouTube player in whatever window the container is in, from a time, playing or not. */
  private start(at: number, playing: boolean): void {
    const build = ++this.build;
    const doc = this.container.ownerDocument;
    if ((doc.defaultView ?? window) === window) {
      const inner = doc.createElement('div'); // YouTube swaps this for its iframe
      this.box.append(inner);
      this.createPlayer(window, inner, build, at, playing);
      return;
    }
    // In a pop-out window YouTube refuses to play (error 153: the window has no web address to
    // vouch for it), so the player goes inside a small page from this site.
    const frame = doc.createElement('iframe');
    frame.className = 'yt-frame';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.src = new URL('yt-host.html', document.baseURI).href;
    frame.addEventListener(
      'load',
      () => {
        const win = frame.contentWindow;
        const el = frame.contentDocument?.getElementById('player');
        if (build === this.build && win && el) this.createPlayer(win, el, build, at, playing);
      },
      { once: true },
    );
    this.box.append(frame);
  }

  private createPlayer(win: Window, el: HTMLElement, build: number, at: number, playing: boolean): void {
    loadApi(win)
      .then((YT) => {
        if (build !== this.build || !this.box.isConnected) return;
        this.player = new YT.Player(el, {
          videoId: this.videoId,
          width: '100%',
          height: '100%',
          playerVars: { playsinline: 1, rel: 0, origin: location.origin, ...(at > 1 ? { start: Math.floor(at) } : {}) },
          events: {
            onReady: () => {
              if (build !== this.build) return;
              this.ready = true;
              this.player?.setVolume(Math.round(this.vol * 100));
              if (this.mutedNow) this.player?.mute();
              if (this.rate !== 1) this.player?.setPlaybackRate(this.rate);
              if (at > 1) {
                this.quietSeekUntil = performance.now() + 2500;
                this.player?.seekTo(at, true);
              }
              if (playing) this.player?.playVideo();
              this.mark();
              this.emit('loadedmetadata');
              this.emit('canplay');
            },
            onStateChange: (e) => {
              if (build === this.build) this.onState(e.data);
            },
            onError: (e) => {
              if (build !== this.build) return;
              this.lastError = e.data;
              this.dispatchEvent(new CustomEvent('yterror', { detail: e.data }));
            },
          },
        });
        if (this.poll === null) this.poll = window.setInterval(() => this.watchForSeeks(), 500);
      })
      .catch((err: unknown) => this.dispatchEvent(new CustomEvent('yterror', { detail: err instanceof Error ? err.message : 5 })));
  }

  /** Where the video is and whether it plays, to carry over when the player moves. */
  snapshot(): { at: number; playing: boolean } {
    return { at: this.currentTime, playing: this.moving };
  }

  /**
   * Moving an iframe to another window reloads it and cuts YouTube's link to this page,
   * so the player is rebuilt wherever its container now is (the pop-out window or back here).
   */
  rebuild(snap: { at: number; playing: boolean }): void {
    this.teardown();
    this.box.remove();
    this.box = this.makeBox();
    this.quietSeekUntil = performance.now() + 4000;
    this.start(snap.at, snap.playing);
  }

  private teardown(): void {
    try {
      this.player?.destroy();
    } catch {
      // the iframe is already gone
    }
    this.player = null;
    this.ready = false;
    this.state = -1;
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

  /** How much of the video YouTube has loaded so far, 0 to 1. YouTube decides this; it can't be saved ahead. */
  get loadedFraction(): number {
    return this.player && this.ready ? this.player.getVideoLoadedFraction() || 0 : 0;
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
    this.build++;
    this.teardown();
    this.box.remove();
  }
}
