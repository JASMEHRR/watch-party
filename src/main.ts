import { Party, type Playback, type Profile } from './party';
import { getLocalMedia, setTrackEnabled } from './call';
import {
  CHUNK_SIZE,
  FileSource,
  LinkSource,
  SourceError,
  fingerprint,
  formatBytes,
  type ByteSource,
  type MovieMeta,
} from './sources';
import { ChunkStore, Downloader, type Holder } from './transfer';

// ---------- DOM ----------
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};

const lobby = $('lobby');
const lobbyForm = $<HTMLFormElement>('lobby-form');
const nameInput = $<HTMLInputElement>('name-input');
const camCheck = $<HTMLInputElement>('cam-check');
const micCheck = $<HTMLInputElement>('mic-check');
const lobbyBtn = $<HTMLButtonElement>('lobby-btn');
const app = $('app');
const statusEl = $('status');
const stage = $('stage');
const player = $<HTMLVideoElement>('player');
const empty = $('empty');
const addCard = $('add-card');
const addTitle = $('add-title');
const addLead = $('add-lead');
const addOptions = addCard.querySelector<HTMLElement>('.add-options')!;
const waitingNote = $('waiting-note');
const fileInput = $<HTMLInputElement>('file-input');
const fileInput2 = $<HTMLInputElement>('file-input-2');
const linkForm = $<HTMLFormElement>('link-form');
const linkInput = $<HTMLInputElement>('link-input');
const tapOverlay = $('tap-overlay');
const bufferingEl = $('buffering');
const moviebar = $('moviebar');
const movieName = $('movie-name');
const movieSub = $('movie-sub');
const progressFill = $('progress-fill');
const viewerControls = $('viewer-controls');
const muteMovieBtn = $<HTMLButtonElement>('mute-movie-btn');
const volume = $<HTMLInputElement>('volume');
const addDeviceBtn = $('add-device-btn');
const changeMovieBtn = $<HTMLButtonElement>('change-movie-btn');
const peopleCount = $('people-count');
const micBtn = $<HTMLButtonElement>('mic-btn');
const camBtn = $<HTMLButtonElement>('cam-btn');
const hostBanner = $('host-banner');
const tilesEl = $('tiles');
const mediaNote = $('media-note');
const messagesEl = $('messages');
const chatForm = $<HTMLFormElement>('chat-form');
const chatInput = $<HTMLInputElement>('chat-input');
const toastsEl = $('toasts');

const ICONS = {
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  micOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 10V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 5 2.2M5 11a7 7 0 0 0 11.6 5.3M19 11a7 7 0 0 1-.6 2.8M12 18v3M3 3l18 18"/></svg>',
  cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/></svg>',
  camOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 16v1a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h1M10 6h5a1 1 0 0 1 1 1v3l5-3v10M3 3l18 18"/></svg>',
  speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7" stroke-linecap="round"/></svg>',
  speakerOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>',
};

// ---------- Small helpers ----------
function toast(text: string, kind: 'info' | 'error' | 'ok' = 'info', ms = 6000): void {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = text;
  toastsEl.append(el);
  window.setTimeout(() => el.remove(), kind === 'error' ? ms + 4000 : ms);
}

function errorText(err: unknown): string {
  if (err instanceof SourceError) return err.message;
  if (err instanceof Error) return err.message;
  return String(err);
}

function newRoomId(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

function roomFromHash(): string | null {
  const id = new URLSearchParams(location.hash.slice(1)).get('room');
  return id && /^[a-z0-9]{8,40}$/.test(id) ? id : null;
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec % 60);
  const m = Math.floor(sec / 60) % 60;
  const h = Math.floor(sec / 3600);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

function toArrayBuffer(data: unknown): ArrayBuffer {
  if (data instanceof ArrayBuffer) return data;
  if (ArrayBuffer.isView(data)) {
    return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  }
  throw new Error('Unexpected piece data');
}

// ---------- State ----------
let party: Party;
let myName = '';
let localStream: MediaStream | null = null;
let camOn = true;
let micOn = true;
let localSource: ByteSource | null = null;
let localSourceId: string | null = null;
let store: ChunkStore | null = null;
let downloader: Downloader | null = null;
let movieQueue: Promise<void> = Promise.resolve();
let clockOffset = 0;
let waiting = false;
let busy = false;
let swReady: Promise<boolean> = Promise.resolve(false);
const remoteStreams = new Map<string, MediaStream>(); // userId -> stream
const nameCache = new Map<string, string>();
const announced = new Set<string>();
const servedLog: Array<[number, number]> = [];

function nameOf(userId: string): string {
  if (userId === party.selfId) return myName;
  const n = party.profiles.get(userId)?.name ?? nameCache.get(userId);
  return n || 'Someone';
}

function servedRate(): number {
  const now = performance.now();
  while (servedLog.length && now - servedLog[0][0] > 5000) servedLog.shift();
  return servedLog.reduce((n, [, b]) => n + b, 0) / 5;
}

// ---------- Lobby ----------
function initLobby(): void {
  const room = roomFromHash();
  nameInput.value = localStorage.getItem('wp-name') ?? '';
  if (room) {
    $('lobby-title').textContent = 'You are invited to a watch party';
    $('lobby-lead').textContent = 'Enter your name to join. Use headphones so the movie sound does not echo into your mic.';
    lobbyBtn.textContent = 'Join the room';
  }
  lobby.hidden = false;
  if (!nameInput.value) nameInput.focus();

  lobbyForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = nameInput.value.trim().slice(0, 24);
    if (!name) return;
    localStorage.setItem('wp-name', name);
    let roomId = roomFromHash();
    if (!roomId) {
      roomId = newRoomId();
      history.replaceState(null, '', `#room=${roomId}`);
      sessionStorage.setItem(`wp-created-${roomId}`, '1');
    }
    lobbyBtn.disabled = true;
    lobbyBtn.textContent = 'Joining…';
    enterRoom(roomId, name, camCheck.checked, micCheck.checked).catch((err) => {
      toast(`Couldn't join: ${errorText(err)}`, 'error');
      lobbyBtn.disabled = false;
      lobbyBtn.textContent = 'Try again';
      lobby.hidden = false;
      app.hidden = true;
    });
  });
}

// ---------- Service worker (streams partly downloaded movies) ----------
async function registerServiceWorker(): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  try {
    await navigator.serviceWorker.register('./sw.js', { scope: './' });
  } catch {
    return false;
  }
  if (navigator.serviceWorker.controller) return true;
  return new Promise<boolean>((resolve) => {
    const timer = window.setTimeout(() => resolve(!!navigator.serviceWorker.controller), 5000);
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      () => {
        clearTimeout(timer);
        resolve(true);
      },
      { once: true },
    );
  });
}

function listenToServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
    const port = event.ports[0];
    const msg = event.data as { type?: string; movieId?: string; offset?: number; length?: number };
    if (!port || !msg?.type) return;
    const m = party?.movie.get();
    const active = m && downloader && downloader.store.meta.id === msg.movieId && m.id === msg.movieId ? downloader : null;

    if (msg.type === 'meta') {
      if (!active || !m) port.postMessage({ error: 'This movie is not loaded on this page' });
      else port.postMessage({ size: m.size, mime: m.mime, chunkSize: m.chunkSize });
      return;
    }
    if (msg.type === 'read') {
      const { offset, length } = msg;
      if (
        !active ||
        !m ||
        !Number.isInteger(offset) ||
        !Number.isInteger(length) ||
        offset! < 0 ||
        length! <= 0 ||
        offset! + length! > m.size
      ) {
        port.postMessage({ error: 'Bad read' });
        return;
      }
      active
        .readRange(offset!, length!)
        .then((data) => port.postMessage({ data }, [data]))
        .catch((err) => port.postMessage({ error: errorText(err) }));
    }
  });
}

// ---------- Room ----------
async function enterRoom(roomId: string, name: string, wantCam: boolean, wantMic: boolean): Promise<void> {
  myName = name;
  lobby.hidden = true;
  app.hidden = false;
  statusEl.textContent = 'Connecting…';
  listenToServiceWorker();
  swReady = registerServiceWorker();

  if (wantCam || wantMic) {
    const media = await getLocalMedia();
    localStream = media.stream;
    if (media.note) {
      mediaNote.textContent = media.note;
      mediaNote.hidden = false;
    }
  }
  camOn = wantCam && setTrackEnabled(localStream, 'video', wantCam);
  micOn = wantMic && setTrackEnabled(localStream, 'audio', wantMic);
  if (!wantCam) setTrackEnabled(localStream, 'video', false);
  if (!wantMic) setTrackEnabled(localStream, 'audio', false);

  party = new Party(roomId);
  wireRoom();
  await party.start();

  const createdKey = `wp-created-${roomId}`;
  if (sessionStorage.getItem(createdKey) && !party.host.get()) {
    await party.host.set(party.selfId);
  }
  sessionStorage.removeItem(createdKey);

  publishProfileNow();
  renderAll();
  window.setInterval(tick, 500);
  window.setInterval(refreshClock, 20000);
  window.addEventListener('pagehide', () => store?.saveNow());
  if (party.isHost() && !party.movie.get()) {
    systemMessage('Room ready. Copy the invite link and send it to your friends.');
  }
}

function wireRoom(): void {
  const { room } = party;

  room.onPeerJoin(
    ({ peerId }) => {
      if (localStream) room.addStream(localStream, { target: peerId }).catch(() => undefined);
      renderAll();
      downloader?.pump();
    },
    { replay: true },
  );

  room.onPeerLeave(() => {
    renderAll();
  });

  room.onUserLeave(({ userId }) => {
    remoteStreams.delete(userId);
    if (announced.has(userId)) {
      systemMessage(`${nameOf(userId)} left`);
      announced.delete(userId);
    }
    renderAll();
  });

  room.onPeerStream(
    (stream, { userId }) => {
      remoteStreams.set(userId, stream);
      stream.addEventListener('removetrack', () => renderTiles());
      renderTiles();
    },
    { replay: true },
  );

  party.host.onChange(() => {
    if (party.isHost()) toast('You are the host now. You control play, pause and the movie.', 'ok');
    refreshClock();
    renderAll();
  });

  party.movie.onChange((m) => {
    queueMovie(m);
  });

  party.playback.onChange(() => {
    syncViewer();
  });

  party.profiles.onChange((value, ctx) => {
    if (value?.name) nameCache.set(ctx.userId, value.name);
    if (value && !ctx.self && !announced.has(ctx.userId) && ctx.online) {
      announced.add(ctx.userId);
      systemMessage(`${value.name} joined`);
    }
    renderTiles();
    renderStatus();
    downloader?.pump();
  });

  party.chat.onMessage((msg, { userId }) => {
    if (typeof msg?.text !== 'string') return;
    addMessage(nameOf(userId), msg.text.slice(0, 500), false);
  });

  party.piece.onRequest(async ({ movieId, index }) => {
    const m = party.movie.get();
    if (!m || m.id !== movieId || !Number.isInteger(index) || index < 0) throw new Error('Not this movie');
    const offset = index * m.chunkSize;
    const length = Math.min(m.chunkSize, m.size - offset);
    if (length <= 0) throw new Error('Out of range');
    let data: ArrayBuffer;
    if (localSource && localSourceId === movieId) data = await localSource.read(offset, length);
    else if (store && store.meta.id === movieId && store.has(index)) data = await store.read(offset, length);
    else throw new Error('Missing piece');
    servedLog.push([performance.now(), data.byteLength]);
    return data;
  });

  room.onError((err) => {
    if (err.code === 'peer-connect-failed') {
      toast(
        "Couldn't connect to someone directly. Strict networks (some college Wi-Fi or mobile data) can block it. Try another network.",
        'error',
      );
    } else if (err.code === 'relay-failed') {
      toast("Couldn't reach the free matchmaking servers. Check your internet and reload.", 'error');
    } else if (err.code === 'room-full' || err.code === 'banned') {
      toast(err.message, 'error');
    }
  });
}

async function refreshClock(): Promise<void> {
  if (!party || party.isHost()) {
    clockOffset = 0;
    return;
  }
  clockOffset = await party.hostClockOffset();
  syncViewer();
}

// ---------- Profile ----------
function myProfile(): Profile {
  const m = party.movie.get();
  const hasLocal = !!m && !!localSource && localSourceId === m.id;
  const storeForMovie = !!m && !!store && store.meta.id === m.id;
  const full = hasLocal || (storeForMovie && store!.complete);
  return {
    name: myName,
    movieId: m?.id ?? null,
    full,
    ranges: !full && storeForMovie ? store!.ranges() : [],
    cam: camOn,
    mic: micOn,
  };
}

let profileTimer: number | null = null;
function publishProfile(): void {
  if (profileTimer !== null) return;
  profileTimer = window.setTimeout(() => {
    profileTimer = null;
    publishProfileNow();
  }, 1500);
}

function publishProfileNow(): void {
  if (!party?.selfId) return;
  party.profiles.set(myProfile()).catch(() => undefined);
}

// ---------- Movie ----------
function queueMovie(m: MovieMeta | null): void {
  movieQueue = movieQueue.then(() => applyMovie(m)).catch((err) => toast(errorText(err), 'error'));
}

async function stopDownload(): Promise<void> {
  downloader?.stop();
  downloader = null;
  const s = store;
  store = null;
  await s?.close();
}

function holders(index: number): Holder[] {
  const m = party.movie.get();
  if (!m) return [];
  const out: Holder[] = [];
  for (const [userId, p] of Object.entries(party.profiles.getAll())) {
    if (userId === party.selfId || !p || p.movieId !== m.id) continue;
    const has = p.full || p.ranges.some(([a, b]) => index >= a && index <= b);
    if (!has) continue;
    const peerId = party.peerIdsOf(userId)[0];
    if (peerId) out.push({ peerId, full: p.full });
  }
  return out;
}

async function applyMovie(m: MovieMeta | null): Promise<void> {
  // The state may have moved on while we were queued.
  const current = party.movie.get();
  if ((current?.id ?? null) !== (m?.id ?? null)) m = current;

  if (!m) {
    await stopDownload();
    clearPlayer();
    renderAll();
    publishProfileNow();
    return;
  }

  if (localSource && localSourceId !== m.id) {
    localSource.dispose();
    localSource = null;
    localSourceId = null;
  }

  if (localSource) {
    await stopDownload();
    setPlayerSource(localSource.playUrl, m);
  } else {
    if (!store || store.meta.id !== m.id) {
      await stopDownload();
      const s = await ChunkStore.open(m);
      if (party.movie.get()?.id !== m.id) {
        await s.close();
        return;
      }
      store = s;
      await warnIfLowSpace(s);
      const d = new Downloader(s, holders, (peerId, index) =>
        party.piece
          .request({ movieId: m!.id, index }, { target: peerId, timeoutMs: 60000 })
          .then(toArrayBuffer),
      );
      d.onProgress = () => {
        publishProfile();
        if (s.complete) {
          toast('The whole movie is saved on this device. No more buffering.', 'ok');
          publishProfileNow();
          renderControls();
        }
      };
      d.onError = (message) => toast(message, 'error');
      downloader = d;
      d.pump();
    }
    const ok = await swReady;
    if (!ok) {
      toast('Streaming is not available in this window. Reload the page normally (not in private mode).', 'error');
    } else {
      const url = new URL(`./stream/${m.id}/${encodeURIComponent(m.name)}`, location.href).href;
      setPlayerSource(url, m);
    }
  }
  renderAll();
  publishProfileNow();
}

async function warnIfLowSpace(s: ChunkStore): Promise<void> {
  try {
    await navigator.storage.persist?.();
    const est = await navigator.storage.estimate();
    if (est.quota === undefined || est.usage === undefined) return;
    const stillNeeded = s.meta.size * (1 - s.fraction);
    const free = est.quota - est.usage;
    if (free < stillNeeded) {
      toast(
        `This device may not have room for the whole movie (needs ${formatBytes(stillNeeded)}, about ${formatBytes(free)} free). Free up disk space if it stops.`,
        'error',
      );
    }
  } catch {
    // Estimate is best effort.
  }
}

function setPlayerSource(url: string, m: MovieMeta): void {
  if (player.dataset.src === url) return;
  const sameMovie = player.dataset.movie === m.id;
  const resumeAt = sameMovie ? player.currentTime : 0;
  const wasPlaying = sameMovie && !player.paused;
  player.dataset.src = url;
  player.dataset.movie = m.id;
  player.src = url;
  player.load();
  player.addEventListener(
    'loadedmetadata',
    () => {
      if (resumeAt > 0) player.currentTime = resumeAt;
      if (party.isHost()) {
        if (wasPlaying) player.play().catch(() => undefined);
      } else {
        syncViewer(true);
      }
    },
    { once: true },
  );
}

function clearPlayer(): void {
  player.pause();
  player.removeAttribute('src');
  delete player.dataset.src;
  delete player.dataset.movie;
  player.load();
}

async function addSource(make: () => ByteSource | Promise<ByteSource>): Promise<void> {
  if (busy) return;
  busy = true;
  setBusy(true);
  let src: ByteSource | null = null;
  let kept = false;
  try {
    src = await make();
    const id = await fingerprint(src);
    const current = party.movie.get();
    if (current && current.id === id) {
      useLocalSource(src, id);
      kept = true;
      toast('That matches the movie that is playing. This device is now sending it too.', 'ok');
      queueMovie(current);
      return;
    }
    if (!party.isHost()) {
      toast(
        current
          ? "That file doesn't match the movie that is playing. Only the host can change the movie."
          : 'Only the host can add the movie.',
        'error',
      );
      return;
    }
    useLocalSource(src, id);
    kept = true;
    const meta: MovieMeta = { id, name: src.name.slice(0, 120), size: src.size, mime: src.mime, chunkSize: CHUNK_SIZE };
    await party.playback.set({ playing: false, pos: 0, at: Date.now(), seq: (party.playback.get()?.seq ?? 0) + 1 });
    await party.movie.set(meta);
    queueMovie(meta);
  } catch (err) {
    toast(errorText(err), 'error');
  } finally {
    if (src && !kept) src.dispose();
    busy = false;
    setBusy(false);
  }
}

function useLocalSource(src: ByteSource, id: string): void {
  if (localSource && localSource !== src) localSource.dispose();
  localSource = src;
  localSourceId = id;
}

function setBusy(on: boolean): void {
  addCard.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input').forEach((el) => (el.disabled = on));
  addLead.textContent = on
    ? 'Checking the movie…'
    : 'It plays from this device and gets sent ahead to everyone, so nobody buffers.';
}

// ---------- Playback sync ----------
function publishPlayback(): void {
  if (!party.isHost() || !player.dataset.movie) return;
  const prev = party.playback.get();
  const next: Playback = { playing: !player.paused, pos: player.currentTime, at: Date.now(), seq: (prev?.seq ?? 0) + 1 };
  party.playback.set(next).catch(() => undefined);
}

function syncViewer(force = false): void {
  if (!party || party.isHost()) return;
  const pb = party.playback.get();
  if (!pb || !player.dataset.movie || player.readyState < HTMLMediaElement.HAVE_METADATA) return;
  const hostNow = Date.now() + clockOffset;
  let target = pb.pos + (pb.playing ? (hostNow - pb.at) / 1000 : 0);
  if (Number.isFinite(player.duration)) target = Math.min(target, player.duration);
  target = Math.max(0, target);

  if (pb.playing && player.paused) {
    player.play().then(
      () => (tapOverlay.hidden = true),
      (err: unknown) => {
        if (err instanceof DOMException && err.name === 'NotAllowedError') tapOverlay.hidden = false;
      },
    );
  } else if (!pb.playing && !player.paused) {
    player.pause();
  }
  if (player.seeking) return;

  const drift = player.currentTime - target;
  const limit = !pb.playing ? 0.3 : waiting ? 8 : 1.5;
  if (force || Math.abs(drift) > limit) {
    if (Math.abs(drift) > 0.05) player.currentTime = target;
    player.playbackRate = 1;
    return;
  }
  player.playbackRate = pb.playing && Math.abs(drift) > 0.25 ? (drift > 0 ? 0.93 : 1.07) : 1;
}

function hostDriftCheck(): void {
  if (!party.isHost() || player.paused || !player.dataset.movie) return;
  const pb = party.playback.get();
  if (!pb) return publishPlayback();
  const expected = pb.pos + (pb.playing ? (Date.now() - pb.at) / 1000 : 0);
  if (!pb.playing || Math.abs(expected - player.currentTime) > 0.6) publishPlayback();
}

for (const type of ['play', 'pause', 'seeked'] as const) {
  player.addEventListener(type, () => {
    if (party?.isHost()) publishPlayback();
  });
}
player.addEventListener('waiting', () => {
  waiting = true;
  renderBuffering();
});
for (const type of ['playing', 'canplay', 'seeked', 'pause'] as const) {
  player.addEventListener(type, () => {
    waiting = false;
    renderBuffering();
  });
}
player.addEventListener('error', () => {
  if (!player.dataset.movie) return;
  toast(
    "This browser can't play this video format. MP4 files (H.264 video, AAC audio) work everywhere; convert MKV files to MP4 first.",
    'error',
    12000,
  );
});

let tickCount = 0;
function tick(): void {
  tickCount++;
  syncViewer();
  if (tickCount % 4 === 0) hostDriftCheck();
  if (tickCount % 2 === 0) renderMovieBar();
  if (tickCount % 6 === 0) renderTiles();
}

// ---------- Rendering ----------
function renderAll(): void {
  renderStatus();
  renderControls();
  renderStage();
  renderMovieBar();
  renderTiles();
}

function renderStatus(): void {
  const online = party.online();
  const hostId = party.host.get();
  const hostText = !hostId
    ? 'no host yet'
    : hostId === party.selfId
      ? 'you are the host'
      : party.hostOnline()
        ? `host: ${nameOf(hostId)}`
        : 'the host left';
  statusEl.textContent = `${online.size} ${online.size === 1 ? 'person' : 'people'} here · ${hostText}`;
  peopleCount.textContent = String(online.size);
  hostBanner.hidden = party.isHost() || party.hostOnline();
  hostBanner.querySelector('span')!.textContent = hostId ? 'The host left.' : 'Nobody is host yet.';
}

function renderControls(): void {
  const host = party.isHost();
  const m = party.movie.get();
  player.controls = host && !!m;
  viewerControls.hidden = host;
  changeMovieBtn.hidden = !host || !m;
  addDeviceBtn.hidden =
    !m || (!!localSource && localSourceId === m.id) || (!!store && store.meta.id === m.id && store.complete);
  micBtn.innerHTML = micOn ? ICONS.mic : ICONS.micOff;
  camBtn.innerHTML = camOn ? ICONS.cam : ICONS.camOff;
  micBtn.classList.toggle('off', !micOn);
  camBtn.classList.toggle('off', !camOn);
  micBtn.setAttribute('aria-label', micOn ? 'Mute mic' : 'Unmute mic');
  camBtn.setAttribute('aria-label', camOn ? 'Turn camera off' : 'Turn camera on');
  micBtn.disabled = !localStream?.getAudioTracks().length;
  camBtn.disabled = !localStream?.getVideoTracks().length;
  muteMovieBtn.innerHTML = player.muted ? ICONS.speakerOff : ICONS.speaker;
}

function renderStage(): void {
  const m = party.movie.get();
  const host = party.isHost();
  empty.hidden = !!m;
  moviebar.hidden = !m;
  addOptions.hidden = !host;
  addLead.hidden = !host;
  waitingNote.hidden = host;
  addTitle.textContent = host ? 'Add a movie' : 'No movie yet';
  if (!m) tapOverlay.hidden = true;
  renderBuffering();
}

function renderBuffering(): void {
  const pb = party?.playback.get();
  bufferingEl.hidden = !(waiting && player.dataset.movie && (pb?.playing || !player.paused));
}

function renderMovieBar(): void {
  const m = party.movie.get();
  if (!m) return;
  movieName.textContent = m.name;
  let sub: string;
  let fraction: number;
  if (localSource && localSourceId === m.id) {
    fraction = 1;
    const rate = servedRate();
    sub = `Playing from this device · ${formatBytes(m.size)}${rate > 0 ? ` · sending ${formatBytes(rate)}/s to friends` : ''}`;
  } else if (store && store.meta.id === m.id) {
    fraction = store.fraction;
    if (store.complete) {
      sub = `Saved on this device · ${formatBytes(m.size)} · no buffering`;
    } else {
      const parts = [`Downloaded ${Math.floor(fraction * 100)}% of ${formatBytes(m.size)}`];
      if (Number.isFinite(player.duration) && player.duration > 0) {
        const bytesPerSec = m.size / player.duration;
        const bytePos = (player.currentTime / player.duration) * m.size;
        const chunk = Math.floor(bytePos / m.chunkSize);
        const aheadBytes = store.runFrom(chunk) * m.chunkSize - (bytePos - chunk * m.chunkSize);
        parts.push(`${formatDuration(Math.max(0, aheadBytes / bytesPerSec))} ready ahead`);
      }
      const rate = downloader?.rate ?? 0;
      if (rate > 0) parts.push(`${formatBytes(rate)}/s`);
      else if (holders(0).length === 0 && !holdersAny()) parts.push('waiting for someone who has the movie');
      sub = parts.join(' · ');
    }
  } else {
    fraction = 0;
    sub = 'Getting ready…';
  }
  movieSub.textContent = sub;
  progressFill.style.width = `${Math.round(fraction * 100)}%`;
}

function holdersAny(): boolean {
  const m = party.movie.get();
  if (!m) return false;
  return Object.entries(party.profiles.getAll()).some(
    ([userId, p]) => userId !== party.selfId && p?.movieId === m.id && (p.full || p.ranges.length > 0) && party.peerIdsOf(userId).length > 0,
  );
}

const tiles = new Map<string, { el: HTMLElement; video: HTMLVideoElement; stream: MediaStream | null }>();

function renderTiles(): void {
  if (!party?.selfId) return;
  const online = party.online();
  const order = [party.selfId, ...[...online].filter((id) => id !== party.selfId)];
  const hostId = party.host.get();
  const host = party.isHost();
  const m = party.movie.get();

  for (const [id, t] of tiles) {
    if (!online.has(id)) {
      t.el.remove();
      tiles.delete(id);
    }
  }

  order.forEach((userId, i) => {
    const self = userId === party.selfId;
    let t = tiles.get(userId);
    if (!t) {
      const el = document.createElement('div');
      el.className = `tile${self ? ' self' : ''}`;
      const video = document.createElement('video');
      video.autoplay = true;
      video.playsInline = true;
      video.muted = self;
      el.append(video);
      t = { el, video, stream: null };
      tiles.set(userId, t);
    }
    if (tilesEl.children[i] !== t.el) tilesEl.insertBefore(t.el, tilesEl.children[i] ?? null);

    const profile: Profile | null = self ? myProfile() : party.profiles.get(userId);
    const stream = self ? localStream : (remoteStreams.get(userId) ?? null);
    if (t.stream !== stream) {
      t.stream = stream;
      t.video.srcObject = stream;
      if (stream) t.video.play().catch(() => undefined);
    }
    const showVideo = !!stream && stream.getVideoTracks().length > 0 && (profile?.cam ?? true);
    t.video.hidden = !showVideo;

    const name = self ? `${myName} (you)` : nameOf(userId);
    let progress = '';
    if (m && profile?.movieId === m.id) {
      if (profile.full) progress = 'Has movie';
      else {
        const count = Math.ceil(m.size / m.chunkSize);
        const have = profile.ranges.reduce((n, [a, b]) => n + (b - a + 1), 0);
        progress = `${Math.floor((have / count) * 100)}%`;
      }
    }

    t.el.querySelectorAll('.avatar, .label, .sub').forEach((n) => n.remove());
    if (!showVideo) {
      const avatar = document.createElement('div');
      avatar.className = 'avatar';
      avatar.textContent = (self ? myName : nameOf(userId)).slice(0, 1).toUpperCase();
      t.el.append(avatar);
    }
    const sub = document.createElement('div');
    sub.className = 'sub';
    const left = document.createElement('span');
    if (progress) {
      left.className = 'pill';
      left.textContent = progress;
    }
    sub.append(left);
    if (host && !self) {
      const give = document.createElement('button');
      give.className = 'make-host';
      give.type = 'button';
      give.textContent = 'Make host';
      give.addEventListener('click', () => {
        if (confirm(`Give host controls to ${nameOf(userId)}?`)) party.host.set(userId).catch((e) => toast(errorText(e), 'error'));
      });
      sub.append(give);
    }
    const label = document.createElement('div');
    label.className = 'label';
    const nameEl = document.createElement('span');
    nameEl.className = 'name';
    nameEl.textContent = name;
    label.append(nameEl);
    if (userId === hostId) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = 'HOST';
      label.append(badge);
    }
    if (profile && !profile.mic) {
      const muted = document.createElement('span');
      muted.className = 'pill muted-mic';
      muted.textContent = 'muted';
      label.append(muted);
    }
    t.el.append(sub, label);
  });
}

// ---------- Chat ----------
function addMessage(who: string, text: string, me: boolean): void {
  const li = document.createElement('li');
  if (me) li.className = 'me';
  const whoEl = document.createElement('span');
  whoEl.className = 'who';
  whoEl.textContent = who;
  li.append(whoEl, document.createTextNode(text));
  appendMessage(li);
}

function systemMessage(text: string): void {
  const li = document.createElement('li');
  li.className = 'system';
  li.textContent = text;
  appendMessage(li);
}

function appendMessage(li: HTMLLIElement): void {
  const atBottom = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 40;
  messagesEl.append(li);
  while (messagesEl.children.length > 300) messagesEl.firstElementChild?.remove();
  if (atBottom) messagesEl.scrollTop = messagesEl.scrollHeight;
}

// ---------- Controls ----------
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  fileInput.value = '';
  if (file) addSource(() => new FileSource(file));
});
fileInput2.addEventListener('change', () => {
  const file = fileInput2.files?.[0];
  fileInput2.value = '';
  if (file) addSource(() => new FileSource(file));
});
linkForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const url = linkInput.value;
  addSource(() => LinkSource.open(url));
});

chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = chatInput.value.trim().slice(0, 500);
  if (!text || !party) return;
  chatInput.value = '';
  addMessage(myName, text, true);
  party.chat.send({ text, ts: Date.now() }).catch(() => toast('Message not sent. Check your connection.', 'error'));
});

micBtn.addEventListener('click', () => {
  micOn = !micOn;
  setTrackEnabled(localStream, 'audio', micOn);
  renderControls();
  renderTiles();
  publishProfileNow();
});
camBtn.addEventListener('click', () => {
  camOn = !camOn;
  setTrackEnabled(localStream, 'video', camOn);
  renderControls();
  renderTiles();
  publishProfileNow();
});

muteMovieBtn.addEventListener('click', () => {
  player.muted = !player.muted;
  renderControls();
});
volume.addEventListener('input', () => {
  player.volume = Number(volume.value);
  if (player.volume > 0 && player.muted) player.muted = false;
  renderControls();
});
$('sync-btn').addEventListener('click', async () => {
  await refreshClock();
  syncViewer(true);
});
$('fullscreen-btn').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
  else stage.requestFullscreen().catch(() => toast('Full screen is not available here.', 'error'));
});
$('tap-btn').addEventListener('click', () => {
  tapOverlay.hidden = true;
  player.play().catch(() => undefined);
  syncViewer(true);
});
changeMovieBtn.addEventListener('click', () => {
  if (!confirm('Change the movie for everyone?')) return;
  party.movie.set(null).catch((e) => toast(errorText(e), 'error'));
  queueMovie(null);
});
$('claim-btn').addEventListener('click', () => {
  party.host.set(party.selfId).catch((e) => toast(errorText(e), 'error'));
});
$('invite-btn').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    toast('Invite link copied. Send it to your friends.', 'ok');
  } catch {
    prompt('Copy this invite link:', location.href);
  }
});
$('leave-btn').addEventListener('click', async () => {
  store?.saveNow();
  localStream?.getTracks().forEach((t) => t.stop());
  await party?.leave().catch(() => undefined);
  await stopDownload().catch(() => undefined);
  location.href = location.pathname;
});

initLobby();
