import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/jetbrains-mono';
import { type Trouble, Party, fetchTurnServers, type Playback, type Profile, type NowPlaying, type StageGame, type ReadyCheck, type UpNextItem, type VizDj, type Vote } from './party';
import type { JsonValue } from 'trystero';
import { ICONS, installIconStyles } from './icons';
import { downloadIcs, googleCalendar, nextHourLocal, plannedStart, startSchedule, whenText, type Plan as PartyPlan } from './schedule';
import { buy, paymentsLive, recoverPayment, type Plan } from './pay';
import { initPreview, stopPreview } from './preview';
import { coverInFile, Ear, songFromFile, type EarthriseHost, type QueuedSong, type Song } from './visualizer';
import { connectSpotify, spotifyCall, spotifyLibrary, spotifyNext, spotifyOff, spotifyOn, spotifySong } from './spotify';
import { cleanAsk, findSongs, songById, songIdOf, songLink, Turnstile, type DjAnswer, type DjWhy, type FreeSong } from './music';
import { TRIAL_DAYS, formatCode, normalizeCode, onProChange, proState, recheckCode, recheckGift, redeemCode, redeemGift, removeCode, startTrialIfNew } from './pro';
import { createGift, formatGift, giftBody, giftId, giftLink, isOwner, listGifts, revokeGift } from './account';
import { account, accountNow, accountsOn, onAccountChange, signIn, signOut } from './account';
import { startLens } from './lens';
import { TvHome, type GlassAsk, type TvApp } from './tvhome';
import { isScene, paintThumb, Scenery, type SceneId } from './scenery';
import { HandFigure } from './handfigure';
import { BreathMeter, FogMirror } from './fogmirror';
import { FIGURE_SOUND_STYLES, FigureSound, isFigureSoundStyle, type FigureSoundStyle } from './figuresound';
import { camLimit, limitCameras, limitVoices } from './camquality';
import { startTour, tourOpen, type TourStop } from './tour';
import { BACKDROPS, dress, keepBackdrop, keepOwnPicture, ownPicture, savedBackdrop } from './backdrop';
import { COMBO, EFFECTS, FREE_FX, fxTier, HAND_SIGNS, HandWatch, isFxId, isFxQuality, isHandSign, isTrailStyle, setFxQuality, Teleporter, type FxId, type FxTier, type HandSign, type TrailStyle } from './fx';
import { canDenoise, cleanTrack, type Denoised } from './denoise';
import { SearchOff, filmLink, searchFilms, searchYouTube, type Found } from './browse';
import { FaceWatcher, type WatchState } from './facewatch';
import { GuardWatch, SleepWatch, type FaceReading } from './watchers';
import { measureNet, netText, type NetReading } from './netwatch';
import { encode } from 'uqr';
import { cameraConstraints, getLocalMedia, setTrackEnabled } from './call';
import { CallStage, type Face } from './callstage';
import { Notes, type NoteMsg } from './notes';
import { Scribe } from './scribe';
import { wireAiNotes } from './ainotes';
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
import {
  ChunkStore,
  Downloader,
  cleanupSavedMovies,
  deleteSavedMovies,
  copySavedMovie,
  keepMovies,
  listSavedMovies,
  removeSavedMovie,
  setKeepMovies,
  type Holder,
  type SavedMovie,
} from './transfer';
import { readCaptionFile } from './captions';
import { Screensaver } from './creatures';
import { onPlain, plainByItself, plainOn, setPlain } from './plain';
import { startTvMode, grantTvs } from './tvmode';
import { cleanCode, sendToTv } from './tvpair';
import { YTMedia, YT_ERRORS, youtubeId, youtubeTitle, type MediaLike } from './youtube';
import {
  canPickFolder,
  canRememberFiles,
  pickFolder,
  pickVideoFile,
  recallFile,
  recallFolder,
  recallLink,
  rememberFile,
  rememberLink,
  type DownloadsFolder,
  type FileHandle,
} from './remember';

// ---------- DOM ----------
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  // While something is popped out, the stage and what sits in it live in that window's page
  const out = (window as unknown as { documentPictureInPicture?: { window: Window | null } }).documentPictureInPicture?.window;
  const el = document.getElementById(id) ?? out?.document.getElementById(id);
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
const callStageEl = $('call-stage');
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
const camFloat = $('cam-float');
const camFloatTiles = $('cam-float-tiles');
const camsBtn = $<HTMLButtonElement>('cams-btn');
const ccBtn = $<HTMLButtonElement>('cc-btn');
const ccSize = $<HTMLSelectElement>('cc-size');
const addCaptionsBtn = $('add-captions-btn');
const captionsInput = $<HTMLInputElement>('captions-input');
const everyoneRow = $('everyone-row');
const everyoneCheck = $<HTMLInputElement>('everyone-check');
const splitter = $('splitter');
const showHiddenBtn = $<HTMLButtonElement>('show-hidden-btn');
const resumeBtn = $<HTMLButtonElement>('resume-btn');
const ytHost = $('yt-host');
const progressWrap = $('progress-wrap');
const chatOverlay = $('chat-overlay');
const miniMsgs = $('mini-msgs');
const miniChatForm = $<HTMLFormElement>('mini-chat-form');
const miniChatInput = $<HTMLInputElement>('mini-chat-input');
const layoutSelect = $<HTMLSelectElement>('layout-select');
const crewBtn = $<HTMLButtonElement>('crew-btn');
const duckCheck = $<HTMLInputElement>('duck-check');
const autoDeleteCheck = $<HTMLInputElement>('autodelete-check');
const deleteNowBtn = $<HTMLButtonElement>('delete-now-btn');
const deletedNote = $('deleted-note');
const shareBtn = $<HTMLButtonElement>('share-btn');
const handBtn = $<HTMLButtonElement>('hand-btn');
const popoutBtn = $<HTMLButtonElement>('popout-btn');
const autoPipCheck = $<HTMLInputElement>('autopip-check');
const calmCheck = $<HTMLInputElement>('calm-check');
const hdCheck = $<HTMLInputElement>('hd-check');
const denoiseCheck = $<HTMLInputElement>('denoise-check');
const crispCheck = $<HTMLInputElement>('crisp-check');
crispCheck.checked = localStorage.getItem('opi-crisp') === 'on';
const denoiseAllCheck = $<HTMLInputElement>('denoise-all-check');
const everyoneAddsCheck = $<HTMLInputElement>('everyone-adds-check');
const pauseTroubleCheck = $<HTMLInputElement>('pause-trouble-check');
const proBtn = $<HTMLButtonElement>('pro-btn');
const proSheet = $<HTMLDialogElement>('pro-sheet');
const proForm = $<HTMLFormElement>('pro-form');
const proInput = $<HTMLInputElement>('pro-input');
const proError = $('pro-error');
const proUnlockBtn = $<HTMLButtonElement>('pro-unlock-btn');
// Held here because the stage they sit in moves to another window while something is popped out
const shareAsideBar = $('share-aside');
const shareAsideName = $('share-aside-name');
const shareAsideMute = $<HTMLButtonElement>('share-aside-mute');
const proRemoveBtn = $<HTMLButtonElement>('pro-remove-btn');
const guardCheck = $<HTMLInputElement>('guard-check');
const guardMode = $<HTMLSelectElement>('guard-mode');
guardMode.value = localStorage.getItem('opi-guard-mode') === 'warn' ? 'warn' : 'hide';
guardMode.addEventListener('change', () => localStorage.setItem('opi-guard-mode', guardMode.value));
const sleepSelect = $<HTMLSelectElement>('sleep-select');
const faceHint = $('face-hint');
const onPlaySelect = $<HTMLSelectElement>('onplay-select');
const lockCheck = $<HTMLInputElement>('lock-check');
const muteAllBtn = $<HTMLButtonElement>('mute-all-btn');
const captainSettings = $('captain-settings');

// ---------- Look: icons, calm motion, the lobby sphere ----------
installIconStyles();
// Calm motion slows and softens animation. It is off until someone turns it on in Settings:
// some computers ask for less motion system-wide, and that left the site looking lifeless.
function calmMotion(): boolean {
  return plainOn() || localStorage.getItem('opi-calm') === 'on';
}
function applyCalm(): void {
  const calm = calmMotion();
  document.body.classList.toggle('calm', calm);
  calmCheck.checked = localStorage.getItem('opi-calm') === 'on';
}
applyCalm();
calmCheck.addEventListener('change', () => {
  localStorage.setItem('opi-calm', calmCheck.checked ? 'on' : 'off');
  applyCalm();
});
const autoLeaveSelect = $<HTMLSelectElement>('autoleave-select');
const sitesBlock = $('sites-block');
const sitesEl = $('sites');
const stageReactions = $('stage-reactions');
const pageReactions = $('page-reactions');
const siteForm = $<HTMLFormElement>('site-form');
const screensEl = $('screens');


// ---------- Small helpers ----------
/** With all graphics off, says why this one does not start. */
function plainSays(): boolean {
  if (plainOn()) toast('All graphics are off on this device. Turn them on in Settings, Look.');
  return plainOn();
}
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

/** Room ids: the old random ones, or a name plus 3 random characters ("movie-night-k4x"). */
function isRoomId(id: string): boolean {
  return id.length <= 48 && (/^[a-z0-9]{8,40}$/.test(id) || /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{3}$/.test(id));
}

/** "Movie Night!" becomes "movie-night"; empty when nothing usable is left. */
function roomSlug(name: string): string {
  return name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
    .replace(/-+$/, '');
}

/** A named room's id: the name plus 3 random characters, so strangers can't guess the link. */
function namedRoomId(name: string): string | null {
  const slug = roomSlug(name);
  if (!slug) return null;
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(3));
  return `${slug}-${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')}`;
}

const NAME_A = ['Sunny', 'Golden', 'Stormy', 'Quiet', 'Starry', 'Salty', 'Lucky', 'Misty', 'Brave', 'Cosmic', 'Velvet', 'Neon', 'Cozy', 'Wild', 'Silver', 'Midnight'];
const NAME_B = ['Harbor', 'Lagoon', 'Voyage', 'Lighthouse', 'Reef', 'Compass', 'Galleon', 'Island', 'Tide', 'Anchor', 'Horizon', 'Cove', 'Sail', 'Current', 'Atlas', 'Beacon'];
/** A friendly two-word name made from the room id, the same on every device. */
function funName(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `${NAME_A[h % NAME_A.length]} ${NAME_B[(h >>> 8) % NAME_B.length]}`;
}
const capitalize = (t: string) => t.replace(/\b\w/g, (c) => c.toUpperCase());
/** What a room is called: the captain's name for it, else the name in its link, else a made-up one. */
function nameOfRoom(id: string, given?: string | null): string {
  const g = (given ?? '').trim();
  if (g) return g;
  const t = roomTitle(id);
  return t ? capitalize(t) : funName(id);
}

/** The name part of a named room ("movie night"), or null for a random id. */
function roomTitle(id: string): string | null {
  return /-[a-z0-9]{3}$/.test(id) ? id.slice(0, -4).replace(/-/g, ' ') : null;
}

/** Opened from the TV page (#tv=1): the room shows only the movie and runs with a TV remote (src/tvmode.ts). */
const tvMode = new URLSearchParams(location.hash.slice(1)).get('tv') === '1' || sessionStorage.getItem('opi-tv') === '1';
if (tvMode) sessionStorage.setItem('opi-tv', '1');

function roomFromHash(): string | null {
  const id = new URLSearchParams(location.hash.slice(1)).get('room');
  return id && isRoomId(id) ? id : null;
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
let markReady: () => void = () => undefined;
/** Resolves once the room is joined; anything that needs the room waits for this. */
const roomReady = new Promise<void>((resolve) => (markReady = resolve));
let myName = '';
/** The name you picked yourself. myName is what the room sees: this one, or your account's while the captain asks for those. */
let typedName = '';
let namesRestored = false;
let localStream: MediaStream | null = null;
/** The AI-cleaned mic and the raw one feeding it, while noise removal is on. */
let denoised: { raw: MediaStreamTrack; clean: Denoised; kind: string } | null = null;
let denoiseBusy = false;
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
// Player events we caused ourselves while following someone (not the person pressing buttons).
const ownEvent: Record<'play' | 'pause' | 'seeked', number> = { play: 0, pause: 0, seeked: 0 };
let offsetFor: string | null = null; // whose clock clockOffset is measured against
let captionsOn = localStorage.getItem('wp-captions') !== 'off';
let captionUrl: string | null = null;
let captionCache: { id: string; name: string; vtt: string } | null = null;
let captionLoadToken = 0;
let floatOn = localStorage.getItem('wp-cams-float') !== 'off';
let resumeHandle: FileHandle | null = null; // a remembered file this device can send again after a reload
const hiddenCams = new Set<string>(JSON.parse(sessionStorage.getItem('wp-hidden-cams') ?? '[]') as string[]);
/** Cameras taken out of the camera box on the movie only; the People panel still shows them. */
const boxHidden = new Set<string>(JSON.parse(sessionStorage.getItem('wp-box-hidden') ?? '[]') as string[]);
const remoteStreams = new Map<string, MediaStream>(); // userId -> camera and mic
const screenStreams = new Map<string, MediaStream>(); // userId -> shared screen
let screenStream: MediaStream | null = null; // this device's shared screen
const nameCache = new Map<string, string>();
const failedPeers = new Set<string>(); // people we already warned about a failed direct connection
const announced = new Set<string>();
const servedLog: Array<[number, number]> = [];
/** What sync controls: the <video>, or the YouTube player when a YouTube link is on. */
let media: MediaLike = player;
let yt: YTMedia | null = null;
/** Movie this device deleted its copy of (after it ended, or by hand). */
let deletedFor: string | null = null;
let userVolume = 1;
let duckLevel = 1;
let kicked = false;
// Pro and seats. Free rooms fit FREE_SEATS people; if anyone in the room has Pro, PRO_SEATS.
const FREE_SEATS = 6;
const PRO_SEATS = 12;
const SEAT_WAIT_MS = 6000; // how long a newcomer looks around before taking a seat
const SEAT_MAX_MS = 25000; // the longest a newcomer waits to see who else is here
let roomProOn = false;
let seatTimer: number | null = null;
let seatStarted = 0;
const seatSeen = new Set<string>();
let proLostTimer: number | null = null;
let myProActive = false;
let seat = { joined: 0, seated: false };
let turnedAwayNow = false;
const turnedAwaySeen = new Set<string>();
// Sleep timer and privacy guard
let faceWatch: FaceWatcher | null = null;
let faceState: WatchState | 'off' = 'off';
let faceProblem = '';
let lastReading: FaceReading | null = null;
let sleepWatch: SleepWatch | null = null;
const guardWatch = new GuardWatch();
let shieldUp = false;
let countdownKind: 'timer' | 'sleep' | null = null;
// Browser tests can't show the camera a face, so on a device marked for tests they hand in readings.
const fakeFaces = localStorage.getItem('opi-test') === 'faces';
// People you muted for yourself, for this visit
const mutedForMe = new Set<string>();
// Push to talk: the mic is on only while T is held
let pttActive = false;
// Ready check and moments
let readyFor: string | null = null;
let myVote: string | null = null;
// Someone slow to connect thinks the room is empty and takes the wheel; their newer claim would then beat the real
// captain's. So a wheel taken alone says so, and whoever had it before takes it back when the two meet.
let wheelAlone: number | null = null;
let gaveWheelTo: string | null = null;
let lostWheel: { to: string; at: number } | null = null;
function takeBackWheel(): void {
  if (!lostWheel || Date.now() - lostWheel.at > 20000 || party.host.get() !== lostWheel.to) return;
  const theirs = party.profiles.get(lostWheel.to)?.alone;
  if (typeof theirs !== 'number') return;
  if (wheelAlone !== null && wheelAlone >= theirs) return; // both took it alone: the first one keeps it
  lostWheel = null;
  party.host.set(party.selfId).catch(() => undefined);
}
let myMarks: number[] = [];
let myMarksFor: string | null = null;
let handUp: number | null = null;
const handSeen = new Map<string, number>(); // userId -> when we last announced their hand

/** A name as another browser sent it: anyone can write anything there, so only short plain text gets through. */
function cleanName(n: unknown): string {
  return typeof n === 'string' ? n.replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 40) : '';
}
function nameOf(userId: string): string {
  if (userId === party.selfId) return myName;
  return cleanName(party.profiles.get(userId)?.name) || nameCache.get(userId) || 'Someone';
}

function servedRate(): number {
  const now = performance.now();
  while (servedLog.length && now - servedLog[0][0] > 5000) servedLog.shift();
  return servedLog.reduce((n, [, b]) => n + b, 0) / 5;
}

// ---------- Lobby ----------
let cleanupDone: Promise<void> = Promise.resolve();

const roomNameInput = $<HTMLInputElement>('room-name-input');
const roomNameNote = $('room-name-note');
roomNameInput.addEventListener('input', () => {
  const slug = roomSlug(roomNameInput.value);
  roomNameNote.textContent = roomNameInput.value.trim()
    ? slug
      ? `Link: #room=${slug}-xxx (3 random characters keep strangers out)`
      : 'Use letters or numbers.'
    : '';
});

function initLobby(): void {
  const room = roomFromHash();
  // Delete movies left from earlier parties (the latest is kept 6 hours for rejoining).
  cleanupDone = cleanupSavedMovies().catch(() => undefined);
  nameInput.value = localStorage.getItem('wp-name') ?? '';
  if (tvMode && room) {
    // A TV joins by itself, without a camera or mic, and shows only the movie.
    startTvMode({
      media: () => media,
      party: () => party,
      togglePlay,
      seekBy,
      leave: () => party?.leave() ?? Promise.resolve(),
    });
    enterRoom(room, 'TV', false, false).catch((err) => toast(`Couldn't join: ${errorText(err)}`, 'error', 15000));
    return;
  }
  if (room) {
    $('lobby-title').textContent = roomTitle(room) ? `You're invited to ${roomTitle(room)}` : "You're invited aboard";
    $('room-name-field').hidden = true;
    const starts = plannedStart();
    $('lobby-lead').textContent = starts ? `Starts ${whenText(starts)}. You can go in early.` : 'Enter your name to join. Headphones stop echo.';
    $('plan-btn').hidden = true;
    lobbyBtn.textContent = 'Join the crew';
    void showPeek(room);
  }
  $('join-form').hidden = !!room;
  lobby.hidden = false;
  renderRecent();
  if (!nameInput.value) nameInput.focus();

  lobbyForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = nameInput.value.trim().slice(0, 24);
    if (!name) return;
    localStorage.setItem('wp-name', name);
    let roomId = roomFromHash();
    if (!roomId) {
      const wanted = roomNameInput.value.trim();
      roomId = (wanted && namedRoomId(wanted)) || newRoomId();
      history.replaceState(null, '', `#room=${roomId}`);
      sessionStorage.setItem(`wp-created-${roomId}`, '1');
      // Remembered past this tab, so whoever made the room is captain again when they come back to it
      localStorage.setItem(`wp-made-${roomId}`, '1');
    }
    lobbyBtn.disabled = true;
    lobbyBtn.textContent = 'Joining…';
    ensureAudio();
    enterRoom(roomId, name, camCheck.checked, micCheck.checked).catch((err) => {
      toast(`Couldn't join: ${errorText(err)}`, 'error');
      lobbyBtn.disabled = false;
      lobbyBtn.textContent = 'Try again';
      lobby.hidden = false;
      app.hidden = true;
    });
  });
}

// ---------- Join a room from a pasted invite link or room code ----------
/** The room in a pasted invite: a full link, a #room=... part, or just the room code. */
function roomFromInvite(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  let id = t;
  const at = t.indexOf('room=');
  if (at >= 0) id = t.slice(at + 5).split(/[&\s]/)[0];
  id = decodeURIComponent(id).trim().toLowerCase();
  return isRoomId(id) ? id : null;
}

const joinInput = $<HTMLInputElement>('join-input');
const joinNote = $('join-note');
joinInput.addEventListener('input', () => (joinNote.textContent = ''));
$<HTMLFormElement>('join-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const id = roomFromInvite(joinInput.value);
  if (!id) {
    joinNote.textContent = joinInput.value.trim() ? "That doesn't look like a room link. Paste the whole link your friend sent." : 'Paste the invite link first.';
    joinInput.focus();
    return;
  }
  if (!nameInput.value.trim()) {
    joinNote.textContent = 'Add your name above, then press Join.';
    nameInput.focus();
    return;
  }
  history.replaceState(null, '', `#room=${id}`);
  lobbyForm.requestSubmit();
});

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
  typedName = name;
  myName = name;
  waitingRestored = false;
  namesRestored = false;
  peekStop?.();
  // Let go of the camera check so the call can open the camera and mic.
  stopPreview();
  $('peek').hidden = true;
  // First time this device joins a room: a free Pro trial starts.
  if (startTrialIfNew()) toast(`Your free ${TRIAL_DAYS}-day Pro trial has started. Enjoy everything Pro has.`);
  lobby.hidden = true;
  app.hidden = false;
  statusEl.textContent = 'Connecting…';
  listenToServiceWorker();
  swReady = registerServiceWorker();

  if (wantCam || wantMic) {
    const got = await getLocalMedia(wantCam, hdCamera());
    localStream = got.stream;
    if (got.note) {
      mediaNote.textContent = got.note;
      mediaNote.hidden = false;
    }
  }
  // The call always carries a video slot. While the camera is off it holds a blank picture,
  // so turning the camera on later swaps the real one in without reconnecting anyone.
  if (!localStream) localStream = new MediaStream();
  // Not on a TV: it sends no camera, and a live picture in a video element crashes a Fire TV Stick's web view.
  if (!localStream.getVideoTracks().length && !tvMode) localStream.addTrack(blankVideoTrack());
  camOn = !!liveCamTrack();
  if (camOn) camCounts.opened++;
  micOn = wantMic && setTrackEnabled(localStream, 'audio', true);
  if (!wantMic) setTrackEnabled(localStream, 'audio', false);
  void applyDenoise();

  // Already connected while looking in from the invite page: carry on with that connection.
  // If the look is still waiting for the relay list, wait for it too and take its connection: opening a second one
  // here would put this browser in the room twice
  const coming = peekBirth;
  peekBirth = null;
  const born = coming ? await coming.party.catch(() => null) : null;
  const early = born?.roomId === roomId ? born : peekParty?.roomId === roomId ? peekParty : null;
  if (born && born !== early) void born.leave().catch(() => undefined);
  if (peekParty && peekParty !== early) void peekParty.leave().catch(() => undefined);
  peekParty = null;
  party = early ?? new Party(roomId, await fetchTurnServers());
  // Before anyone is sent the camera
  const startCam = liveCamTrack();
  if (startCam && camOn) await coverOrStop(startCam).catch((err: unknown) => toast(`Couldn't turn on the camera: ${errorText(err)}`, 'error', 9000));
  wireRoom();
  await party.start();
  if (party.removed.get().includes(party.selfId)) {
    await kickedOut();
    return;
  }
  seat = loadSeat(roomId);
  if (!seat.seated) {
    seatStarted = Date.now();
    seatTimer = window.setTimeout(checkSeat, SEAT_WAIT_MS);
  }

  const createdKey = `wp-created-${roomId}`;
  const madeIt = !!sessionStorage.getItem(createdKey) || !!localStorage.getItem(`wp-made-${roomId}`);
  // Whoever started the room is its captain: coming back, they take the wheel back from whoever held it meanwhile
  if (madeIt) {
    if (!party.isHost()) await party.host.set(party.selfId);
  }
  // The first one aboard an empty room with no captain takes the wheel
  const joinedParty = party;
  window.setTimeout(() => {
    if (party !== joinedParty || joinedParty.hostOnline() || joinedParty.online().size > 1) return;
    wheelAlone = Date.now();
    publishProfileNow();
    joinedParty.host.set(joinedParty.selfId).catch(() => undefined);
  }, 5000);
  sessionStorage.removeItem(createdKey);

  markReady();
  scheduleAutoLeave();
  void syncFaceWatch();
  rememberRoom(true);
  publishProfileNow();
  catchUp();
  loadCaptions(party.captions.get());
  refreshClock();
  renderAll();
  window.setInterval(tick, 500);
  window.setInterval(refreshClock, 20000);
  window.addEventListener('pagehide', () => store?.saveNow());
  if (party.isHost() && !party.movie.get()) {
    systemMessage('Room ready. Send the invite link.');
  }
  offerTour();
}

/** How long the second person waits before sending their camera and mic to someone who just connected. */
const STAGGER_MS = 1500;

// ---------- Forwarded cameras ----------
// Some Wi-Fi keeps two browsers from reaching each other. Chat, the movie and room settings already travel through
// the others (Trystero's scale plugin), but a camera needs a direct link, so someone both people reach sends it on.
const FORWARD_LIMIT = 3; // cameras one browser sends on at most, to spare its upload
const FORWARD_RETRY_MS = 8000;
/** What this browser sends on for others, by `${whoAsked}|${whoseCamera}`, with `|screen` after it for a shared screen. */
const forwarding = new Map<string, { stream: MediaStream; peerId: string }>();
/** Cameras this browser asked someone to send on, by whose camera. */
const askedFor = new Map<string, { helper: string; at: number; tries: number }>();

/** People who joined with Send to TV, from their profile. */
const tvsUnsent = new Set<string>();
/** How long someone must stay gone before the chat says they left. */
const LEAVE_GRACE_MS = 10_000;

function isTvUser(userId: string | null | undefined): boolean {
  return !!userId && !!party.profiles.get(userId)?.tv;
}

function directPeerOf(userId: string): string | null {
  const peers = party.room.getPeers();
  return party.peerIdsOf(userId).find((p) => peers[p]?.direct) ?? null;
}

function liveStream(s: MediaStream | null | undefined): boolean {
  return !!s && s.getTracks().some((t) => t.readyState === 'live');
}

function stopForward(key: string): void {
  const cur = forwarding.get(key);
  if (!cur) return;
  forwarding.delete(key);
  party.room.removeStream(cur.stream, { target: cur.peerId });
}

/** Asks a shared neighbour for each camera that cannot reach this browser directly. */
function askForMissingCameras(): void {
  if (!party?.selfId || tvMode) return;
  const me = party.selfId;
  const now = Date.now();
  for (const userId of party.online()) {
    if (userId === me) continue;
    const prof = party.profiles.get(userId);
    const asked = askedFor.get(userId);
    if (directPeerOf(userId) || !prof || (!prof.cam && !prof.mic)) {
      if (asked) {
        const helperPeer = directPeerOf(asked.helper);
        if (helperPeer) party.forward.send({ of: userId, on: false }, { target: helperPeer }).catch(() => undefined);
        askedFor.delete(userId);
      }
      continue;
    }
    if (asked && (liveStream(remoteStreams.get(userId)) || now - asked.at < FORWARD_RETRY_MS)) continue;
    const helpers = [...party.online()].filter((id) => id !== me && id !== userId && directPeerOf(id)).sort();
    if (!helpers.length) continue;
    const tries = (asked?.tries ?? 0) + 1;
    const helper = helpers[(tries - 1) % helpers.length];
    if (asked && asked.helper !== helper) {
      const oldPeer = directPeerOf(asked.helper);
      if (oldPeer) party.forward.send({ of: userId, on: false }, { target: oldPeer }).catch(() => undefined);
    }
    askedFor.set(userId, { helper, at: now, tries });
    party.forward.send({ of: userId, on: true }, { target: directPeerOf(helper)! }).catch(() => undefined);
  }
}

// ---------- Notes (notes.ts) ----------
/** Who gets what the room writes: undefined for everyone, or only those let in while someone still waits. */
function insiders(): string[] | undefined {
  if (!party.waiting().length) return undefined;
  return [...party.online()].filter((id) => id !== party.selfId).flatMap((id) => party.peerIdsOf(id));
}
let notes: Notes | null = null;
let scribe: Scribe | null = null;
let noteTold: Element | null = null;
function wireNotes(): void {
  if (tvMode) return;
  notes = new Notes({
    roomId: party.roomId,
    me: () => ({ id: party.selfId, name: myName || 'You' }),
    online: (id) => party.online().has(id),
    film: () => {
      const m = party.movie.get();
      return m && Number.isFinite(media.currentTime) ? { name: m.name, pos: media.currentTime } : null;
    },
    jump: (film, pos) => {
      if (party.movie.get()?.name !== film) return false;
      if (canSteer()) media.currentTime = pos;
      return true;
    },
    send: (msg: NoteMsg, to) => {
      const target = to ?? insiders();
      party.notes.send(msg, target ? { target } : undefined).catch(() => undefined);
    },
    toast,
    news: (text) => {
      noteTold?.remove();
      noteTold = null;
      if (!text) return;
      toast(text);
      noteTold = toastsEl.lastElementChild;
    },
    clock: clockText,
    nameOf,
  });
  let drawAi = (): void => undefined;
  scribe = new Scribe({
    roomId: party.roomId,
    me: () => party.selfId,
    online: () => party.online(),
    nameOf,
    mic: () => localStream?.getAudioTracks()[0] ?? null,
    micOn: () => micOn && !kicked,
    send: (msg, to) => {
      const target = party.peerIdsOf(to);
      if (target.length) party.scribe.send(msg, { target }).catch(() => undefined);
    },
    toast,
    changed: () => drawAi(),
  });
  drawAi = wireAiNotes(notes, scribe, toast);
  party.scribe.onMessage((msg, { userId }) => {
    if (userId && party.online().has(userId)) scribe?.hear(msg, userId);
  });
  party.notes.onMessage((msg, { userId }) => {
    if (userId && party.online().has(userId)) notes?.hear(msg, userId);
  });
  // Whoever comes in gets what the room has written so far; from the waiting room, once they are let in
  const greeted = new Set<string>();
  const greet = (): void => {
    for (const peerId of Object.keys(party.room.getPeers())) {
      const who = party.userOfPeer(peerId);
      if (!who || greeted.has(peerId) || !party.online().has(who)) continue;
      greeted.add(peerId);
      notes?.greet(peerId);
      scribe?.greet(who);
    }
  };
  party.room.onPeerJoin(() => window.setTimeout(greet, 1200), { replay: true });
  party.room.onPeerLeave(({ peerId }) => greeted.delete(peerId));
  party.admitted.onChange(() => window.setTimeout(greet, 1200));
}
$('notes-btn').addEventListener('click', () => {
  $<HTMLDetailsElement>('more-menu').open = false;
  notes?.open(!notes.isOpen);
});

// ---------- A shared screen reaches everyone ----------
/** Screens this browser asked for, by who shares: from the sharer directly, or from a friend both can reach. */
const screenAsked = new Map<string, { helper: string; at: number; tries: number }>();
/** Since when somebody has been sharing without their screen showing here. */
const screenMissing = new Map<string, number>();
/** People whose profile has said they share, so "not sharing" after that means they stopped. */
const saidSharing = new Set<string>();
const SCREEN_WAIT_MS = 2500;
const SCREEN_RETRY_MS = 6000;
const SCREEN_FRIEND_RETRY_MS = 2500; // a friend may not have the picture themselves yet

/** A picture has really arrived, not only the promise of one. */
function screenShows(userId: string): boolean {
  const s = screenStreams.get(userId);
  if (!liveStream(s)) return false;
  const t = screenTiles.get(userId);
  return !!t && t.stream === s && t.video.videoWidth > 0;
}
/** Someone did not get this device's screen: send it to them once more. */
function sendScreenAgain(peerId: string): void {
  const s = screenStream;
  if (!s || !party.room.getPeers()[peerId]?.direct) return;
  try {
    party.room.removeStream(s, { target: peerId });
  } catch {
    // it never got there, so there is nothing to take back
  }
  window.setTimeout(() => {
    if (screenStream === s) party.room.addStream(s, { target: peerId, metadata: { kind: 'screen' } }).catch(() => undefined);
  }, 250);
}
function askForMissingScreens(): void {
  if (!party?.selfId || tvMode) return;
  const me = party.selfId;
  const now = Date.now();
  for (const userId of party.online()) {
    if (userId === me) continue;
    const sharing = party.profiles.get(userId)?.screen === true;
    const asked = screenAsked.get(userId);
    const direct = directPeerOf(userId);
    if (!sharing) {
      const helper = asked && asked.helper !== userId ? directPeerOf(asked.helper) : null;
      if (helper) party.forward.send({ of: userId, on: false, screen: true }, { target: helper }).catch(() => undefined);
      screenAsked.delete(userId);
      screenMissing.delete(userId);
      continue;
    }
    if (screenShows(userId)) {
      screenMissing.delete(userId);
      continue;
    }
    const since = screenMissing.get(userId) ?? now;
    screenMissing.set(userId, since);
    // A direct link normally brings it by itself, so give it a moment first
    if (direct && now - since < SCREEN_WAIT_MS) continue;
    // Asking again takes the old copy down first, so ask less often the longer it takes
    if (asked && now - asked.at < (direct ? SCREEN_RETRY_MS : SCREEN_FRIEND_RETRY_MS) * Math.min(asked.tries, 5)) continue;
    if (document.hidden && liveStream(screenStreams.get(userId))) continue; // a tab at the back draws no pictures; nothing is missing
    const helpers = [...party.online()].filter((id) => id !== me && id !== userId && !isTvUser(id) && directPeerOf(id)).sort();
    const tries = (asked?.tries ?? 0) + 1;
    // From the sharer if there is a direct link; every third try through a friend, in case that link is the trouble
    const from = direct && (tries % 3 || !helpers.length) ? userId : helpers[(tries - 1) % Math.max(1, helpers.length)];
    if (!from) continue;
    if (asked && asked.helper !== from && asked.helper !== userId) {
      const old = directPeerOf(asked.helper);
      if (old) party.forward.send({ of: userId, on: false, screen: true }, { target: old }).catch(() => undefined);
    }
    screenAsked.set(userId, { helper: from, at: now, tries });
    party.forward.send({ of: userId, on: true, screen: true }, { target: directPeerOf(from)! }).catch(() => undefined);
  }
}
/** A shared screen came in, straight from the sharer or sent on by a friend. */
function gotScreen(userId: string, stream: MediaStream): void {
  const had = screenStreams.has(userId);
  screenStreams.set(userId, stream);
  stream.getVideoTracks()[0]?.addEventListener('ended', () => {
    if (screenStreams.get(userId) === stream) screenStreams.delete(userId);
    renderTiles();
  });
  if (!had) systemMessage(`${nameOf(userId)} is sharing their screen`);
  renderTiles();
}

function wireForwarding(): void {
  party.forward.onMessage((msg, { peerId, userId: asker }) => {
    const of = typeof msg?.of === 'string' ? msg.of : '';
    if (!of || !asker || of === asker || party.isWaiting(asker)) return;
    const screen = msg.screen === true;
    if (of === party.selfId) {
      if (screen && msg.on) sendScreenAgain(peerId);
      return;
    }
    const key = `${asker}|${of}${screen ? '|screen' : ''}`;
    const cur = forwarding.get(key);
    if (!msg.on) return stopForward(key);
    const stream = (screen ? screenStreams : remoteStreams).get(of);
    // Only a camera this browser gets first hand, sent to someone it reaches directly.
    if (!party.room.getPeers()[peerId]?.direct || !directPeerOf(of) || !liveStream(stream)) return;
    if (cur?.stream === stream) return;
    if (cur) stopForward(key);
    else if (forwarding.size >= FORWARD_LIMIT && !screen) return; // a shared screen is what everyone came to see: it always goes
    forwarding.set(key, { stream: stream!, peerId });
    party.room.addStream(stream!, { target: peerId, metadata: { kind: screen ? 'screen' : 'cam', of } }).catch(() => forwarding.delete(key));
  });
  party.room.onUserLeave(({ userId }) => {
    for (const key of [...forwarding.keys()]) if (key.split('|').includes(userId)) stopForward(key);
    askedFor.delete(userId);
    for (const [of, a] of [...askedFor]) if (a.helper === userId) askedFor.delete(of);
    screenAsked.delete(userId);
    for (const [of, a] of [...screenAsked]) if (a.helper === userId) screenAsked.delete(of);
  });
  window.setInterval(askForMissingCameras, 3000);
  window.setInterval(askForMissingScreens, 1500);
}

// Looking in before joining (or getting the camera ready) means the room's news can be here before anyone listens, and
// then nothing "changes" any more: the film never opened for people who took a moment to type their name. So whatever
// was not heard as a change is gone through once after joining.
const missed: (() => void)[] = [];
function hear<T>(state: { get(): T; onChange(fn: (value: T) => void): unknown }, fn: (value: T) => void): void {
  let heard = false;
  state.onChange((value) => {
    heard = true;
    fn(value);
  });
  missed.push(() => {
    const value = state.get();
    if (!heard && value !== null && value !== undefined) fn(value);
  });
}
function catchUp(): void {
  for (const go of missed.splice(0)) go();
}

function wireRoom(): void {
  const { room } = party;
  wireForwarding();
  wireGifts();
  wireNotes();

  room.onPeerJoin(
    ({ peerId }) => {
      // When both people send their camera and mic the instant they connect, the two offers cross, one side
      // steps back, and Chrome then keeps that side's incoming sound muted for good. So the person with the
      // lower id sends first and the other waits a moment.
      const them = party.userOfPeer(peerId);
      const wait = them && party.selfId > them ? STAGGER_MS : 0;
      const send = (): void => {
        if (!(peerId in room.getPeers())) return;
        // A TV (Send to TV) shows only the movie: it sends no camera, and gets none. Playing live video
        // crashes the web view on a Fire TV Stick, and it would only waste the TV's small processor.
        if (tvMode || isTvUser(them)) return;
        if (localStream) room.addStream(localStream, { target: peerId, metadata: { kind: 'cam' } }).catch(() => undefined);
        if (screenStream) room.addStream(screenStream, { target: peerId, metadata: { kind: 'screen' } }).catch(() => undefined);
      };
      if (wait) window.setTimeout(send, wait);
      else send();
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
    screenStreams.delete(userId);
    saidSharing.delete(userId);
    // A short drop (Wi-Fi blip, network switch) usually comes back by itself in a few seconds. Only say
    // someone left once they have been gone for LEAVE_GRACE_MS, so a blip is not a left-and-joined pair in chat.
    if (announced.has(userId)) {
      const name = nameOf(userId);
      window.setTimeout(() => {
        if (party.online().has(userId) || !announced.has(userId)) return;
        systemMessage(`${name} left`);
        announced.delete(userId);
      }, LEAVE_GRACE_MS);
    }
    renderAll();
  });

  room.onPeerStream(
    (stream, { userId, metadata }) => {
      if (tvMode) {
        // Never played here (see send above). Ending the tracks stops decoding them.
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const of = (metadata as { of?: unknown } | undefined)?.of;
      if (typeof of === 'string') {
        if ((metadata as { kind?: string } | undefined)?.kind === 'screen') {
          if (screenAsked.get(of)?.helper === userId) gotScreen(of, stream);
          return;
        }
        // A camera someone sends on because this browser cannot reach that person directly.
        if (askedFor.get(of)?.helper !== userId || directPeerOf(of)) return;
        remoteStreams.set(of, stream);
        renderTiles();
        return;
      }
      if ((metadata as { kind?: string } | undefined)?.kind === 'screen') {
        gotScreen(userId, stream);
        return;
      }
      remoteStreams.set(userId, stream);
      stream.addEventListener('removetrack', () => renderTiles());
      renderTiles();
    },
    { replay: true },
  );

  // Only a handover gets a note: whoever starts the room already knows they are the captain.
  let lastHost = party.host.get();
  party.host.onChange(() => {
    const h = party.host.get();
    if (h !== lastHost) {
      const mine = lastHost === party.selfId;
      lostWheel = mine && h && h !== gaveWheelTo ? { to: h, at: Date.now() } : null;
      gaveWheelTo = null;
      // Someone gave it to you: no longer taken alone
      if (h === party.selfId && wheelAlone !== null && Date.now() - wheelAlone > 3000) {
        wheelAlone = null;
        publishProfileNow();
      }
      takeBackWheel();
    }
    if (party.isHost() && lastHost && lastHost !== h) toast("You're the captain now. You choose the movie and who controls it.", 'ok');
    lastHost = h;
    refreshClock();
    renderAll();
  });

  hear(party.movie, (m) => queueMovie(m));

  let addsSeen = party.everyoneAdds.get() !== false;
  party.everyoneAdds.onChange((on) => {
    const now = on !== false;
    if (addsSeen !== now && !party.isHost()) toast(now ? 'The captain lets everyone add movies now.' : 'Only the captain can add movies now.');
    addsSeen = now;
    renderAll();
  });

  hear(party.playback, (pb) => {
    // The room started playing: move to the movie even if this browser blocks it from playing by itself.
    if (pb?.playing) switchOnPlay();
    castOffLine(pb);
    applyLayout();
    if (pb && pb.by !== offsetFor) refreshClock();
    else syncViewer();
  });

  party.control.onChange(() => {
    renderAll();
  });

  hear(party.layoutLock, () => onLayoutLock());
  let cleanSeen = false;
  hear(party.denoiseAll, (on) => {
    if (on === true && !cleanSeen && roomProOn && !party.isHost()) toast("The captain turned on noise removal for everyone's mic.");
    cleanSeen = on === true;
    renderProUi();
  });
  party.readyCheck.onChange(() => renderReady());
  party.vote.onChange(() => renderVote());
  hear(party.visualizer, (v) => onVizChange(v));
  // It was turned off while you were away: that yes is over too
  window.setTimeout(() => party?.visualizer.get() !== 'on' && lendSpotify(false), 20000);
  hear(party.vizDj, () => renderViz());
  party.dj.onRequest((ask, { userId }) => serveDj(ask, userId));
  hear(party.stageGame, () => onStageGame());
  hear(party.nowPlaying, () => void measureSpotifyClock());
  hear(party.upNext, () => renderUpNext());
  hear(party.roomName, () => {
    renderStatus();
    renderRoomName();
    rememberRoom(true);
  });
  party.waitEach.onChange(() => renderAll());
  hear(party.accountNames, () => onAccountNames());
  hear(party.deck, () => onDeck());
  party.waitingRoom.onChange(() => {
    renderAll();
    renderPeople();
  });
  party.admitted.onChange(() => {
    announceLetIn();
    renderAll();
    renderPeople();
  });

  party.removed.onChange((list) => {
    if (party.selfId && list.includes(party.selfId)) void kickedOut();
    else renderAll();
  });

  party.hostCmd.onMessage((msg, { userId }) => {
    if (userId !== party.host.get()) return;
    if (msg?.type === 'lower-hand' && handUp) {
      handUp = null;
      publishProfileNow();
      renderControls();
      renderTiles();
      toast('The captain lowered your hand.');
      return;
    }
    if (msg?.type !== 'mute' || !micOn) return;
    micOn = false;
    setTrackEnabled(localStream, 'audio', false);
    renderControls();
    renderTiles();
    publishProfileNow();
    toast('The captain muted your mic. Press the mic button when you want to talk again.');
  });

  party.captions.onChange((ref) => {
    loadCaptions(ref);
  });

  party.captionText.onRequest(({ id }) => {
    if (captionCache && captionCache.id === id) return captionCache.vtt;
    throw new Error('No captions here');
  });

  const heardOf = new Set<string>();
  const onProfile = (value: Profile | null | undefined, ctx: { userId: string; self: boolean; online: boolean }): void => {
    heardOf.add(ctx.userId);
    const called = cleanName(value?.name) || 'Someone';
    if (cleanName(value?.name)) nameCache.set(ctx.userId, called);
    if (lostWheel?.to === ctx.userId) takeBackWheel();
    // A TV joined before its profile said so: take back the camera and screen this browser sent it.
    if (value?.tv && !ctx.self && !tvMode && !tvsUnsent.has(ctx.userId)) {
      tvsUnsent.add(ctx.userId);
      for (const peerId of party.peerIdsOf(ctx.userId)) {
        for (const st of [localStream, screenStream]) if (st) party.room.removeStream(st, { target: peerId });
      }
    }
    // The screen can get here before the word that they share. Only "not sharing" after "sharing" means it is over.
    if (!ctx.self && value?.screen && !saidSharing.has(ctx.userId)) {
      saidSharing.add(ctx.userId);
      restMovieForShare();
    } else if (!ctx.self && value && !value.screen && saidSharing.delete(ctx.userId)) screenStreams.delete(ctx.userId);
    if (!ctx.self && value?.hand && handSeen.get(ctx.userId) !== value.hand && ctx.online) {
      handSeen.set(ctx.userId, value.hand);
      systemMessage(`✋ ${called} raised their hand`);
      if (party.isHost()) toast(`✋ ${called} raised their hand`);
      handChime();
    } else if (!value?.hand) handSeen.delete(ctx.userId);
    if (value && !ctx.self && ctx.online && !seat.seated && !seatSeen.has(ctx.userId)) {
      seatSeen.add(ctx.userId);
      nudgeSeatCheck();
    }
    if (value && !ctx.self && ctx.online && value.away === 'full' && !turnedAwaySeen.has(ctx.userId)) {
      turnedAwaySeen.add(ctx.userId);
      const why = roomProOn
        ? `the room has ${PRO_SEATS} people, the most it fits`
        : `free rooms fit ${FREE_SEATS} people. With Pro a room fits ${PRO_SEATS}`;
      systemMessage(`${called} couldn't join: ${why}.`);
      if (party.isHost()) toast(`${called} couldn't join because the room is full.`, 'info', 9000);
    } else if (value && !ctx.self && !announced.has(ctx.userId) && ctx.online && value.seated !== false && !value.away && !party.isWaiting(ctx.userId)) {
      announced.add(ctx.userId);
      systemMessage(`${called} joined`);
    }
    if (!ctx.self && ctx.online) noticeRecording(ctx.userId, !!value?.rec, nameOf(ctx.userId));
    updateRoomPro();
    renderTiles();
    renderStatus();
    downloader?.pump();
  };
  party.profiles.onChange(onProfile);
  missed.push(() => {
    for (const [userId, p] of Object.entries(party.profiles.getAll()))
      if (p && !heardOf.has(userId)) onProfile(p, { userId, self: userId === party.selfId, online: party.online().has(userId) });
  });

  party.game.onMessage((msg, { userId }) => onGameMessage(msg, userId));

  party.shot.onMessage((msg, { userId }) => {
    const how = typeof msg?.how === 'string' ? msg.how.slice(0, 40) : 'a screenshot shortcut';
    const last = shotSeen.get(userId) ?? 0;
    if (performance.now() - last < 5000) return; // one note per person every few seconds
    shotSeen.set(userId, performance.now());
    toast(`${nameOf(userId)} may have taken a screenshot (${how}).`);
    systemMessage(`${nameOf(userId)} may have taken a screenshot.`);
  });
  const cheerTurns = new Turnstile(60); // reactions and hats from one person in half a minute
  party.react.onMessage((msg, { userId }) => {
    if (!cheerTurns.pass(userId)) return;
    if (msg?.emoji === HAT) dropHat(userId);
    else if (typeof msg?.emoji === 'string' && REACTIONS.includes(msg.emoji)) showReaction(userId, msg.emoji);
  });

  const chatTurns = new Turnstile(40); // in half a minute, from one person: nobody types that fast
  party.chat.onMessage((msg, { userId }) => {
    if (!party.online().has(userId)) return; // one of us is still in the waiting room
    if (typeof msg?.text !== 'string' || !msg.text.trim() || !chatTurns.pass(userId)) return;
    addMessage(nameOf(userId), msg.text.slice(0, 500), false);
  });
  const sideTurns = new Turnstile(40);
  party.side.onMessage((msg, { userId }) => {
    if (sideTurns.pass(userId)) hearSide(msg, userId);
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
    // Test hook: simulate a slow uploader. Off unless this localStorage key is set.
    const delay = Number(localStorage.getItem('wp-debug-piece-delay') ?? 0);
    if (delay > 0) await new Promise((r) => setTimeout(r, Math.min(delay, 10000)));
    return data;
  });

  room.onError((err) => {
    if (err.code === 'peer-connect-failed') {
      const userId = party.userOfPeer(err.peerId);
      const key = userId ?? err.peerId;
      if (failedPeers.has(key)) return;
      failedPeers.add(key);
      const who = userId ? nameOf(userId) : 'someone';
      toast(
        `Couldn't connect directly to ${who}: some Wi-Fi blocks that. Chat, the movie and their camera come through the others in the room instead. ` +
          `If it's just the two of you, it works once a third person joins.`,
        'error',
        10000,
      );
    } else if (err.code === 'relay-failed') {
      toast("Couldn't reach the free matchmaking servers. Check your internet and reload.", 'error');
    } else if (err.code === 'room-full' || err.code === 'banned') {
      toast(err.message, 'error');
    }
  });
}

/** Playback times are in the clock of whoever last pressed a control; measure against them. */
async function refreshClock(): Promise<void> {
  if (!party) return;
  const who = party.playback.get()?.by ?? party.host.get();
  const offset = await party.clockOffsetTo(who);
  clockOffset = offset;
  offsetFor = who;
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
    acct: party.accountNames.get() === true && !!accountName() ? true : undefined,
    screen: !!screenStream,
    hand: handUp,
    // A free trial is Pro for you only: it does not switch Pro on for the room.
    pro: myProActive && proState().from !== 'trial',
    tv: tvMode || undefined,
    trouble: m && myTrouble && myTrouble.movie === m.id ? myTrouble : undefined,
    joined: seat.joined || undefined,
    seated: seat.seated,
    away: turnedAwayNow ? 'full' : undefined,
    ready: readyFor ?? undefined,
    vote: myVote ?? undefined,
    alone: wheelAlone ?? undefined,
    marks: m && myMarksFor === m.id && myMarks.length ? myMarks : undefined,
    marksFor: m && myMarksFor === m.id && myMarks.length ? m.id : undefined,
    rec: recorder ? true : undefined,
    net: myNet ?? undefined,
  };
}

// ---------- Connection strength ----------
let myNet: NetReading | null = null;
let netBusy = false;
/** Measures this person's connection every few seconds and shares it, so everyone sees whose is weak. */
async function checkMyNet(): Promise<void> {
  if (netBusy || !party?.selfId) return;
  netBusy = true;
  try {
    const conns = Object.values(party.room.getPeers())
      .map((p) => p.connection)
      .filter((c): c is RTCPeerConnection => !!c);
    const next = await measureNet(conns);
    const changed = !myNet !== !next || (!!myNet && !!next && (myNet.grade !== next.grade || Math.abs(myNet.rtt - next.rtt) > 40 || myNet.relay !== next.relay));
    myNet = next;
    if (changed) {
      publishProfileNow();
      renderPeople();
    }
  } finally {
    netBusy = false;
  }
}
window.setInterval(() => void checkMyNet(), 5000);

/** Three bars for the People list; empty for someone not measured yet. */
function netBars(net: NetReading | undefined): HTMLElement | null {
  if (!net) return null;
  const el = document.createElement('span');
  el.className = `net-bars ${net.grade}`;
  el.title = netText(net);
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', el.title);
  for (let i = 0; i < 3; i++) el.append(document.createElement('i'));
  return el;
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
    useVideo();
    clearPlayer();
    renderAll();
    publishProfileNow();
    return;
  }

  if (m.kind === 'web' || m.kind === 'youtube') {
    await stopDownload();
    if (localSource) {
      localSource.dispose();
      localSource = null;
      localSourceId = null;
    }
    if (m.kind === 'web') {
      useVideo();
      if (m.url && /^https?:\/\//i.test(m.url)) setPlayerSource(m.url, m);
    } else if (m.ytId && /^[A-Za-z0-9_-]{11}$/.test(m.ytId)) {
      useYouTube(m);
    }
    renderAll();
    publishProfileNow();
    return;
  }
  useVideo();
  if (deletedFor === m.id && !localSource) {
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
      await cleanupDone;
      // A TV keeps only a window of the movie in memory: a Fire TV Stick has too little space to save it.
      const s = await ChunkStore.open(m, party.roomId, tvMode);
      if (party.movie.get()?.id !== m.id) {
        await s.close();
        return;
      }
      store = s;
      if (!s.memoryOnly) await warnIfLowSpace(s);
      const d = new Downloader(s, holders, (peerId, index) =>
        party.piece
          .request({ movieId: m!.id, index }, { target: peerId, timeoutMs: 60000 })
          .then(toArrayBuffer),
      );
      d.onProgress = () => {
        publishProfile();
        if (s.complete && !s.memoryOnly) {
          toast('The whole movie is saved on this device. No more buffering.', 'ok');
          void copyToFolder(s.meta.id, s.meta.name, false);
          publishProfileNow();
          renderControls();
        }
      };
      d.onError = (message) => toast(message, 'error');
      downloader = d;
      d.pump();
      restoreSource(m);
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
  // Songs from the free library allow reading their sound, so the visualizer's bars can follow it
  player.crossOrigin = songIdOf(url) ? 'anonymous' : null;
  player.src = url;
  player.load();
  player.addEventListener(
    'loadedmetadata',
    () => {
      if (isLeader()) {
        if (resumeAt > 0) {
          expectOwn('seeked', 30000);
          player.currentTime = resumeAt;
        }
        if (wasPlaying) {
          expectOwn('play', 3000);
          player.play().catch(() => (ownEvent.play = 0));
        }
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

async function addSource(
  make: () => ByteSource | Promise<ByteSource>,
  remember?: (movieId: string) => void,
): Promise<void> {
  if (busy) return;
  busy = true;
  setBusy(true);
  await roomReady;
  let src: ByteSource | null = null;
  let kept = false;
  try {
    src = await make();
    const id = await fingerprint(src);
    const current = party.movie.get();
    if (current && current.id === id) {
      useLocalSource(src, id);
      remember?.(id);
      kept = true;
      toast('That matches the movie that is playing. This device is now sending it too.', 'ok');
      queueMovie(current);
      return;
    }
    if (!party.mayAddMovie()) {
      toast(current ? "That file doesn't match the movie that is playing, and only the captain can change the movie in this room." : 'Only the captain can add movies in this room. Ask them, or ask them to turn on Everyone can add movies.', 'error');
      return;
    }
    useLocalSource(src, id);
    remember?.(id);
    kept = true;
    const meta: MovieMeta = { id, name: src.name.slice(0, 120), size: src.size, mime: src.mime, chunkSize: CHUNK_SIZE, kind: 'file' };
    await startMovie(meta);
  } catch (err) {
    toast(errorText(err), 'error');
  } finally {
    if (src && !kept) src.dispose();
    busy = false;
    setBusy(false);
  }
}

async function startMovie(meta: MovieMeta): Promise<void> {
  await party.playback.set({
    playing: false,
    pos: 0,
    at: Date.now(),
    seq: (party.playback.get()?.seq ?? 0) + 1,
    by: party.selfId,
  });
  if (party.captions.get()) await party.captions.set(null);
  deletedFor = null;
  const mine: MovieMeta = { ...meta, by: party.selfId };
  await party.movie.set(mine);
  queueMovie(mine);
}

// ---------- Web and YouTube links ----------
const NOT_A_VIDEO =
  "That link didn't play as a video. Paste a YouTube link, or a direct link to a video file (one that ends in .mp4 or .webm usually works). " +
  "Pages from apps like Netflix or Prime can't be shared this way.";

function isLocalAddress(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  return (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h === '::1' ||
    /^127\./.test(h) ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h)
  );
}

/** A <video> can play a link from any site without the site allowing other websites to read it. */
function canPlayDirect(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.muted = true;
    v.preload = 'metadata';
    const done = (ok: boolean) => {
      clearTimeout(timer);
      v.removeAttribute('src');
      v.load();
      resolve(ok);
    };
    const timer = window.setTimeout(() => done(false), 15000);
    v.addEventListener('loadedmetadata', () => done(v.videoWidth > 0 || v.duration > 0), { once: true });
    v.addEventListener('error', () => done(false), { once: true });
    v.src = url;
  });
}

async function shortHash(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
}

function nameFromUrl(url: URL): string {
  const last = url.pathname.split('/').filter(Boolean).pop() ?? '';
  let name = last;
  try {
    name = decodeURIComponent(last);
  } catch {
    // keep it as it is
  }
  return (name || url.hostname).slice(0, 120);
}

/** YouTube and normal web links play straight from the web for everyone; local links are sent peer to peer. */
/** known: the link came from the free films list, so it is a video; skip the slow check that loads it first. */
async function addLink(raw: string, known = false): Promise<void> {
  if (!requirePro('Watching from a link (YouTube, the web or a local one) is part of Pro.')) return;
  const text = raw.trim();
  const ytId = youtubeId(text);
  let url: URL | null = null;
  try {
    url = new URL(text);
  } catch {
    // checked below
  }
  if (!ytId && (!url || (url.protocol !== 'https:' && url.protocol !== 'http:'))) {
    toast('That is not a link. Paste one that starts with http:// or https://', 'error');
    return;
  }
  if (!ytId && url && isLocalAddress(url.hostname)) {
    await addSource(() => LinkSource.open(text), (id) => rememberLink(id, text));
    return;
  }
  if (busy) return;
  busy = true;
  setBusy(true);
  let viaHelper = false;
  let sendAhead: LinkSource | null = null;
  try {
    await roomReady;
    if (!party.mayAddMovie()) {
      toast('Only the captain can add movies in this room. Ask them, or ask them to turn on Everyone can add movies.', 'error');
      return;
    }
    // `break decide` hands the link to addSource below, after busy is released (a `return` here would skip it).
    decide: {
    let meta: MovieMeta;
    if (ytId) {
      const title = await youtubeTitle(ytId);
      meta = { id: `yt-${ytId}`, kind: 'youtube', ytId, url: `https://www.youtube.com/watch?v=${ytId}`, name: title ?? 'YouTube video', size: 0, mime: '', chunkSize: 0 };
    } else {
      const href = url!.href;
      if (href.length > 2000) throw new SourceError('That link is too long to share.');
      if (!known && !(await canPlayDirect(href))) {
        if (url!.protocol === 'http:') {
          viaHelper = true;
          break decide;
        }
        throw new SourceError(NOT_A_VIDEO);
      }
      // A pasted video link the browser may read in pieces is sent ahead like a file. Free films from the list
      // (known) keep streaming from the web: the archive is big and slow to read through one person.
      const piece = known ? null : await LinkSource.tryDirect(href);
      if (piece) {
        sendAhead = piece;
        break decide;
      }
      meta = { id: `web-${await shortHash(href)}`, kind: 'web', url: href, name: nameFromUrl(url!), size: 0, mime: '', chunkSize: 0 };
    }
    await startMovie(meta);
    linkInput.value = '';
    }
  } catch (err) {
    toast(errorText(err), 'error');
  } finally {
    busy = false;
    setBusy(false);
  }
  if (viaHelper) await addSource(() => LinkSource.open(text), (id) => rememberLink(id, text));
  else if (sendAhead) {
    const src = sendAhead;
    await addSource(() => Promise.resolve(src), (id) => rememberLink(id, text));
    linkInput.value = '';
  }
}

function useVideo(): void {
  if (!yt) return;
  yt.destroy();
  yt = null;
  media = player;
  ytHost.hidden = true;
  player.hidden = false;
  clearPlayer();
}

function useYouTube(m: MovieMeta): void {
  if (yt && yt.videoId === m.ytId) return;
  useVideo();
  clearPlayer();
  player.dataset.movie = m.id; // marks a movie as loaded for the rest of the page
  player.hidden = true;
  ytHost.hidden = false;
  const y = new YTMedia(ytHost, m.ytId!);
  yt = y;
  media = y;
  bindMedia(y);
  y.volume = shieldUp ? 0 : Math.min(1, userVolume * duckLevel);
  y.addEventListener('loadedmetadata', () => {
    if (!isLeader()) syncViewer(true);
    renderAll();
  });
  y.addEventListener('yterror', (e) => {
    const detail = (e as CustomEvent<number | string>).detail;
    toast(typeof detail === 'string' ? detail : (YT_ERRORS[detail] ?? `YouTube couldn't play this video (error ${detail}).`), 'error', 10000);
  });
}

const restoreTried = new Set<string>();

/** After a reload: reconnect a remembered link on its own, or offer the remembered file. */
async function restoreSource(m: MovieMeta): Promise<void> {
  if (restoreTried.has(m.id)) return;
  restoreTried.add(m.id);
  const link = recallLink(m.id);
  if (link) {
    try {
      const src = await LinkSource.open(link);
      const id = await fingerprint(src);
      if (id === m.id && party.movie.get()?.id === m.id && !localSource) {
        useLocalSource(src, id);
        toast('Reconnected to your movie link. This device is sending it again.', 'ok');
        queueMovie(m);
        return;
      }
      src.dispose();
    } catch {
      // Link not reachable right now; maybe a remembered file works.
    }
  }
  const handle = await recallFile(m.id);
  if (!handle || localSource) return;
  try {
    if ((await handle.queryPermission({ mode: 'read' })) === 'granted') {
      await useHandle(handle, m.id, false);
      return;
    }
  } catch {
    // fall back to the button
  }
  resumeHandle = handle;
  renderControls();
  toast('This device has the movie file. Click "Keep sending from this device" so it is not downloaded again.');
}

async function useHandle(handle: FileHandle, movieId: string, ask: boolean): Promise<void> {
  if (ask && (await handle.requestPermission({ mode: 'read' })) !== 'granted') {
    throw new Error('The browser was not allowed to open the file. Pick it again instead.');
  }
  let file: File;
  try {
    file = await handle.getFile();
  } catch {
    resumeHandle = null;
    renderControls();
    throw new Error("Couldn't find the movie file anymore (moved or renamed?). Pick it again instead.");
  }
  await addSource(
    () => new FileSource(file),
    (id) => {
      if (id === movieId) rememberFile(id, handle);
    },
  );
}

/** Uses the system file dialog where available so the file can be remembered across reloads. */
function hookFilePicker(input: HTMLInputElement): void {
  input.closest('label')?.addEventListener('click', (e) => {
    if (!canRememberFiles() || busy || e.target === input) return;
    e.preventDefault();
    pickVideoFile()
      .then((picked) => {
        if (picked) addSource(() => new FileSource(picked.file), (id) => rememberFile(id, picked.handle));
      })
      .catch((err) => toast(errorText(err), 'error'));
  });
}

function useLocalSource(src: ByteSource, id: string): void {
  resumeHandle = null;
  if (localSource && localSource !== src) localSource.dispose();
  localSource = src;
  localSourceId = id;
}

function setBusy(on: boolean): void {
  addCard.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input').forEach((el) => (el.disabled = on));
  addLead.textContent = on
    ? 'Checking the movie…'
    : 'It plays from here and streams to everyone.';
}

// ---------- Playback sync ----------
function expectOwn(type: 'play' | 'pause' | 'seeked', ms: number): void {
  ownEvent[type] = performance.now() + ms;
}

/** Whoever pressed play, pause or seek last leads; everyone else follows them. */
function isLeader(): boolean {
  const pb = party.playback.get();
  return pb ? pb.by === party.selfId : party.isHost();
}

function publishPlayback(): void {
  if (!party.canControl() || !player.dataset.movie) return;
  const prev = party.playback.get();
  const next: Playback = {
    playing: !media.paused,
    pos: media.currentTime,
    at: Date.now(),
    seq: (prev?.seq ?? 0) + 1,
    by: party.selfId,
  };
  offsetFor = party.selfId;
  clockOffset = 0;
  party.playback.set(next).catch(() => undefined);
}

function syncViewer(force = false): void {
  if (!party?.selfId) return;
  const pb = party.playback.get();
  if (!pb || pb.by === party.selfId) return;
  if (offsetFor !== pb.by) return; // clock to the new leader is still being measured
  if (!player.dataset.movie || media.readyState < HTMLMediaElement.HAVE_METADATA) return;
  const leaderNow = Date.now() + clockOffset;
  let target = pb.pos + (pb.playing ? (leaderNow - pb.at) / 1000 : 0);
  if (Number.isFinite(media.duration)) target = Math.min(target, media.duration);
  target = Math.max(0, target);

  if (pb.playing && media.paused) {
    expectOwn('play', 3000);
    media.play().then(
      () => (tapOverlay.hidden = true),
      (err: unknown) => {
        ownEvent.play = 0;
        if (err instanceof DOMException && err.name === 'NotAllowedError') tapOverlay.hidden = false;
      },
    );
  } else if (!pb.playing && !media.paused) {
    expectOwn('pause', 1500);
    media.pause();
  }
  if (media.seeking) return;

  const drift = media.currentTime - target;
  const limit = !pb.playing ? 0.3 : waiting ? 8 : 1.5;
  if (force || Math.abs(drift) > limit) {
    if (Math.abs(drift) > 0.05) {
      expectOwn('seeked', 30000);
      media.currentTime = target;
    }
    media.playbackRate = 1;
    return;
  }
  media.playbackRate = pb.playing && Math.abs(drift) > 0.25 ? (drift > 0 ? 0.93 : 1.07) : 1;
}

/** The leader re-announces if their own playback slipped (for example while buffering). */
function leaderDriftCheck(): void {
  if (!isLeader() || !party.canControl() || media.paused || !player.dataset.movie) return;
  const pb = party.playback.get();
  if (!pb) return publishPlayback();
  const expected = pb.pos + (pb.playing ? (Date.now() - pb.at) / 1000 : 0);
  if (!pb.playing || Math.abs(expected - media.currentTime) > 0.6) publishPlayback();
}

function bindMedia(target: MediaLike): void {
  for (const type of ['play', 'pause', 'seeked'] as const) {
    target.addEventListener(type, () => {
      if (target !== media) return;
      if (performance.now() < ownEvent[type]) {
        ownEvent[type] = 0;
        return;
      }
      if (party?.canControl()) publishPlayback();
    });
  }
  target.addEventListener('playing', () => {
    if (target === media) switchOnPlay();
    if (target === player) checkFormats();
  });
  target.addEventListener('waiting', () => {
    if (target !== media) return;
    waiting = true;
    renderBuffering();
  });
  for (const type of ['playing', 'canplay', 'seeked', 'pause'] as const) {
    target.addEventListener(type, () => {
      if (target !== media) return;
      waiting = false;
      renderBuffering();
    });
  }
  target.addEventListener('ended', () => {
    if (target === media) onMovieEnded();
  });
}
bindMedia(player);
player.addEventListener('error', () => {
  if (!player.dataset.movie || media !== player) return;
  setMyTrouble('format');
  const m = party?.movie.get();
  toast(
    m?.kind === 'web'
      ? "This link stopped playing. The site may block playing its videos elsewhere, or the link expired. Try another link."
      : "This browser can't play this video format. MP4 files (H.264 video, AAC audio) work everywhere; convert MKV files to MP4 first.",
    'error',
    12000,
  );
});

let tickCount = 0;
let lastSessionKey = '';

function tick(): void {
  tickCount++;
  syncViewer();
  watchMyPlayback();
  watchRoomTrouble();
  if (tickCount % 4 === 0) grantTvs(party);
  if (tickCount % 4 === 0) leaderDriftCheck();
  if (tickCount % 2 === 0) {
    renderMovieBar();
    renderBuffering();
  }
  if (tickCount % 6 === 0) renderTiles();
  checkForEnd();
  const sessionKey = `${party?.movie.get()?.id ?? ''}|${media.paused}`;
  if (sessionKey !== lastSessionKey) {
    lastSessionKey = sessionKey;
    updateMediaSession();
  }
}

// ---------- Rendering ----------
function renderAll(): void {
  updateRoomPro();
  renderStatus();
  renderControls();
  renderStage();
  renderMovieBar();
  renderTiles();
}

// ---------- Room name: the captain names the room; everyone sees it at the top and in their room list ----------
const captainNameInput = $<HTMLInputElement>('captain-room-name');
function renderRoomName(): void {
  if (!party?.selfId || document.activeElement === captainNameInput) return;
  captainNameInput.value = party.roomName.get();
  captainNameInput.placeholder = nameOfRoom(party.roomId);
}
captainNameInput.addEventListener('change', () => {
  if (!party?.isHost()) return renderRoomName();
  const name = captainNameInput.value.replace(/\s+/g, ' ').trim().slice(0, 40);
  party.roomName
    .set(name)
    .then(() => toast(name ? `Room named ${name}.` : 'Room name cleared.', 'ok'))
    .catch((err) => toast(errorText(err), 'error'));
});

// ---------- Looking in before joining: who is inside a room, from its invite link ----------
/** Joins the room quietly (no profile, so nobody counts it as aboard), reads who is there, and leaves. */
// Looking in opens this browser's real connection to the room early, without a profile, so nobody counts it as
// aboard. Pressing Join then keeps using that same connection (enterRoom takes it over): two connections from
// one browser to one room confuse the others, and leaving one drops the discovery relays the other uses.
let peekParty: Party | null = null;
/** The look's connection while it waits for the relay list, so Join can take it over even then. */
let peekBirth: { party: Promise<Party> } | null = null;
let peekStop: (() => void) | null = null;
interface Peek {
  names: string[];
  movie: string | null;
  name: string;
  recording: string[];
  accountNames: boolean;
}
/** Looks who is inside. `seen` hears every change, so the first person shows at once and slower ones follow. */
async function peekRoom(id: string, seen: (p: Peek) => void): Promise<Peek | null> {
  let stopped = false;
  peekStop = () => (stopped = true);
  try {
    const birth = { party: fetchTurnServers().then((turn) => new Party(id, turn)) };
    peekBirth = birth;
    const look = await birth.party;
    // Join was pressed meanwhile and took this connection over: it is the room's now, not the look's
    const adopted = peekBirth !== birth;
    if (!adopted) {
      peekBirth = null;
      peekParty = look;
    }
    await look.start();
    // Finding the others takes a few seconds (discovery relays, then a direct link). Names show as they come.
    const until = Date.now() + 15000;
    const now = (): Peek => {
      const inside = [...look.present()]
        .filter((u) => u !== look.selfId)
        .map((u) => look.profiles.get(u))
        .filter((p): p is NonNullable<typeof p> => !!p);
      return {
        names: inside.filter((p) => p.seated !== false).map((p) => p.name),
        movie: look.movie.get()?.name ?? null,
        name: nameOfRoom(id, look.roomName.get()),
        recording: inside.filter((p) => p.rec).map((p) => p.name),
        accountNames: look.accountNames.get() === true,
      };
    };
    let last = '';
    while (Date.now() < until && !stopped) {
      await new Promise((r) => setTimeout(r, 500));
      const p = now();
      const key = JSON.stringify(p);
      if (!p.names.length || key === last || stopped) continue;
      last = key;
      seen(p);
    }
    return now();
  } catch {
    return null;
  } finally {
    peekStop = null;
  }
}
async function showPeek(id: string): Promise<void> {
  const box = $('peek');
  box.hidden = false;
  const show = (seen: Peek): void => {
    if (lobby.hidden) return;
    $('lobby-title').textContent = `You're invited to ${seen.name}`;
    $('peek-line').textContent = seen.names.length
      ? [`${seen.names.length} inside`, seen.movie ? `watching ${seen.movie}` : ''].filter(Boolean).join(', ')
      : 'Nobody is inside yet. You could be the first.';
    $('peek-names').hidden = !seen.accountNames;
    const rec = $('peek-rec');
    rec.hidden = !seen.recording.length;
    rec.textContent = seen.recording.length ? `Being recorded by ${listNames(seen.recording)}. You'll be in the recording if you join.` : '';
    $('peek-people').replaceChildren(
      ...seen.names.slice(0, 12).map((n) => {
        const li = document.createElement('li');
        const dot = document.createElement('span');
        dot.className = 'peek-dot';
        dot.textContent = n.trim().slice(0, 1).toUpperCase() || '?';
        li.append(dot, document.createTextNode(n));
        return li;
      }),
    );
  };
  const seen = await peekRoom(id, show);
  if (seen) show(seen);
  else box.hidden = true;
}

function renderStatus(): void {
  if (!party?.selfId) return;
  renderWaiting();
  rememberRoom();
  renderRecBadge();
  const online = party.online();
  const hostId = party.host.get();
  const hostText = !hostId
    ? 'no captain yet'
    : hostId === party.selfId
      ? 'you are the captain'
      : party.hostOnline()
        ? `captain: ${nameOf(hostId)}`
        : 'the captain left';
  const controlText = party.isHost()
    ? ''
    : party.control.get().everyone
      ? ' · everyone can control'
      : party.canControl()
        ? ' · you can control playback'
        : '';
  // Someone with no profile is only looking in from the start page (peekRoom): not counted as aboard.
  const seen = aboard().size;
  const aboardText = roomProOn ? `${seen} aboard` : `${seen} of ${FREE_SEATS} aboard`;
  const more = document.createElement('span');
  more.className = 'status-more'; // a phone's one row has no room for it; the People panel says the same
  more.textContent = ` · ${hostText}${controlText}`;
  statusEl.replaceChildren(`${nameOfRoom(party.roomId, party.roomName.get())} · ${aboardText}`, more);
  const hands = [...online].filter((id) => (id === party.selfId ? handUp : party.profiles.get(id)?.hand)).length;
  peopleCount.textContent = hands ? `${seen} ✋${hands}` : String(seen);
  hostBanner.hidden = party.isHost() || party.hostOnline();
  watchForCaptain();
  hostBanner.querySelector('span')!.textContent = hostId ? 'The captain left.' : 'Nobody is captain yet.';
}

/**
 * With the captain gone for a while, the room picks a new one by itself: the one aboard with the lowest id, the same
 * pick on every screen, so only that one takes the wheel. The room's maker takes it back on rejoining.
 */
let captainWait: number | undefined;
function watchForCaptain(): void {
  if (!party?.selfId || party.hostOnline() || party.isWaiting(party.selfId)) {
    window.clearTimeout(captainWait);
    captainWait = undefined;
    return;
  }
  if (captainWait !== undefined) return;
  const joined = party;
  captainWait = window.setTimeout(() => {
    captainWait = undefined;
    if (party !== joined || joined.hostOnline()) return;
    const next = [...aboard()].filter((id) => !joined.isWaiting(id)).sort()[0];
    if (next === joined.selfId) joined.host.set(joined.selfId).catch(() => undefined);
    else watchForCaptain();
  }, CAPTAIN_WAIT_MS);
}
const CAPTAIN_WAIT_MS = 10000;

function renderControls(): void {
  if (!party?.selfId) return; // a button pressed while still connecting: drawn once the room is there
  const host = party.isHost();
  const control = party.canControl();
  const m = party.movie.get();
  const fileMovie = !!m && (!m.kind || m.kind === 'file');
  player.controls = false; // the bar on the movie (#movie-controls) replaces the browser's own
  viewerControls.hidden = control;
  changeMovieBtn.hidden = !party.mayAddMovie() || !m;
  everyoneRow.hidden = !host;
  renderCaptainTools(host);
  $('pip-btn').textContent = pipWindow ? 'Bring back' : 'Pop out';
  popoutBtn.classList.toggle('on', !!pipWindow);
  popoutBtn.title = pipWindow ? 'Bring it back from the pop-out' : 'Pop out: keep the movie or the call in a small window on top';
  popoutBtn.setAttribute('aria-label', pipWindow ? 'Close the pop-out' : 'Pop out');
  resumeBtn.hidden = !resumeHandle || !m || (!!localSource && localSourceId === m.id);
  everyoneCheck.checked = party.control.get().everyone;
  addCaptionsBtn.hidden = !control || !m || m.kind === 'youtube';
  deleteNowBtn.disabled = !(m && canDeleteCopy(m));
  deleteNowBtn.textContent =
    m && fileMovie && localSource && localSourceId === m.id
      ? 'Nothing to delete (it plays from your own file)'
      : 'Delete the movie from this device now';
  const caps = party.captions.get();
  ccBtn.hidden = !caps;
  ccSize.hidden = !caps || !captionsOn;
  ccBtn.textContent = captionsOn ? 'Captions on' : 'Captions off';
  ccBtn.classList.toggle('on', captionsOn);
  ccShift.hidden = !caps || !captionsOn || !control;
  ccShift.value = String(captionShift());
  renderUpNext();
  camsBtn.textContent = floatWanted() ? 'Hide cameras on video' : 'Cameras on video';
  camsBtn.classList.toggle('on', floatWanted());
  addDeviceBtn.hidden =
    !fileMovie ||
    !m || (!!localSource && localSourceId === m.id) || (!!store && store.meta.id === m.id && store.complete);
  scribe?.micChanged();
  micBtn.innerHTML = micOn ? ICONS.mic : ICONS.micOff;
  camBtn.innerHTML = camOn ? ICONS.cam : ICONS.camOff;
  micBtn.classList.toggle('off', !micOn);
  camBtn.classList.toggle('off', !camOn);
  micBtn.setAttribute('aria-label', micOn ? 'Mute mic' : 'Unmute mic');
  camBtn.setAttribute('aria-label', camOn ? 'Turn camera off' : 'Turn camera on');
  micBtn.disabled = !localStream?.getAudioTracks().length;
  handBtn.classList.toggle('on', !!handUp);
  handBtn.setAttribute('aria-label', handUp ? 'Lower your hand' : 'Raise your hand');
  handBtn.title = handUp ? 'Lower your hand' : 'Raise your hand';
  shareBtn.innerHTML = ICONS.screen;
  shareBtn.classList.toggle('on', !!screenStream);
  shareBtn.setAttribute('aria-label', screenStream ? 'Stop sharing your screen' : 'Share your screen');
  shareBtn.title = screenStream ? 'Stop sharing your screen' : 'Share your screen';
  shareBtn.hidden = !navigator.mediaDevices?.getDisplayMedia;
  camBtn.disabled = !navigator.mediaDevices?.getUserMedia || camBusy;
  muteMovieBtn.innerHTML = media.muted ? ICONS.speakerOff : ICONS.speaker;
}

function renderStage(): void {
  const m = party.movie.get();
  if (m) addOpen = false;
  renderCall();
  placeScreens();
  moviebar.hidden = !m;
  $('dock-movie').hidden = !m;
  if (!m) closeMovieMenu();
  const adder = party.mayAddMovie();
  addOptions.hidden = !adder;
  sitesBlock.hidden = !adder;
  addLead.hidden = !adder;
  waitingNote.hidden = adder;
  addTitle.textContent = adder ? 'Add a movie' : 'No movie yet';
  if (!m) tapOverlay.hidden = true;
  renderViz();
  renderStageGame();
  deletedNote.hidden = !(m && deletedFor === m.id && !localSource);
  renderBuffering();
}

function renderBuffering(): void {
  const pb = party?.playback.get();
  const blank = !!player.dataset.movie && media.readyState < HTMLMediaElement.HAVE_CURRENT_DATA;
  const stalled = waiting && !!player.dataset.movie && (pb?.playing || !media.paused);
  bufferingEl.hidden = !(blank || stalled);
  bufferingEl.textContent = blank
    ? `Getting this part of the movie${pb ? ` (${formatDuration(pb.pos)})` : ''}…`
    : 'Getting the next part of the movie…';
}

function renderMovieBar(): void {
  const m = party.movie.get();
  if (!m) return;
  movieName.textContent = m.name;
  if (m.kind === 'web' || m.kind === 'youtube') {
    progressWrap.hidden = true;
    let site = 'the web';
    try {
      site = new URL(m.url ?? '').hostname;
    } catch {
      // keep the general wording
    }
    movieSub.textContent =
      m.kind === 'youtube'
        ? "YouTube · everyone streams it from YouTube, in sync. It loads as you watch and can't be saved ahead (YouTube doesn't allow it)."
        : `Web link · everyone streams it from ${site}, in sync. It loads as you watch.`;
    return;
  }
  progressWrap.hidden = false;
  if (deletedFor === m.id && !localSource) {
    movieSub.textContent = 'Deleted from this device';
    progressFill.style.width = '0%';
    return;
  }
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

// ---------- Per-person actions: a few on the camera on hover, all of them in the People panel ----------
let pinnedId: string | null = null;

function actionButton(text: string, icon: string, title: string, run: () => void, extra = ''): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `make-host${extra ? ` ${extra}` : ''}`;
  b.textContent = text;
  b.dataset.icon = icon;
  b.title = title;
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    run();
  });
  return b;
}

function muteUser(userId: string): void {
  const peers = party.peerIdsOf(userId);
  if (!peers.length) return toast(`Can't reach ${nameOf(userId)} right now.`, 'error');
  party.hostCmd
    .send({ type: 'mute' }, { target: peers })
    .then(() => toast(`Muted ${nameOf(userId)}.`, 'ok'))
    .catch((e) => toast(errorText(e), 'error'));
}

// ---------- Waiting room: newcomers wait until the captain lets them in ----------
const waitingScreen = $('waiting-screen');
const waitingCheck = $<HTMLInputElement>('waiting-check');
const eachCheck = $<HTMLInputElement>('waiting-each-check');
const knockCard = $('knock-card');
let wasWaiting = false;
let mutedForWaiting = false;
const knockSeen = new Set<string>();

const KNOCK = [660, 880];
const HAND_UP = [523, 659, 784];
/** Soft notes one after another: a two note knock for the waiting room, three rising ones for a raised hand. */
function playChime(notes: number[] = KNOCK): void {
  try {
    ensureAudio();
    const ctx = audioCtx;
    if (!ctx) return;
    const t = ctx.currentTime;
    notes.forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0, t + i * 0.16);
      gain.gain.linearRampToValueAtTime(0.12, t + i * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.16 + 0.4);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + i * 0.16);
      osc.stop(t + i * 0.16 + 0.42);
    });
  } catch {
    // No sound is fine: the card still shows.
  }
}

// The captain's device remembers the waiting room switch (for good, every room) and who was let in (per room),
// so after everyone leaves and the room starts again, the waiting room is back on and people already let in
// come straight back in. A person is known by their browser (the same browser keeps the same id).
const WAITING_KEY = 'opi-waiting-on';
const admittedKey = () => `opi-admitted:${party.roomId}`;
let waitingRestored = false;
function rememberWaitingRoom(): void {
  const each = !waitingRestored && localStorage.getItem(WAITING_KEY) === 'on' && localStorage.getItem(EACH_KEY) === 'on';
  if (each && party.waitEach.get() !== true) party.waitEach.set(true).catch(() => undefined);
  if (each || party.waitEach.get() === true) return everyoneWaits();
  let saved: string[] = [];
  try {
    saved = JSON.parse(localStorage.getItem(admittedKey()) || '[]');
  } catch {
    saved = [];
  }
  const now = party.admitted.get();
  const merged = [...new Set([...saved, ...now])].slice(-300);
  if (merged.length !== now.length) {
    party.admitted.set(merged).catch(() => undefined);
    return; // the change comes back here
  }
  if (merged.length !== saved.length) localStorage.setItem(admittedKey(), JSON.stringify(merged));
  if (!waitingRestored) {
    waitingRestored = true;
    if (localStorage.getItem(WAITING_KEY) === 'on' && party.waitingRoom.get() !== true) {
      const here = [...party.present()];
      party.admitted
        .set([...new Set([...merged, ...here])])
        .then(() => party.waitingRoom.set(true))
        .catch(() => undefined);
    }
  }
}

// "Every time": being let in counts for one visit. A visit is known by its connection id, which stays the same through a
// short drop of the network and is new each time someone opens the room.
const EACH_KEY = 'opi-waiting-each';
const visitsKey = () => `opi-visits:${party.roomId}`;
function visits(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(visitsKey()) || '[]');
    return new Set(Array.isArray(v) ? v : []);
  } catch {
    return new Set();
  }
}
function allowVisits(ids: Iterable<string>): void {
  const ok = visits();
  for (const id of ids) for (const p of party.peerIdsOf(id)) ok.add(p);
  localStorage.setItem(visitsKey(), JSON.stringify([...ok].slice(-300)));
}
/** On the captain's device: only people whose visit was let in stay on the list, so whoever leaves has to ask again. */
function everyoneWaits(): void {
  const now = party.admitted.get();
  if (!waitingRestored) {
    waitingRestored = true;
    const here = [...party.present()];
    // Taking over as captain, or opening a room that starts again: whoever is inside already stays in
    if (localStorage.getItem(visitsKey()) === null) allowVisits(party.waitingRoom.get() === true ? here.filter((id) => now.includes(id)) : here);
    if (party.waitingRoom.get() !== true) party.waitingRoom.set(true).catch(() => undefined);
  }
  const ok = visits();
  const may = [...party.present()].filter((id) => id === party.selfId || (party.peerIdsOf(id).length > 0 && party.peerIdsOf(id).every((p) => ok.has(p))));
  if (may.length === now.length && may.every((id) => now.includes(id))) return;
  for (const id of now) if (!may.includes(id)) knockSeen.delete(id); // the next knock is heard again
  party.admitted.set(may).catch(() => undefined);
}

function letIn(ids: string[]): void {
  if (party.waitEach.get() === true) allowVisits(ids);
  const now = party.admitted.get();
  party.admitted.set([...now.filter((u) => !ids.includes(u)), ...ids]).catch((e) => toast(errorText(e), 'error'));
}

function turnAway(userId: string): void {
  party.removed.set([...party.removed.get().filter((u) => u !== userId), userId]).catch((e) => toast(errorText(e), 'error'));
}

/** Says joined in the chat for people the captain just let in. */
function announceLetIn(): void {
  for (const id of party.online()) {
    if (id === party.selfId || announced.has(id) || !party.profiles.get(id)) continue;
    announced.add(id);
    systemMessage(`${nameOf(id)} joined`);
  }
}

function renderWaiting(): void {
  if (!party?.selfId) return;
  const me = party.isWaiting(party.selfId);
  waitingScreen.hidden = !me;
  document.body.classList.toggle('in-waiting', me);
  const cam = $<HTMLVideoElement>('waiting-cam');
  if (me && cam.srcObject !== localStream) cam.srcObject = localStream;
  // Nothing from the room plays while waiting
  if (me && !player.muted) {
    player.muted = true;
    mutedForWaiting = true;
  }
  if (!me && wasWaiting) {
    if (mutedForWaiting) player.muted = false;
    mutedForWaiting = false;
    cam.srcObject = null;
    toast("You're in. Welcome aboard.", 'ok');
  }
  wasWaiting = me;

  // The captain's side: the switch, the list in the People panel and the card that asks
  const host = party.isHost();
  if (host) {
    rememberWaitingRoom();
    rememberAccountNames();
  }
  namesCheck.checked = party.accountNames.get() === true;
  waitingCheck.checked = party.waitingRoom.get() === true;
  eachCheck.checked = party.waitEach.get() === true;
  eachCheck.closest('label')!.hidden = !waitingCheck.checked;
  const waiting = host ? party.waiting().filter((id) => party.profiles.get(id)) : [];
  $('waiting-list').hidden = waiting.length === 0;
  $('waiting-count').textContent = `Waiting to join (${waiting.length})`;
  $('waiting-people').replaceChildren(
    ...waiting.map((id) => {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.className = 'waiting-name';
      name.textContent = nameOf(id);
      const yes = document.createElement('button');
      yes.type = 'button';
      yes.className = 'btn primary mini';
      yes.textContent = 'Let in';
      yes.addEventListener('click', () => letIn([id]));
      const no = document.createElement('button');
      no.type = 'button';
      no.className = 'btn ghost mini';
      no.textContent = 'Turn away';
      no.addEventListener('click', () => turnAway(id));
      li.append(name, yes, no);
      return li;
    }),
  );
  knockCard.hidden = waiting.length === 0;
  if (waiting.length) {
    const first = waiting[0];
    knockCard.dataset.user = first;
    $('knock-text').textContent =
      waiting.length === 1 ? `${nameOf(first)} wants to join` : `${nameOf(first)} and ${waiting.length - 1} more want to join`;
    $('knock-all').hidden = waiting.length < 2;
    for (const id of waiting) {
      if (knockSeen.has(id)) continue;
      knockSeen.add(id);
      playChime();
    }
  }
}

$('knock-in').addEventListener('click', () => {
  const id = knockCard.dataset.user;
  if (id) letIn([id]);
});
$('knock-away').addEventListener('click', () => {
  const id = knockCard.dataset.user;
  if (id) turnAway(id);
});
$('knock-all').addEventListener('click', () => letIn(party.waiting()));
$('waiting-leave').addEventListener('click', () => void leaveRoom());
waitingCheck.addEventListener('change', () => {
  if (!party?.isHost()) {
    waitingCheck.checked = party?.waitingRoom.get() === true;
    return;
  }
  const on = waitingCheck.checked;
  // The switch stays as the captain left it, for every room they captain, until they turn it off.
  if (on) localStorage.setItem(WAITING_KEY, 'on');
  else {
    localStorage.removeItem(WAITING_KEY);
    localStorage.removeItem(EACH_KEY);
    if (party.waitEach.get()) party.waitEach.set(false).catch(() => undefined);
  }
  // Everyone here now stays in; only people who arrive later wait
  const ready = on ? party.admitted.set([...new Set([...party.admitted.get(), ...party.present()])]) : Promise.resolve();
  ready
    .then(() => party.waitingRoom.set(on))
    .then(() => toast(on ? 'Waiting room on. New people wait until you let them in.' : 'Waiting room off. Anyone with the link comes straight in.', 'ok'))
    .catch((e) => toast(errorText(e), 'error'));
});

eachCheck.addEventListener('change', () => {
  if (!party?.isHost()) {
    eachCheck.checked = party?.waitEach.get() === true;
    return;
  }
  const on = eachCheck.checked;
  if (on) {
    localStorage.setItem(EACH_KEY, 'on');
    localStorage.removeItem(admittedKey());
    // Whoever is in the room now stays; people still waiting keep waiting
    allowVisits([...party.present()].filter((id) => !party.isWaiting(id)));
  } else localStorage.removeItem(EACH_KEY);
  party.waitEach
    .set(on)
    .then(() => toast(on ? 'Everyone waits every time they join, also people you let in before.' : 'People you let in come straight back in next time.', 'ok'))
    .catch((e) => toast(errorText(e), 'error'));
});

// ---------- Names: from the Google account, your own, or the captain's rule ----------
const namesCheck = $<HTMLInputElement>('account-names-check');
const NAMES_KEY = 'opi-account-names';
/** The name on the signed-in Google account; without one, the part of the email before the @, tidied up. */
function accountName(): string {
  const me = accountNow();
  if (!me) return '';
  const given = cleanName(me.name);
  if (given) return given.slice(0, 24).trim();
  const part = (me.email ?? '').split('@')[0].split('+')[0];
  const words = part.replace(/\d+$/, '').split(/[._-]+/).filter(Boolean).join(' ');
  return capitalize(words || part).slice(0, 24).trim();
}
/** Puts the right name on you, and tells the room when it changed. */
function applyName(): boolean {
  if (!party?.selfId || tvMode) return false;
  const next = (party.accountNames.get() === true && accountName()) || typedName;
  const changed = !!next && next !== myName;
  if (changed) myName = next;
  publishProfileNow();
  renderAll();
  renderPeople();
  renderProfile();
  return changed;
}
function onAccountNames(): void {
  const on = party.accountNames.get() === true;
  const changed = applyName();
  if (on && changed && !party.isHost()) toast(`The captain shows account names here, so you are ${myName}. Your email is not shown.`, undefined, 8000);
}
/** The captain's switch stays as they left it, for every room they captain. */
function rememberAccountNames(): void {
  if (namesRestored) return;
  namesRestored = true;
  if (localStorage.getItem(NAMES_KEY) === 'on' && party.accountNames.get() !== true) party.accountNames.set(true).catch(() => undefined);
}
namesCheck.addEventListener('change', () => {
  if (!party?.isHost()) {
    namesCheck.checked = party?.accountNames.get() === true;
    return;
  }
  const on = namesCheck.checked;
  if (on) localStorage.setItem(NAMES_KEY, 'on');
  else localStorage.removeItem(NAMES_KEY);
  party.accountNames
    .set(on)
    .then(() => toast(on ? 'Everyone signed in now shows their Google account name.' : 'Everyone shows the name they picked.', 'ok'))
    .catch((e) => toast(errorText(e), 'error'));
});
function pickName(wanted: string): void {
  const name = cleanName(wanted).slice(0, 24);
  if (!name || name === typedName) return renderProfile();
  typedName = name;
  localStorage.setItem('wp-name', name);
  nameInput.value = name;
  applyName();
  if (myName === name) toast(`You are ${name} now.`, 'ok');
}
const profileNameInput = $<HTMLInputElement>('profile-name-input');
profileNameInput.addEventListener('change', () => pickName(profileNameInput.value));
profileNameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') profileNameInput.blur(); // which saves it
});
$('profile-use-account').addEventListener('click', () => pickName(accountName()));

/** Set when you press Sign in, so your name is filled in once Google comes back, also after a full page trip there. */
const FRESH_KEY = 'opi-fresh-signin';
/** On the start page: a fresh sign-in fills in your name, and so does an empty box. You can still change it. */
function nameFromAccount(): void {
  const name = accountName();
  if (!name) return;
  const fresh = sessionStorage.getItem(FRESH_KEY) === '1';
  sessionStorage.removeItem(FRESH_KEY);
  if (!lobby.hidden && (fresh || !nameInput.value.trim())) nameInput.value = name;
}

function removeUser(userId: string): void {
  if (!confirm(`Remove ${nameOf(userId)} from the room? They can't come back with this link.`)) return;
  const c = party.control.get();
  Promise.all([
    party.removed.set([...party.removed.get().filter((u) => u !== userId), userId]),
    c.users.includes(userId) ? party.control.set({ everyone: c.everyone, users: c.users.filter((u) => u !== userId) }) : null,
  ]).catch((e) => toast(errorText(e), 'error'));
}

function togglePin(userId: string): void {
  pinnedId = pinnedId === userId ? null : userId;
  renderTiles();
}

/** On the camera itself: Pin for everyone, plus Mute and Kick for the captain. Shown on hover. */
function quickActions(userId: string, self: boolean, host: boolean, profile: Profile | null): HTMLElement {
  const box = document.createElement('div');
  box.className = 'tile-quick';
  const pinned = pinnedId === userId;
  const pin = actionButton(pinned ? 'Unpin' : 'Pin', 'bookmark', pinned ? 'Unpin this camera' : 'Pin: keep this camera first and bigger, on your screen only', () => togglePin(userId), `pin${pinned ? ' on' : ''}`);
  pin.setAttribute('aria-pressed', String(pinned));
  box.append(pin);
  if (host && !self) {
    if (profile?.mic) box.append(actionButton('Mute', 'micOff', 'Turn their mic off. They can turn it back on.', () => muteUser(userId), 'quick-mute'));
    box.append(actionButton('Kick', 'door', 'Remove them from the room', () => removeUser(userId), 'danger quick-kick'));
  }
  return box;
}

/** Everything you can do about one person, for their row in the People panel. */
function personActions(userId: string, self: boolean, host: boolean, profile: Profile | null): HTMLElement {
  const actions = document.createElement('div');
  actions.className = 'tile-actions';
  const pinned = pinnedId === userId;
  actions.append(actionButton(pinned ? 'Unpin' : 'Pin', 'bookmark', 'Keep this camera first and bigger, on your screen only', () => togglePin(userId), `pin${pinned ? ' on' : ''}`));
  if (!self) {
    const hidden = hiddenCams.has(userId);
    actions.append(
      actionButton(hidden ? 'Show them' : 'Hide them', hidden ? 'eye' : 'eyeOff', hidden ? 'Put this person back on your screen' : 'Take this person off your screen (yours only). You still hear them.', () => {
        if (hidden) hiddenCams.delete(userId);
        else hiddenCams.add(userId);
        saveHiddenCams();
        renderTiles();
      }, 'hide-cam'),
    );
    // addHushButton builds its own button row; take just the button out of it.
    const holder = document.createElement('div');
    addHushButton(userId, holder);
    const hush = holder.querySelector('.hush');
    if (hush) actions.append(hush);
  }
  if (!self && isOwner() && !profile?.tv) {
    // Pro switch for this person (only the owner sees it): on gives them a gift, off takes it back.
    const given = givenPro()[userId];
    if (!given && profile?.pro) {
      const own = document.createElement('span');
      own.className = 'pro-own';
      own.textContent = 'Has Pro';
      own.title = 'They have Pro of their own (a code or a payment), which only they can remove.';
      actions.append(own);
    } else {
      const b = actionButton(given ? 'Pro on' : 'Pro off', 'sparkles', given ? 'Pro is on for them, from you. Press to take it back.' : 'Give them Pro (only you can). It turns on when they sign in with Google.', () => (given ? takeProFrom(userId) : giveProTo(userId)), `give-pro${given ? ' on' : ''}`);
      b.setAttribute('role', 'switch');
      b.setAttribute('aria-checked', String(!!given));
      actions.append(b);
    }
  }
  if (host && !self) {
    const control = party.control.get();
    if (!control.everyone) {
      const has = control.users.includes(userId);
      actions.append(
        actionButton(has ? 'Remove control' : 'Give control', 'play', has ? 'Stop them from playing, pausing and seeking' : 'Let them play, pause and seek', () => {
          const users = has ? control.users.filter((u) => u !== userId) : [...control.users, userId];
          party.control.set({ everyone: control.everyone, users }).catch((e) => toast(errorText(e), 'error'));
        }),
      );
    }
    actions.append(
      actionButton('Make captain', 'crown', 'Make them the captain', () => {
        if (confirm(`Make ${nameOf(userId)} the captain? They get full control, including changing the movie.`)) {
          gaveWheelTo = userId;
          party.host.set(userId).catch((e) => toast(errorText(e), 'error'));
        }
      }),
    );
    if (profile?.hand) {
      actions.append(
        actionButton('Lower hand', 'hand', 'Lower their hand', () => {
          const peers = party.peerIdsOf(userId);
          if (peers.length) party.hostCmd.send({ type: 'lower-hand' }, { target: peers }).catch(() => undefined);
        }),
      );
    }
    if (profile?.mic) actions.append(actionButton('Mute mic', 'micOff', 'Turn their mic off. They can turn it back on.', () => muteUser(userId)));
    actions.append(actionButton('Remove', 'door', 'Remove them from the room', () => removeUser(userId), 'danger'));
  }
  return actions;
}

// ---------- People button and panel ----------
const peopleFab = $<HTMLButtonElement>('people-fab');
const peopleList = $('people-list');
function peopleOpen(): boolean {
  return app.classList.contains('people-open');
}
function setPeopleOpen(open: boolean): void {
  // Two floating panels would overlap in Cameras only; the big screen's side panel can stay.
  if (open && app.dataset.layout === 'meet' && chatIsOpen()) setChatOpen(false);
  app.classList.toggle('people-open', open);
  peopleFab.classList.toggle('open', open);
  peopleFab.setAttribute('aria-expanded', String(open));
  peopleFab.setAttribute('aria-label', open ? 'Close People' : 'People');
  if (open) renderPeople();
}
peopleFab.addEventListener('click', () => {
  setPeopleOpen(!peopleOpen());
  peopleFab.classList.remove('burst');
  void peopleFab.offsetWidth;
  peopleFab.classList.add('burst');
});
peopleFab.addEventListener('animationend', (e) => {
  if (e.animationName === 'fab-burst') peopleFab.classList.remove('burst');
});
$('people-close').addEventListener('click', () => setPeopleOpen(false));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && peopleOpen()) setPeopleOpen(false);
});
document.addEventListener('pointerdown', (e) => {
  if (!peopleOpen()) return;
  const t = e.target as Element | null;
  if (t?.closest('.people-sheet, .people-fab, dialog')) return;
  setPeopleOpen(false);
});

/**
 * How much of the current movie someone holds on their device, 0 to 1. Null when the movie isn't sent
 * ahead in pieces (YouTube and web links play straight from the web).
 */
function haveFraction(userId: string, profile: Profile | null): number | null {
  const m = party.movie.get();
  if (!m || (m.kind && m.kind !== 'file') || !m.size || !m.chunkSize) return null;
  if (m.by === userId || profile?.full) return 1;
  if (!profile || profile.movieId !== m.id) return 0;
  const total = Math.ceil(m.size / m.chunkSize);
  const have = profile.ranges.reduce((n, [a, b]) => n + (b - a + 1), 0); // ranges are inclusive
  return Math.min(1, have / total);
}

/** "Has 45% of the movie" with a thin bar, for the People list. */
function haveLine(userId: string, have: number): HTMLElement {
  const line = document.createElement('div');
  line.className = 'person-have';
  const bar = document.createElement('span');
  bar.className = 'have-bar';
  const fill = document.createElement('i');
  fill.style.width = `${Math.round(have * 100)}%`;
  bar.append(fill);
  const label = document.createElement('span');
  const presenter = party.movie.get()?.by === userId;
  label.textContent = presenter ? 'Sending the movie' : have >= 1 ? 'Has the whole movie' : `Has ${Math.floor(have * 100)}% of the movie`;
  line.append(bar, label);
  return line;
}

/** Who shows in the room: everyone online except people only looking in from the invite page (they have no profile). */
function aboard(): Set<string> {
  return new Set([...party.online()].filter((id) => id === party.selfId || party.profiles.get(id)));
}

function renderPeople(): void {
  if (!party?.selfId) return;
  if (peopleList.querySelector('input[type=range]:active')) return; // someone's volume is being dragged
  // The list is drawn anew: whoever is on it with the keyboard stays where they were
  const held = peopleList.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
  const heldBy = held?.closest('li')?.dataset.person;
  const heldName = held && (held.getAttribute('aria-label') || held.textContent); // by name: buttons come and go
  const online = aboard();
  const host = party.isHost();
  const hostId = party.host.get();
  const ids = [party.selfId, ...[...online].filter((id) => id !== party.selfId)];
  peopleList.replaceChildren(
    ...ids.map((userId) => {
      const self = userId === party.selfId;
      const profile: Profile | null = self ? myProfile() : party.profiles.get(userId);
      const row = document.createElement('li');
      row.className = `person${self ? ' self' : ''}`;
      row.dataset.name = self ? myName : nameOf(userId);
      row.dataset.person = userId;
      const head = document.createElement('div');
      head.className = 'person-head';
      const avatar = document.createElement('span');
      avatar.className = 'person-avatar';
      avatar.textContent = (self ? myName : nameOf(userId)).slice(0, 1).toUpperCase();
      const name = document.createElement('span');
      name.className = 'person-name';
      name.textContent = self ? `${myName} (you)` : nameOf(userId);
      head.append(avatar, name);
      const bars = netBars(profile?.net);
      if (bars) head.append(bars);
      const tags: string[] = [];
      if (userId === hostId) tags.push('Captain');
      if (profile?.pro) tags.push('Pro');
      if (party.accountNames.get() === true && profile && !profile.acct && !profile.tv) tags.push('Typed name');
      if (profile?.hand) tags.push('Hand up');
      if (profile && !profile.mic) tags.push('Mic off');
      if (mutedForMe.has(userId)) tags.push('Muted for you');
      if (tags.length) {
        const tagEl = document.createElement('span');
        tagEl.className = 'person-tags';
        tagEl.textContent = tags.join(' · ');
        head.append(tagEl);
      }
      row.append(head);
      const have = haveFraction(userId, profile);
      if (have !== null) row.append(haveLine(userId, have));
      row.append(personActions(userId, self, host, profile));
      if (!self && canSetVoice && !mutedForMe.has(userId)) row.append(voiceLine(userId));
      return row;
    }),
  );
  if (heldName) {
    const row = [...peopleList.children].find((r) => (r as HTMLElement).dataset.person === heldBy);
    [...(row?.querySelectorAll<HTMLElement>('button, input') ?? [])].find((e) => (e.getAttribute('aria-label') || e.textContent) === heldName)?.focus({ preventScroll: true });
  }
}

function renderTiles(): void {
  if (!party?.selfId) return;
  const online = aboard();
  if (pinnedId && !online.has(pinnedId)) pinnedId = null;
  const base = [party.selfId, ...[...online].filter((id) => id !== party.selfId)];
  const order = pinnedId ? [pinnedId, ...base.filter((id) => id !== pinnedId)] : base;
  const hostId = party.host.get();
  const host = party.isHost();
  const m = party.movie.get();

  for (const [id, t] of tiles) {
    if (!online.has(id)) {
      t.el.remove();
      tiles.delete(id);
      dropMeter(id);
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
      video.muted = self || shieldUp || mutedForMe.has(userId);
      video.volume = voiceOf(userId);
      el.append(video);
      t = { el, video, stream: null };
      tiles.set(userId, t);
    }
    if (tilesEl.children[i] !== t.el) tilesEl.insertBefore(t.el, tilesEl.children[i] ?? null);

    const profile: Profile | null = self ? myProfile() : party.profiles.get(userId);
    const stream = tvMode ? null : self ? (fxPreview ?? localStream) : (remoteStreams.get(userId) ?? null);
    if (t.stream !== stream) {
      t.stream = stream;
      t.video.srcObject = stream;
      if (stream) t.video.play().catch(() => undefined);
    }
    const showVideo = !!stream && stream.getVideoTracks().length > 0 && (profile?.cam ?? true) && !hiddenCams.has(userId);
    t.video.hidden = !showVideo;
    meterFor(userId, stream);

    const name = self ? `${myName} (you)` : nameOf(userId);
    let progress = '';
    if (m && profile?.movieId === m.id && (!m.kind || m.kind === 'file')) {
      if (profile.full) progress = 'Has movie';
      else {
        const count = Math.ceil(m.size / m.chunkSize);
        const have = profile.ranges.reduce((n, [a, b]) => n + (b - a + 1), 0);
        progress = `${Math.floor((have / count) * 100)}%`;
      }
    }

    if (self && findingYou()) progress = 'Finding you…';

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
    t.el.classList.toggle('pinned', pinnedId === userId);
    // Hidden means gone from your screen, not a blank box: bring them back from the People panel. Sound stays.
    t.el.classList.toggle('gone', !self && hiddenCams.has(userId));
    sub.append(quickActions(userId, self, host, profile));
    const label = document.createElement('div');
    label.className = 'label';
    const nameEl = document.createElement('span');
    nameEl.className = 'name';
    nameEl.textContent = name;
    label.append(nameEl);
    if (profile?.pro) {
      const pill = document.createElement('span');
      pill.className = 'pro-pill';
      pill.setAttribute('role', 'img');
      pill.setAttribute('aria-label', 'Has Pro');
      pill.title = 'Has Pro, which covers the whole room';
      label.append(pill);
    }
    if (userId === hostId) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = 'Captain';
      badge.dataset.icon = 'crown';
      badge.title = 'Captain';
      label.append(badge);
    } else if (party.canControl(userId) && !party.control.get().everyone) {
      const badge = document.createElement('span');
      badge.className = 'pill control';
      badge.textContent = 'can control';
      badge.dataset.icon = 'play';
      badge.title = 'Can control the movie';
      label.append(badge);
    }
    if (profile?.hand) {
      const hand = document.createElement('span');
      hand.className = 'pill hand';
      hand.textContent = '✋';
      hand.title = 'Hand raised';
      label.append(hand);
    }
    if (profile && !profile.mic) {
      const muted = document.createElement('span');
      muted.className = 'pill muted-mic';
      muted.textContent = 'muted';
      muted.dataset.icon = 'micOff';
      muted.title = 'Mic is off';
      label.append(muted);
    }
    t.el.append(sub, label);
  });
  renderPeople();
  renderScreens();
  renderFloat();
  renderPipCall();
  refreshCallAudio();
  renderMuteAll();
  announceMarks();
  renderReady();
  renderVote();
  renderMoments();
  renderCall();
}

// ---------- Screen sharing ----------
const screenTiles = new Map<string, { el: HTMLElement; video: HTMLVideoElement; stream: MediaStream }>();

function sharers(): Array<[string, MediaStream]> {
  const online = party.online();
  const list: Array<[string, MediaStream]> = [];
  if (screenStream) list.push([party.selfId, screenStream]);
  for (const [userId, stream] of screenStreams) {
    if (online.has(userId) && party.profiles.get(userId)?.screen !== false) list.push([userId, stream]);
  }
  return list;
}

/**
 * Shared screens you hid, for yourself only: gone from the middle, the cameras and the pop-out until you press Show.
 * The sound goes on (it has its own Mute). A new share is a new choice, so it shows.
 */
const hiddenShares = new Set<string>(JSON.parse(sessionStorage.getItem('wp-hidden-shares') ?? '[]') as string[]);
const shownShares = (): Array<[string, MediaStream]> => sharers().filter((s) => !hiddenShares.has(shareId(s)));
function hideShare(share: [string, MediaStream], hide: boolean): void {
  shareTold?.remove();
  if (hide) hiddenShares.add(shareId(share));
  else hiddenShares.delete(shareId(share));
  sessionStorage.setItem('wp-hidden-shares', JSON.stringify([...hiddenShares].slice(-20)));
  if (document.fullscreenElement?.classList.contains('screen-tile')) void document.exitFullscreen();
  renderScreens();
  renderPipCall();
  renderPipBar();
  repaintMovie();
}

/** This browser wants a tap before it plays sound (an iPhone, or someone who joined without camera and mic). */
let screenSoundWaits = false;
/** A browser that refuses sound refuses the picture with it, and the screen stays black. So: the picture now, sound at the first tap. */
function playScreen(video: HTMLVideoElement, userId: string): void {
  video.play().catch((err) => {
    if (!(err instanceof DOMException) || err.name !== 'NotAllowedError' || video.muted) return;
    video.muted = true;
    video.play().catch(() => undefined);
    if (screenSoundWaits) return;
    screenSoundWaits = true;
    toast(`Tap anywhere to hear ${nameOf(userId)}'s screen.`);
    const hear = (): void => {
      removeEventListener('pointerup', hear);
      removeEventListener('keyup', hear);
      screenSoundWaits = false;
      renderShareLabels();
    };
    addEventListener('pointerup', hear);
    addEventListener('keyup', hear);
  });
}
function renderScreens(): void {
  const shown = shownShares();
  const list = [...shown, ...sharers().filter((s) => !shown.some(([id]) => id === s[0]))]; // hidden ones last
  const keep = new Set(list.map(([id]) => id));
  for (const [id, t] of screenTiles) {
    if (!keep.has(id) || !list.some(([i, s]) => i === id && s === t.stream)) {
      t.el.remove();
      screenTiles.delete(id);
    }
  }
  list.forEach(([userId, stream], i) => {
    let t = screenTiles.get(userId);
    if (!t) {
      const self = userId === party.selfId;
      const el = document.createElement('div');
      el.className = 'screen-tile';
      const video = document.createElement('video');
      video.autoplay = true;
      video.playsInline = true;
      video.muted = self || mutedShares.has(shareId([userId, stream]));
      video.srcObject = stream;
      playScreen(video, userId);
      const label = document.createElement('div');
      label.className = 'screen-label';
      const name = document.createElement('span');
      name.textContent = self ? 'You are sharing your screen' : `${nameOf(userId)}'s screen`;
      const hide = document.createElement('button');
      hide.type = 'button';
      hide.className = 'make-host share-hide';
      hide.dataset.icon = 'eyeOff';
      hide.textContent = 'Hide';
      hide.title = self ? 'Take it off your own screen. The others still see it.' : 'Take it off your screen. The others still see it.';
      hide.addEventListener('click', () => hideShare([userId, stream], true));
      const big = document.createElement('button');
      big.type = 'button';
      big.className = 'make-host';
      big.textContent = 'Full screen';
      big.addEventListener('click', () => {
        // The first shared screen goes on the big screen, with every button still there. Another one goes full by itself.
        if (el.ownerDocument !== document || document.fullscreenElement || shownShares()[0]?.[0] !== userId) return void el.requestFullscreen().catch(() => undefined);
        toggleFullscreen();
        moveShare(true);
      });
      const move = document.createElement('button');
      move.type = 'button';
      move.className = 'make-host share-move';
      move.title = 'Only on your screen';
      move.addEventListener('click', () => moveShare(!stage.classList.contains('share-on-stage')));
      label.append(name);
      if (!self) {
        const mute = document.createElement('button');
        mute.type = 'button';
        mute.className = 'make-host share-mute';
        mute.title = 'Its sound, only for you';
        mute.addEventListener('click', () => muteShare([userId, stream]));
        stream.addEventListener('addtrack', renderShareLabels);
        label.append(mute);
      }
      label.append(hide, move, big);
      if (self && canSteerTab()) label.append(...tabSteerButtons(video));
      if (!self) {
        const note = document.createElement('span');
        note.className = 'screen-note';
        note.textContent = `Only ${nameOf(userId)} can scroll or click it`;
        label.append(note);
      }
      if (self) {
        const stop = document.createElement('button');
        stop.type = 'button';
        stop.className = 'make-host danger';
        stop.textContent = 'Stop sharing';
        stop.addEventListener('click', stopShare);
        label.append(stop);
      }
      el.append(video, label);
      t = { el, video, stream };
      screenTiles.set(userId, t);
    }
    t.el.hidden = i >= shown.length; // still playing, so its sound goes on
    if (screensEl.children[i] !== t.el) screensEl.insertBefore(t.el, screensEl.children[i] ?? null);
  });
  screensEl.hidden = shown.length === 0;
  applyLayout(); // a new share takes the middle; when it ends, your own layout comes back
}

/** On the Big screen with no movie, a shared tab or window fills the screen itself; otherwise it sits with the crew. */
const screensHome = { parent: null as HTMLElement | null, next: null as Node | null };
function placeScreens(): void {
  if (!screensHome.parent) {
    screensHome.parent = screensEl.parentElement;
    screensHome.next = screensEl.nextSibling;
  }
  const onStage = app.dataset.layout !== 'meet' && !gameUp() && !screensEl.hidden && shareTakesStage();
  stage.classList.toggle('share-on-stage', onStage);
  if (onStage && screensEl.parentElement !== stage) stage.append(screensEl);
  else if (!onStage && screensEl.parentElement === stage && screensHome.parent) screensHome.parent.insertBefore(screensEl, screensHome.next);
  renderShareLabels();
}

/** Shares you muted, by person and stream, so a new share starts with its sound on. */
const mutedShares = new Set<string>();
const shareId = ([id, s]: [string, MediaStream]): string => `${id}:${s.id}`;
function muteShare(share: [string, MediaStream]): void {
  const key = shareId(share);
  if (!mutedShares.delete(key)) mutedShares.add(key);
  renderShareLabels();
}
/** The buttons on each shared screen, and the small bar that stands in for one that is aside or hidden. */
function renderShareLabels(): void {
  if (!party?.selfId) return;
  const shown = shownShares();
  const list = sharers();
  const middle = stage.classList.contains('share-on-stage');
  for (const share of list) {
    const t = screenTiles.get(share[0]);
    if (!t) continue;
    const self = share[0] === party.selfId;
    const muted = mutedShares.has(shareId(share));
    t.video.muted = self || muted || screenSoundWaits; // your own shared tab sound would echo
    const mute = t.el.querySelector<HTMLButtonElement>('.share-mute');
    if (mute) {
      mute.hidden = !share[1].getAudioTracks().length;
      mute.textContent = muted ? 'Unmute' : 'Mute';
      mute.dataset.icon = muted ? 'speakerOff' : 'speaker';
      mute.classList.toggle('on', muted);
    }
    const move = t.el.querySelector<HTMLButtonElement>('.share-move');
    if (move) {
      move.hidden = share[0] !== shown[0]?.[0] || !!gameUp();
      move.textContent = middle ? 'Move aside' : 'Put in the middle';
    }
  }
  const gone = list.find((s) => hiddenShares.has(shareId(s)));
  const first = gone ?? shown[0];
  const bar = shareAsideBar;
  bar.hidden = !first || (!gone && (middle || !!gameUp() || app.dataset.layout !== 'big'));
  // Over the picture on the Big screen; in the other layouts it stands where the shared screen would be, with the cameras
  const side = app.dataset.layout !== 'big' && !!screensHome.parent;
  if (side && bar.parentElement !== screensHome.parent) screensHome.parent!.prepend(bar);
  else if (!side && bar.parentElement !== stage) stage.append(bar);
  if (bar.hidden || !first) return;
  bar.classList.toggle('gone', !!gone);
  const whose = first[0] === party.selfId ? 'Your shared screen' : `${nameOf(first[0])}'s screen`;
  shareAsideName.textContent = gone ? `${whose} is hidden` : whose;
  $('share-aside-show').textContent = gone ? 'Show' : 'Put in the middle';
  $('share-aside-hide').hidden = !!gone;
  const mute = shareAsideMute;
  mute.hidden = first[0] === party.selfId || !first[1].getAudioTracks().length;
  const off = mutedShares.has(shareId(first));
  mute.dataset.icon = off ? 'speakerOff' : 'speaker';
  mute.title = off ? 'Turn its sound on' : 'Mute its sound';
  mute.setAttribute('aria-label', mute.title);
}

/** Chrome's Captured Surface Control (136+): whoever shares a tab can scroll and zoom it from the shared picture. */
interface SurfaceController {
  forwardWheel?: (el: HTMLElement | null) => Promise<void>;
  increaseZoomLevel?: () => Promise<void>;
  decreaseZoomLevel?: () => Promise<void>;
}
let shareController: SurfaceController | null = null;
/** True when this device shares a browser tab that Chrome lets it scroll from here. */
function canSteerTab(): boolean {
  return !!shareController?.forwardWheel && screenStream?.getVideoTracks()[0]?.getSettings().displaySurface === 'browser';
}

/** Scroll here and zoom buttons for the person sharing a tab. Chrome asks once before it allows it. */
function tabSteerButtons(video: HTMLVideoElement): HTMLButtonElement[] {
  const ctl = shareController;
  if (!ctl?.forwardWheel) return [];
  const make = (text: string, title: string): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'make-host';
    b.textContent = text;
    b.title = title;
    return b;
  };
  const scroll = make('Scroll it from here', 'Scroll on the picture and your shared tab scrolls for everyone');
  scroll.dataset.steer = 'scroll';
  scroll.addEventListener('click', async () => {
    const on = scroll.classList.contains('on');
    try {
      await ctl.forwardWheel?.(on ? null : video);
      scroll.classList.toggle('on', !on);
      scroll.textContent = on ? 'Scroll it from here' : 'Scrolling here: on';
      if (!on) toast('Scroll on the picture and your shared tab scrolls. Everyone sees it move.', 'ok');
    } catch (err) {
      toast(`Chrome didn't allow scrolling the tab from here: ${errorText(err)}`, 'error');
    }
  });
  const buttons = [scroll];
  const zoom = (text: string, title: string, fn: (() => Promise<void>) | undefined): void => {
    if (!fn) return;
    const b = make(text, title);
    b.dataset.steer = text === '+' ? 'zoom-in' : 'zoom-out';
    b.setAttribute('aria-label', title);
    b.addEventListener('click', () => {
      fn.call(ctl).catch((err: unknown) => toast(`Chrome didn't allow zooming the tab from here: ${errorText(err)}`, 'error'));
    });
    buttons.push(b);
  };
  zoom('−', 'Zoom the shared tab out', ctl.decreaseZoomLevel);
  zoom('+', 'Zoom the shared tab in', ctl.increaseZoomLevel);
  return buttons;
}

/** tab: a browser tab first in Chrome's picker. window: an app window first. any: Chrome's own order. */
type ShareKind = 'any' | 'tab' | 'window';

async function startShare(prefer: ShareKind = 'any'): Promise<void> {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    toast("This browser can't share its screen. Use Chrome or Edge on a computer.", 'error');
    return;
  }
  let stream: MediaStream;
  try {
    const Ctl = (window as unknown as { CaptureController?: new () => SurfaceController }).CaptureController;
    shareController = Ctl ? new Ctl() : null;
    const opts = {
      video: { frameRate: 30 },
      // The sound of a film or a song as it is: the cleaning meant for voices would thin it out
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
      ...(prefer === 'tab' ? { preferCurrentTab: false, video: { frameRate: 30, displaySurface: 'browser' } } : {}),
      ...(prefer === 'window' ? { video: { frameRate: 30, displaySurface: 'window' }, systemAudio: 'include' } : {}),
      ...(shareController ? { controller: shareController } : {}),
    };
    stream = await navigator.mediaDevices.getDisplayMedia(opts as DisplayMediaStreamOptions);
  } catch (err) {
    shareController = null;
    if (!(err instanceof DOMException && err.name === 'NotAllowedError')) toast(`Couldn't share the screen: ${errorText(err)}`, 'error');
    return;
  }
  screenStream = stream;
  if (prefer === 'window' && stream.getAudioTracks().length === 0) {
    toast("Everyone sees the app. Chrome can't send one app's sound by itself: for sound too, share again, pick Entire screen and turn on Also share system audio.", 'info', 12000);
  }
  // Chrome's own "Stop sharing" bar ends the track.
  stream.getVideoTracks()[0]?.addEventListener('ended', stopShare);
  party.room.addStream(stream, { metadata: { kind: 'screen' } }).catch(() => toast("Couldn't send your screen to everyone.", 'error'));
  publishProfileNow();
  if (party.movie.get() && party.canControl() && !media.paused) media.pause(); // the film waits while everyone looks at the screen
  renderControls();
  renderTiles();
}

function stopShare(): void {
  const s = screenStream;
  if (!s) return;
  screenStream = null;
  shareController = null;
  try {
    party.room.removeStream(s);
  } catch {
    // peers drop it when they see the profile change
  }
  s.getTracks().forEach((t) => t.stop());
  publishProfileNow();
  renderControls();
  renderTiles();
}

shareBtn.addEventListener('click', () => {
  if (screenStream) stopShare();
  else if (requirePro('Screen share is part of Pro.')) void startShare();
});

// ---------- Cameras on the video ----------
function saveHiddenCams(): void {
  sessionStorage.setItem('wp-hidden-cams', JSON.stringify([...hiddenCams]));
}

const minis = new Map<string, { el: HTMLElement; video: HTMLVideoElement; name: HTMLElement; initial: HTMLElement; stream: MediaStream | null }>();

/** What the big screen is showing, roughly: one song after another counts as the same thing. */
function onBigScreen(): string {
  const m = party?.movie.get() ?? null;
  return [isSong(m) ? 'song' : (m?.id ?? ''), vizShown() ? 'viz' : '', gameUp() ?? '', sharers().length ? 'share' : ''].join('|');
}
/** On Big screen the cameras are always there. Closing them lasts until something else comes on. */
let floatShutFor: string | null = null;
const floatWanted = (): boolean => (app.dataset.layout === 'big' && !tvMode ? floatShutFor !== onBigScreen() : floatOn);
function setFloat(on: boolean): void {
  if (app.dataset.layout === 'big' && !tvMode) floatShutFor = on ? null : onBigScreen();
  else {
    floatOn = on;
    localStorage.setItem('wp-cams-float', on ? 'on' : 'off');
  }
  renderFloat();
  renderControls();
  repaintMovie();
}

function renderFloat(): void {
  // The camera box shows over whatever is on the big screen, so the cameras stay in view.
  const call = callOnStage();
  const show = gameFull() ? !document.body.classList.contains('game-alone') : call ? asideScreens().length > 0 : floatWanted() && ((app.dataset.layout === 'big' && !tvMode) || !!party.movie.get() || vizShown() || sharers().length > 0 || stage.classList.contains('share-on-stage') || stage.classList.contains('game-on-stage'));
  camFloat.hidden = !show;
  if (!show) return;
  const online = party.online();
  const offBox = (id: string) => call || hiddenCams.has(id) || boxHidden.has(id);
  const order = [party.selfId, ...[...online].filter((id) => id !== party.selfId)].filter((id) => !offBox(id));
  const hiddenHere = call ? 0 : [...online].filter((id) => boxHidden.has(id) || boxHidden.has(`screen:${id}`)).length;
  showHiddenBtn.hidden = hiddenHere === 0;
  showHiddenBtn.textContent = `Show ${hiddenHere} hidden`;
  for (const [id, t] of minis) {
    if (!online.has(id) || offBox(id)) {
      t.el.remove();
      minis.delete(id);
    }
  }
  order.forEach((userId, i) => {
    const self = userId === party.selfId;
    let t = minis.get(userId);
    if (!t) {
      const el = document.createElement('div');
      el.className = `mini${self ? ' self' : ''}`;
      const video = document.createElement('video');
      video.autoplay = true;
      video.playsInline = true;
      video.muted = true; // sound already plays from the side panel
      const initial = document.createElement('span');
      initial.className = 'initial';
      const name = document.createElement('span');
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'mini-hide';
      close.textContent = '×';
      close.title = self
        ? 'Take your camera out of this box (the People panel still shows it)'
        : 'Take this camera out of this box (the People panel still shows it)';
      close.setAttribute('aria-label', close.title);
      close.addEventListener('click', () => {
        boxHidden.add(userId);
        sessionStorage.setItem('wp-box-hidden', JSON.stringify([...boxHidden]));
        renderFloat();
        repaintMovie();
      });
      el.append(video, initial, name, close);
      t = { el, video, name, initial, stream: null };
      minis.set(userId, t);
    }
    if (camFloatTiles.children[i] !== t.el) camFloatTiles.insertBefore(t.el, camFloatTiles.children[i] ?? null);
    const stream = tvMode ? null : self ? (fxPreview ?? localStream) : (remoteStreams.get(userId) ?? null);
    if (t.stream !== stream) {
      t.stream = stream;
      t.video.srcObject = stream;
      if (stream) t.video.play().catch(() => undefined);
    }
    const profile = self ? myProfile() : party.profiles.get(userId);
    const showVideo = !!stream && stream.getVideoTracks().length > 0 && (profile?.cam ?? true) && !hiddenCams.has(userId);
    t.video.hidden = !showVideo;
    t.initial.hidden = showVideo;
    const name = self ? 'You' : nameOf(userId);
    t.initial.textContent = name.slice(0, 1).toUpperCase();
    t.name.textContent = name;
  });
  renderFloatScreens();
}

/** Other people's shared screens also show in the camera box on the movie (wider than a camera). */
const screenMinis = new Map<string, { el: HTMLElement; stream: MediaStream }>();
/** Shared screens that belong in the camera box. One already filling the middle doesn't need a second copy there. */
const asideScreens = (): Array<[string, MediaStream]> =>
  stage.classList.contains('share-on-stage') ? [] : shownShares().filter(([id]) => id !== party.selfId && !boxHidden.has(`screen:${id}`));
function renderFloatScreens(): void {
  const list = asideScreens();
  for (const [id, t] of screenMinis) {
    if (!list.some(([i, s]) => i === id && s === t.stream)) {
      t.el.remove();
      screenMinis.delete(id);
    }
  }
  for (const [userId, stream] of list) {
    if (screenMinis.has(userId)) continue;
    const el = document.createElement('div');
    el.className = 'mini screen';
    const video = document.createElement('video');
    video.autoplay = true;
    video.playsInline = true;
    video.muted = true; // its sound plays from the crew panel
    video.srcObject = stream;
    video.play().catch(() => undefined);
    const name = document.createElement('span');
    name.textContent = `${nameOf(userId)}'s screen`;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'mini-hide';
    close.textContent = '×';
    close.title = 'Hide this screen';
    close.setAttribute('aria-label', close.title);
    close.addEventListener('click', () => hideShare([userId, stream], true));
    el.append(video, name, close);
    camFloatTiles.append(el); // after the cameras, so their order stays put
    screenMinis.set(userId, { el, stream });
  }
}

/** A game fills the whole screen (on a computer): the cameras are a small strip over it, with a place of its own. */
const gameFull = (): boolean => roomFull && !!gameUp() && wideBar.matches;
const GAME_FLOAT = 'opi-game-cams-pos';
let seatedFor: boolean | null = null;
/** Puts the camera box where it belongs: the movie's box, with its size, or the strip over a full screen game. */
function seatFloat(again = false): void {
  const full = gameFull();
  if (seatedFor === full && !again) return;
  seatedFor = full;
  camFloat.classList.remove('moved');
  camFloat.style.cssText = '';
  // cssText also drops the camera size chosen for full screen games: put it back
  camFloat.style.setProperty('--gcam', `${Math.round(Math.min(360, Math.max(64, Number(localStorage.getItem('opi-game-cams-size')) || 96)))}px`);
  try {
    const read = (k: string): { x: number; y: number } | null => JSON.parse(localStorage.getItem(k) ?? 'null');
    if (full) {
      const pos = read(GAME_FLOAT);
      if (pos) placeFloat(pos.x, pos.y);
      return;
    }
    const size = JSON.parse(localStorage.getItem('wp-cams-size') ?? 'null') as { w: number; h: number } | null;
    if (size) {
      camFloat.style.width = `${size.w}px`;
      camFloat.style.height = `${size.h}px`;
    }
    const pos = read('wp-cams-pos');
    if (pos) placeFloat(pos.x, pos.y);
  } catch {
    // default position
  }
}

function initFloat(): void {
  try {
    const size = JSON.parse(localStorage.getItem('wp-cams-size') ?? 'null') as { w: number; h: number } | null;
    if (size) {
      camFloat.style.width = `${size.w}px`;
      camFloat.style.height = `${size.h}px`;
    }
    const pos = JSON.parse(localStorage.getItem('wp-cams-pos') ?? 'null') as { x: number; y: number } | null;
    if (pos) placeFloat(pos.x, pos.y);
  } catch {
    // default position
  }

  // The whole box drags, not only its top bar: people grab the camera picture. Buttons and the resize
  // corner keep working, and it only starts moving after a few pixels, so a click is still a click.
  let drag: { dx: number; dy: number; x0: number; y0: number; moving: boolean; id: number } | null = null;
  camFloat.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button, a, input, select')) return;
    const r = camFloat.getBoundingClientRect();
    if (e.clientX > r.right - 20 && e.clientY > r.bottom - 20) return; // the resize corner
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, moving: false, id: e.pointerId };
  });
  // Followed on the whole window: a quick drag leaves the box before it has moved far enough to start.
  // The box itself listens too: in the popped-out movie window it lives in another window.
  const win = camFloat.ownerDocument.defaultView ?? window;
  const onMove = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moving) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return;
      drag.moving = true;
      try {
        camFloat.setPointerCapture(drag.id);
      } catch {
        // The pointer is already up or gone; the window listeners still follow it.
      }
      camFloat.classList.add('dragging');
    }
    const s = stage.getBoundingClientRect();
    const x = (e.clientX - drag.dx - s.left) / s.width;
    const y = (e.clientY - drag.dy - s.top) / s.height;
    placeFloat(x, y);
  };
  win.addEventListener('pointermove', onMove);
  camFloat.addEventListener('pointermove', onMove);
  const end = () => {
    if (!drag) return;
    const moved = drag.moving;
    drag = null;
    camFloat.classList.remove('dragging');
    if (!moved) return;
    const s = stage.getBoundingClientRect();
    const r = camFloat.getBoundingClientRect();
    localStorage.setItem(gameFull() ? GAME_FLOAT : 'wp-cams-pos', JSON.stringify({ x: (r.left - s.left) / s.width, y: (r.top - s.top) / s.height }));
    repaintMovie();
  };
  for (const t of ['pointerup', 'pointercancel'] as const) {
    win.addEventListener(t, end);
    camFloat.addEventListener(t, end);
  }

  let sizeTimer: number | null = null;
  new ResizeObserver(() => {
    if (camFloat.hidden || gameFull()) return;
    if (sizeTimer !== null) clearTimeout(sizeTimer);
    sizeTimer = window.setTimeout(() => {
      if (camFloat.hidden || gameFull()) return;
      localStorage.setItem('wp-cams-size', JSON.stringify({ w: camFloat.offsetWidth, h: camFloat.offsetHeight }));
      repaintMovie();
    }, 300);
  }).observe(camFloat);
}

/**
 * Chrome on some Windows PCs leaves part of a paused movie frame black after something
 * on top of it moves or resizes. Re-composite the video, and if it is paused, redraw the
 * same frame by seeking to where it already is (marked as our own seek, so nobody else moves).
 */
function repaintMovie(): void {
  if (!player.dataset.movie || media !== player) return;
  player.style.transform = 'translateZ(0)';
  requestAnimationFrame(() => {
    player.style.transform = '';
    if (player.paused && player.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !player.seeking) {
      expectOwn('seeked', 2000);
      player.currentTime = player.currentTime;
    }
  });
}

// ---------- Camera size over a full screen game: drag the grip, or arrow keys on it; kept for next time ----------
const CAM_SIZE = 'opi-game-cams-size';
const camSize = $<HTMLButtonElement>('cam-size');
function setCamSize(w: number, keep = true): void {
  const size = Math.round(Math.min(360, Math.max(64, w)));
  camFloat.style.setProperty('--gcam', `${size}px`);
  if (keep) localStorage.setItem(CAM_SIZE, String(size));
}
const camWidth = (): number => Number.parseFloat(camFloat.style.getPropertyValue('--gcam')) || 96;
setCamSize(Number(localStorage.getItem(CAM_SIZE)) || 96, false);
let sizing: { x: number; y: number; w: number; id: number } | null = null;
camSize.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  sizing = { x: e.clientX, y: e.clientY, w: camWidth(), id: e.pointerId };
  try {
    camSize.setPointerCapture(e.pointerId);
  } catch {
    // the pointer is already gone
  }
});
camSize.addEventListener('pointermove', (e) => {
  if (!sizing || e.pointerId !== sizing.id) return;
  // Down and to the right grows, as the grip sits at the bottom right; the strip grows out from its middle
  const centred = !camFloat.classList.contains('moved');
  setCamSize(sizing.w + ((e.clientX - sizing.x) * (centred ? 2 : 1) + (e.clientY - sizing.y) * (96 / 56)) / Math.max(1, camFloat.querySelectorAll('.mini').length || 1), false);
});
const sized = (): void => {
  if (!sizing) return;
  sizing = null;
  setCamSize(camWidth());
  if (camFloat.classList.contains('moved')) {
    const s = stage.getBoundingClientRect();
    const r = camFloat.getBoundingClientRect();
    placeFloat((r.left - s.left) / s.width, (r.top - s.top) / s.height);
  }
};
camSize.addEventListener('pointerup', sized);
camSize.addEventListener('pointercancel', sized);
camSize.addEventListener('keydown', (e) => {
  const step = { ArrowUp: 16, ArrowRight: 16, ArrowDown: -16, ArrowLeft: -16, '+': 16, '=': 16, '-': -16 }[e.key];
  if (!step) return;
  e.preventDefault();
  setCamSize(camWidth() + step);
});

/** x and y are fractions of the video area, kept inside it. */
function placeFloat(x: number, y: number): void {
  const s = stage.getBoundingClientRect();
  const maxX = Math.max(0, 1 - camFloat.offsetWidth / Math.max(1, s.width));
  const maxY = Math.max(0, 1 - camFloat.offsetHeight / Math.max(1, s.height));
  camFloat.style.left = `${Math.min(Math.max(0, x), maxX) * 100}%`;
  camFloat.style.top = `${Math.min(Math.max(0, y), maxY) * 100}%`;
  camFloat.style.right = 'auto';
  camFloat.classList.toggle('moved', gameFull());
}

// ---------- Pop out (picture-in-picture) ----------
interface DocumentPip {
  requestWindow(opts: { width: number; height: number }): Promise<Window>;
}
let pipWindow: Window | null = null;

let pipWasAuto = false;

// Debug readout for tests: what the movie player is doing.
(window as unknown as { opiMedia: () => unknown }).opiMedia = () => ({
  kind: yt ? 'youtube' : 'video',
  paused: media.paused,
  t: Math.round(media.currentTime * 10) / 10,
  ready: media.readyState,
  inPip: !!pipWindow,
  room: party?.playback.get() ?? null,
  ytError: yt?.lastError ?? null,
});

/** What a pop-out would show right now: the big screen (a movie or the visualizer), or the call, even just you. */
function pipMode(): 'movie' | 'call' | null {
  if (!party?.selfId || app.hidden) return null;
  return player.dataset.movie || yt || vizShown() ? 'movie' : 'call';
}
/** Something to keep in sight when you switch tabs. Alone with nothing on, it doesn't pop out by itself. */
const pipWorth = (): boolean => !!pipMode() && (!!player.dataset.movie || !!yt || !!screenStream || party.online().size > 1);

/** You took the shared screen out of the pop-out. */
let pipNoShare = sessionStorage.getItem('wp-pip-no-share') === '1';
function togglePipShare(): void {
  const first = sharers()[0];
  const hidden = !!first && !shownShares().length;
  pipNoShare = hidden ? false : !pipNoShare;
  if (hidden) hideShare(first, false); // it was hidden everywhere, so this brings it back
  sessionStorage.setItem('wp-pip-no-share', pipNoShare ? '1' : '0');
  if (pipFilled === 'movie') pipShareInMovie();
  renderPipCall();
  renderPipBar();
}
/** The movie pop-out carries the whole stage, so there the screen leaves the middle and the camera box. */
function pipShareInMovie(): void {
  const id = sharers()[0]?.[0];
  if (!id) return;
  if (pipNoShare) {
    moveShare(false);
    boxHidden.add(`screen:${id}`);
  } else moveShare(!party.playback.get()?.playing);
  renderFloat();
}
let pipFilled: 'movie' | 'call' | null = null;
let pipPlaceholder: HTMLElement | null = null;

/** Puts the movie (with the small cameras) or the call into the pop-out window. */
function fillPip(w: Window, mode: 'movie' | 'call'): void {
  const body = w.document.body;
  body.className = `pip-body pip-mode-${mode}`;
  body.ownerDocument.documentElement.classList.toggle('plain', plainOn());
  // No page margin, so the movie fits the window with no scrollbar or white strip.
  body.style.margin = '0';
  body.style.overflow = 'hidden';
  w.document.documentElement.style.background = '#000';
  body.querySelector('.pip-bar')?.remove();
  pipFilled = mode;
  if (mode === 'call') {
    // The cameras move to the pop-out; here only a Bring back button stays, so they are not shown twice.
    showPipPlaceholder(tilesEl, 'The cameras are in the pop-out window.');
    tilesEl.hidden = true;
    pipCall = w.document.createElement('div');
    pipCall.className = 'pip-call';
    body.append(pipCall);
    renderPipCall();
    addPipBar(w, 'call');
    return;
  }
  const before = yt?.snapshot();
  showPipPlaceholder(stage, player.dataset.movie || yt ? 'The movie is playing in the pop-out window.' : 'The visualizer is in the pop-out window.');
  Object.assign(w, { opiGlass: tvHome.host, opiEarthrise: earthrise }); // their frames look for the room in the window they are in
  if (pipNoShare) pipShareInMovie();
  body.append(stage);
  addPipBar(w, 'movie');
  if (yt && before) yt.rebuild(before); // YouTube has to be rebuilt in the new window
  applyCaptionSize();
  resumeMedia();
}

/** Stands in for what moved to the pop-out: a short line and one Bring back to screen button. */
function showPipPlaceholder(before: HTMLElement, line: string): void {
  pipPlaceholder?.remove();
  const box = document.createElement('div');
  box.className = 'pip-placeholder';
  const text = document.createElement('p');
  text.textContent = line;
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'btn primary';
  back.id = 'pip-bring-back';
  back.textContent = 'Bring back to screen';
  back.addEventListener('click', () => pipWindow?.close());
  box.append(text, back);
  before.before(box);
  pipPlaceholder = box;
}

function bringStageBack(): void {
  const back = yt?.snapshot();
  if (pipPlaceholder) pipPlaceholder.replaceWith(stage);
  pipPlaceholder = null;
  if (yt && back) yt.rebuild(back);
  resumeMedia();
}

// A call pop-out turns into the big screen as soon as a movie or the visualizer is on, and back when that ends.
let pipEndedAt = 0;
window.setInterval(() => {
  if (!pipWindow || !pipFilled || pipMode() === pipFilled) {
    pipEndedAt = 0;
    return;
  }
  if (pipFilled === 'movie') {
    // One movie making way for the next is not the end
    pipEndedAt ||= Date.now();
    if (Date.now() - pipEndedAt < 1800 || !pipMode()) return;
    pipEndedAt = 0;
    bringStageBack();
    fillPip(pipWindow, 'call');
    renderControls();
    return;
  }
  pipCall?.remove();
  pipCall = null;
  pipCallItems.clear();
  pipPlaceholder?.remove();
  pipPlaceholder = null;
  tilesEl.hidden = false;
  fillPip(pipWindow, 'movie');
  renderControls();
}, 1000);

async function togglePip(auto = false): Promise<void> {
  if (pipWindow) {
    pipWindow.close();
    return;
  }
  const mode = pipMode();
  if (!mode || (auto && !pipWorth())) return;
  const docPip = (window as unknown as { documentPictureInPicture?: DocumentPip }).documentPictureInPicture;
  if (docPip) {
    pipWasAuto = auto;
    const w = await docPip.requestWindow(mode === 'movie' ? { width: 640, height: 380 } : { width: 520, height: 360 });
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        // A linked sheet is linked again by its full address, so its fonts load from the right place.
        if (sheet.href) throw new Error('linked');
        const style = w.document.createElement('style');
        style.textContent = Array.from(sheet.cssRules, (r) => r.cssText).join('\n');
        w.document.head.append(style);
      } catch {
        if (sheet.href) {
          const link = w.document.createElement('link');
          link.rel = 'stylesheet';
          link.href = sheet.href;
          w.document.head.append(link);
        }
      }
    }
    w.document.title = 'OnePieceIt';
    pipWindow = w;
    fillPip(w, mode);
    w.addEventListener('pagehide', () => {
      pipBar = null;
      if (pipFilled === 'call') {
        pipPlaceholder?.remove();
        pipPlaceholder = null;
        tilesEl.hidden = false;
        pipCall = null;
        pipCallItems.clear();
      } else if (pipFilled === 'movie') bringStageBack();
      pipFilled = null;
      pipWindow = null;
      renderControls();
    });
    renderControls();
    return;
  }
  if (mode === 'movie' && !yt && document.pictureInPictureEnabled && player.dataset.movie) {
    if (document.pictureInPictureElement) await document.exitPictureInPicture();
    else await player.requestPictureInPicture();
    return;
  }
  // Phones and other browsers can float one picture: a shared screen, else a friend's camera, else yours.
  const faces = [...document.querySelectorAll<HTMLVideoElement>('.tile video, .cam-float video, .screens video')].filter((v) => v.srcObject && v.readyState >= 2 && v.videoWidth);
  const pick = faces.find((v) => v.closest('.screens')) ?? faces.find((v) => !v.closest('.me, .self')) ?? faces[0];
  if (document.pictureInPictureElement) await document.exitPictureInPicture();
  else if (pick && document.pictureInPictureEnabled) await pick.requestPictureInPicture();
  else if (!auto) toast(document.pictureInPictureEnabled ? 'Turn a camera on first, then it can pop out.' : 'Pop-out needs Chrome or Edge on a computer.', 'error');
}

// ---------- Pop-out buttons: play, mic, camera and back, shown while the pointer is on the window ----------
let pipBar: HTMLElement | null = null;
function addPipBar(w: Window, mode: 'movie' | 'call'): void {
  const doc = w.document;
  const bar = doc.createElement('div');
  bar.className = 'pip-bar';
  const add = (act: string, label: string, run: () => void): void => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'pip-btn';
    b.dataset.act = act;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', run);
    bar.append(b);
  };
  if (mode === 'movie') add('play', 'Play or pause', () => togglePlay());
  add('mic', 'Mic on or off', () => micBtn.click());
  add('cam', 'Camera on or off', () => camBtn.click());
  add('share', 'Shared screen', togglePipShare);
  add('back', 'Back to the tab', () => w.close());
  add('leave', 'Leave the room', () => $('leave-btn').click());
  doc.body.append(bar);
  pipBar = bar;
  renderPipBar();
}
function renderPipBar(): void {
  if (!pipBar) return;
  const btn = (act: string): HTMLButtonElement | null => pipBar?.querySelector<HTMLButtonElement>(`[data-act="${act}"]`) ?? null;
  const play = btn('play');
  if (play) {
    play.hidden = !mayControl();
    play.dataset.icon = media.paused ? 'play' : 'pause';
  }
  const mic = btn('mic');
  if (mic) {
    mic.dataset.icon = micOn ? 'mic' : 'micOff';
    mic.classList.toggle('off', !micOn);
    mic.disabled = micBtn.disabled;
  }
  const cam = btn('cam');
  if (cam) {
    cam.dataset.icon = camOn ? 'cam' : 'camOff';
    cam.classList.toggle('off', !camOn);
  }
  const share = btn('share');
  if (share) {
    share.hidden = !sharers().length;
    share.dataset.icon = 'screen';
    const off = pipNoShare || !shownShares().length;
    share.classList.toggle('off', off);
    share.title = off ? 'Show the shared screen here' : 'Take the shared screen out of this window';
    share.setAttribute('aria-label', share.title);
  }
  const back = btn('back');
  if (back) back.dataset.icon = 'popout';
  const leave = btn('leave');
  if (leave) {
    leave.dataset.icon = 'leave';
    leave.classList.add('off');
  }
}
window.setInterval(renderPipBar, 300);

// ---------- Call pop-out: everyone's camera in a small window when no movie is on ----------
let pipCall: HTMLElement | null = null;
const pipCallItems = new Map<string, { el: HTMLElement; video: HTMLVideoElement; name: HTMLElement; initial: HTMLElement; stream: MediaStream | null }>();

function renderPipCall(): void {
  if (!pipCall || !party) return;
  const doc = pipCall.ownerDocument;
  const online = party.online();
  const people = [party.selfId, ...[...online].filter((id) => id !== party.selfId)];
  const share = pipNoShare ? undefined : shownShares()[0];
  const keys = share ? [`screen:${share[0]}`, ...people] : people;
  pipCall.classList.toggle('has-share', !!share);
  pipCall.dataset.count = String(people.length);
  for (const [key, t] of pipCallItems) {
    if (!keys.includes(key)) {
      t.el.remove();
      pipCallItems.delete(key);
    }
  }
  keys.forEach((key, i) => {
    const isScreen = key.startsWith('screen:');
    const userId = isScreen ? key.slice(7) : key;
    const self = userId === party.selfId;
    let t = pipCallItems.get(key);
    if (!t) {
      const el = doc.createElement('div');
      el.className = `pip-person${isScreen ? ' screen' : ''}`;
      const video = doc.createElement('video');
      video.autoplay = true;
      video.playsInline = true;
      video.muted = true; // the sound keeps playing from the page
      const initial = doc.createElement('div');
      initial.className = 'pip-initial';
      const name = doc.createElement('span');
      name.className = 'pip-name';
      el.append(video, initial, name);
      t = { el, video, name, initial, stream: null };
      pipCallItems.set(key, t);
    }
    const stream = isScreen ? (share?.[1] ?? null) : self ? (fxPreview ?? localStream) : (remoteStreams.get(userId) ?? null);
    if (t.stream !== stream) {
      t.stream = stream;
      t.video.srcObject = stream;
      t.video.play().catch(() => undefined);
    }
    const profile = self ? myProfile() : party.profiles.get(userId);
    const showVideo = !!stream && stream.getVideoTracks().length > 0 && (isScreen || (profile?.cam ?? true));
    t.video.hidden = !showVideo;
    t.initial.hidden = showVideo;
    const name = isScreen ? `${nameOf(userId)}'s screen` : self ? 'You' : nameOf(userId);
    t.name.textContent = name;
    t.initial.textContent = name.slice(0, 1).toUpperCase();
    if (pipCall!.children[i] !== t.el) pipCall!.insertBefore(t.el, pipCall!.children[i] ?? null);
  });
}

/** Moving the video area between windows can pause videos; start the camera ones again and re-sync the movie. */
function resumeMedia(): void {
  stage.querySelectorAll<HTMLVideoElement>('.cam-float video').forEach((v) => v.play().catch(() => undefined));
  const pb = party?.playback.get();
  if (pb?.playing && media.paused && player.dataset.movie) {
    expectOwn('play', 3000);
    media.play().catch(() => (ownEvent.play = 0));
  }
}

// ---------- Side panel resize ----------
function initSplitter(): void {
  const clampWidth = (w: number) => Math.round(Math.min(Math.max(w, 260), Math.max(300, Math.min(760, window.innerWidth - 380))));
  const apply = (w: number) => app.style.setProperty('--side-w', `${clampWidth(w)}px`);
  const saved = Number(localStorage.getItem('wp-side-w'));
  if (saved > 0) apply(saved);
  const save = () => {
    const w = parseInt(getComputedStyle(app).getPropertyValue('--side-w'), 10);
    if (w > 0) localStorage.setItem('wp-side-w', String(w));
  };
  // The splitter (classic layout) and the grip on the floating panel (Big screen) both set the width.
  for (const [handle, gap] of [
    [splitter, 4],
    [$('side-grip'), 10],
  ] as const) {
    let dragging = false;
    handle.addEventListener('pointerdown', (e) => {
      dragging = true;
      handle.setPointerCapture(e.pointerId);
      handle.classList.add('dragging');
      document.body.classList.add('resizing');
    });
    handle.addEventListener('pointermove', (e) => {
      if (dragging) apply(window.innerWidth - e.clientX - gap);
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      handle.classList.remove('dragging');
      document.body.classList.remove('resizing');
      save();
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    handle.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const now = parseInt(getComputedStyle(app).getPropertyValue('--side-w'), 10) || 360;
      apply(now + (e.key === 'ArrowLeft' ? 24 : -24));
      save();
    });
  }
}

// ---------- Captions ----------
function setCaptionMode(): void {
  for (const track of Array.from(player.textTracks)) track.mode = captionsOn ? 'showing' : 'hidden';
}

function applyCaptions(c: { name: string; vtt: string } | null): void {
  player.querySelectorAll('track').forEach((t) => t.remove());
  if (captionUrl) URL.revokeObjectURL(captionUrl);
  captionUrl = null;
  if (c && typeof c.vtt === 'string') {
    captionUrl = URL.createObjectURL(new Blob([shiftVtt(c.vtt, captionShift())], { type: 'text/vtt' }));
    const track = document.createElement('track');
    track.kind = 'subtitles';
    track.label = 'Captions';
    track.srclang = 'en';
    track.default = true;
    track.src = captionUrl;
    track.addEventListener('load', setCaptionMode);
    player.append(track);
    setCaptionMode();
  }
  renderControls();
}

/** Gets the caption text for the shared pointer from anyone who has it, retrying while people connect. */
async function loadCaptions(ref: { id: string; name: string } | null): Promise<void> {
  const token = ++captionLoadToken;
  if (!ref) {
    applyCaptions(null);
    return;
  }
  if (captionCache?.id === ref.id) {
    applyCaptions(captionCache);
    return;
  }
  for (let attempt = 0; attempt < 12; attempt++) {
    for (const userId of party.online()) {
      if (userId === party.selfId) continue;
      const peerId = party.peerIdsOf(userId)[0];
      if (!peerId) continue;
      try {
        const vtt = await party.captionText.request({ id: ref.id }, { target: peerId, timeoutMs: 15000 });
        if (token !== captionLoadToken) return;
        if (typeof vtt !== 'string' || !vtt.startsWith('WEBVTT')) continue;
        captionCache = { id: ref.id, name: ref.name, vtt };
        applyCaptions(captionCache);
        return;
      } catch {
        // try the next person
      }
    }
    await new Promise((r) => setTimeout(r, 5000));
    if (token !== captionLoadToken) return;
  }
  toast(`Couldn't get the captions (${ref.name}). Ask the captain to add them again.`, 'error');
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
  addMini(who, text, me);
  // Cameras only has no chat on the movie, so a folded chat counts what came in.
  if (!me) noteUnread();
}

function systemMessage(text: string): void {
  const li = document.createElement('li');
  li.className = 'system';
  li.textContent = text;
  appendMessage(li);
  addMini(null, text, false);
}

/** The small chat on the movie: only new messages, each fades away after a few seconds. */
function addMini(who: string | null, text: string, me: boolean): void {
  const li = document.createElement('li');
  li.className = who ? (me ? 'me' : '') : 'system';
  if (who) {
    const whoEl = document.createElement('span');
    whoEl.className = 'who';
    whoEl.textContent = who;
    li.append(whoEl);
  }
  li.append(document.createTextNode(text));
  miniMsgs.append(li);
  while (miniMsgs.children.length > 4) miniMsgs.firstElementChild?.remove();
  window.setTimeout(() => li.remove(), 9000);
}

function sendChat(raw: string): void {
  const text = raw.trim().slice(0, 500);
  if (!text || !party) return;
  addMessage(myName, text, true);
  const target = insiders();
  if (target && !target.length) return; // only people who still wait are here
  party.chat.send({ text, ts: Date.now() }, target ? { target } : undefined).catch(() => toast('Message not sent. Check your connection.', 'error'));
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
  void addLink(linkInput.value);
});

chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  sendChat(chatInput.value);
  chatInput.value = '';
});
miniChatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  sendChat(miniChatInput.value);
  miniChatInput.value = '';
});
miniChatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') miniChatInput.blur();
});
// Enter anywhere opens the chat: the small box when it shows, otherwise the full chat.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || app.hidden) return;
  const t = e.target as HTMLElement;
  if (t.closest('input, textarea, select, button, summary')) return;
  e.preventDefault();
  if (getComputedStyle(chatOverlay).display !== 'none' && getComputedStyle(miniChatForm).display !== 'none') {
    miniChatInput.focus();
    return;
  }
  setChatOpen(true);
  chatInput.focus();
});

micBtn.addEventListener('click', () => {
  pttActive = false;
  micBtn.classList.remove('ptt');
  micOn = !micOn;
  setTrackEnabled(localStream, 'audio', micOn);
  renderControls();
  renderTiles();
  publishProfileNow();
});
camBtn.addEventListener('click', () => void setCamera(!camOn));

// ---------- Camera: off really closes the camera, so its light goes off ----------
let blankTrack: MediaStreamTrack | null = null;
let camBusy = false;
const camCounts = { opened: 0, stopped: 0 };
// Debug readout for tests: is the real camera open right now?
(window as unknown as { opiCamera: () => unknown }).opiCamera = () => ({
  live: !!liveCamTrack(),
  video: localStream?.getVideoTracks().map((t) => `${t.readyState}:${t === blankTrack ? 'blank' : 'cam'}`) ?? [],
  ...camCounts,
});

/** A tiny black picture that stands in for the camera while it is off. */
function blankVideoTrack(): MediaStreamTrack {
  if (blankTrack?.readyState === 'live') return blankTrack;
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 180;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  blankTrack = canvas.captureStream(1).getVideoTracks()[0];
  return blankTrack;
}

/** The real camera track, if the camera is open. */
function liveCamTrack(): MediaStreamTrack | null {
  return localStream?.getVideoTracks().find((t) => t !== blankTrack && t.readyState === 'live') ?? null;
}

function hdCamera(): boolean {
  return roomProOn && localStorage.getItem('wp-hd-cam') === 'on';
}

/** Puts a new video track into the call for everyone, in place of the current one. */
async function swapVideoTrack(next: MediaStreamTrack): Promise<void> {
  if (teleporter) await endFx();
  if (!localStream) localStream = new MediaStream();
  const prev = localStream.getVideoTracks()[0] ?? null;
  if (prev === next) return;
  if (prev && party) await party.room.replaceTrack(prev, next).catch(() => undefined);
  if (prev) localStream.removeTrack(prev);
  localStream.addTrack(next);
  // Make this device's own previews attach the new track.
  const selfId = party?.selfId;
  if (selfId) {
    const tile = tiles.get(selfId);
    if (tile) tile.stream = null;
    const mini = minis.get(selfId);
    if (mini) mini.stream = null;
  }
}

/** Covers the room behind you, or turns the camera off again: someone who chose a blur never sends the plain picture. */
async function coverOrStop(track: MediaStreamTrack): Promise<void> {
  try {
    await applyBackdrop();
  } catch (err) {
    console.warn('No backdrop:', err);
    if (backdrop.kind === 'none') return void toast(`Couldn't brighten your camera here: ${errorText(err)}`, 'error'); // nothing to cover
    camOn = false;
    track.enabled = false;
    await swapVideoTrack(blankVideoTrack());
    track.stop();
    camCounts.stopped++;
    throw new Error("your background could not be covered here, so it stays off. Choose My room under Effects to turn it on as it is.");
  }
}

/** Turns the camera on (opens it again) or off (closes it, the light goes off). */
async function setCamera(on: boolean): Promise<void> {
  if (camBusy || on === camOn) return;
  camBusy = true;
  renderControls();
  try {
    if (on) {
      const s = await navigator.mediaDevices.getUserMedia({ video: cameraConstraints(hdCamera()) });
      const track = s.getVideoTracks()[0];
      if (!track) throw new Error('No camera was found.');
      camCounts.opened++;
      // With a backdrop on, the plain picture stays black until the drawn one has taken its place
      if (backdrop.kind !== 'none') track.enabled = false;
      await swapVideoTrack(track);
      camOn = true;
      await coverOrStop(track);
      track.enabled = true;
    } else {
      camOn = false;
      publishProfileNow();
      const cam = liveCamTrack();
      // Dropping an effect hands back the plain camera for a moment: black by then, so a covered room stays covered
      if (cam) cam.enabled = false;
      await swapVideoTrack(blankVideoTrack());
      if (cam) {
        cam.stop();
        camCounts.stopped++;
      }
    }
  } catch (err) {
    camOn = !!liveCamTrack();
    const denied = err instanceof DOMException && err.name === 'NotAllowedError';
    toast(
      denied
        ? 'The camera is blocked. Allow it in the address bar, then try again.'
        : `Couldn't turn on the camera: ${errorText(err)}`,
      'error',
    );
  } finally {
    camBusy = false;
    renderControls();
    renderTiles();
    publishProfileNow();
    void syncFaceWatch();
  }
}

muteMovieBtn.addEventListener('click', () => {
  media.muted = !media.muted;
  renderControls();
});
volume.addEventListener('input', () => {
  userVolume = Number(volume.value);
  applyVolume();
  if (userVolume > 0 && media.muted) media.muted = false;
  renderControls();
});
let lastSetVolume = -1;
player.addEventListener('volumechange', () => {
  // Our own ducking changes arrive here a moment later; only a change by the person counts.
  if (media !== player || Math.abs(player.volume - lastSetVolume) < 0.005) return;
  userVolume = Math.min(1, duckLevel > 0.99 ? player.volume : player.volume / duckLevel);
  volume.value = String(userVolume);
});

function applyVolume(): void {
  const v = shieldUp ? 0 : Math.min(1, Math.max(0, userVolume * duckLevel));
  if (Math.abs(media.volume - v) < 0.01) return;
  lastSetVolume = v;
  media.volume = v;
}
$('sync-btn').addEventListener('click', async () => {
  await refreshClock();
  syncViewer(true);
});
/** You asked for full screen here (the magic effects have their own), and the room is full. */
let fullAsked = false;
let roomFull = false;
function toggleFullscreen(): void {
  const doc = stage.ownerDocument; // the pop-out window has its own document
  if (roomFull && !doc.fullscreenElement) return setRoomFull(false);
  if (doc.fullscreenElement) return void doc.exitFullscreen().catch(() => undefined);
  const whole = doc === document && !tvMode;
  // An iPhone cannot put a page in full screen: there the room fills the page instead
  const no = () => (whole && !app.hidden ? setRoomFull(true) : toast('Full screen is not available here.', 'error'));
  const el = whole ? document.documentElement : stage;
  if (!el.requestFullscreen) return no();
  // The whole room goes full, not only the big screen: buttons outside a full screen element cannot be pressed
  fullAsked = whole;
  el.requestFullscreen().catch(() => {
    fullAsked = false;
    no();
  });
}
document.addEventListener('fullscreenchange', () => {
  const on = fullAsked && document.fullscreenElement === document.documentElement;
  if (!document.fullscreenElement) fullAsked = false;
  setRoomFull(on);
});
function setRoomFull(on: boolean): void {
  if (on === roomFull) return;
  roomFull = on;
  document.body.classList.toggle('room-full', on);
  for (const id of ['fullscreen-btn', 'mc-full', 'stage-game-full']) $(id).title = on ? 'Leave full screen' : 'Full screen';
  $('stage-game-full').querySelector('.full-word')!.textContent = on ? 'Leave full screen' : 'Full screen';
  applyLayout();
  wakeControls(); // so you see where the buttons are, then they slide away
}
/** Cameras over a game in full screen, or the game alone. */
function gameCams(on: boolean): void {
  document.body.classList.toggle('game-alone', !on);
  $('stage-game-cams').setAttribute('aria-pressed', String(on));
  $('stage-game-cams').textContent = on ? 'Hide cameras' : 'Show cameras';
}
gameCams(localStorage.getItem('opi-game-cams') !== 'off');
// Mic and camera on the game's own bar in full screen, always the same as the real ones
for (const [id, real] of [['stage-game-mic', micBtn], ['stage-game-cam', camBtn]] as const) {
  const b = $<HTMLButtonElement>(id);
  const copy = () => {
    if (b.innerHTML !== real.innerHTML) b.innerHTML = real.innerHTML;
    b.classList.toggle('off', real.classList.contains('off'));
    b.title = b.ariaLabel = real.getAttribute('aria-label') ?? '';
    b.disabled = real.disabled;
  };
  copy();
  new MutationObserver(copy).observe(real, { attributes: true, childList: true });
  b.addEventListener('click', () => real.click());
}
$('stage-game-cams').addEventListener('click', () => {
  const on = document.body.classList.contains('game-alone');
  localStorage.setItem('opi-game-cams', on ? 'on' : 'off');
  gameCams(on);
  renderFloat();
});
$('fullscreen-btn').addEventListener('click', toggleFullscreen);
$('tap-btn').addEventListener('click', () => {
  tapOverlay.hidden = true;
  ensureAudio();
  media.play().catch(() => undefined);
  syncViewer(true);
});
changeMovieBtn.addEventListener('click', () => {
  if (!confirm('Change the movie for everyone?')) return;
  addWanted = true;
  party.movie.set(null).catch((e) => toast(errorText(e), 'error'));
  queueMovie(null);
});
$('claim-btn').addEventListener('click', () => {
  wheelAlone = null; // on purpose
  publishProfileNow();
  party.host.set(party.selfId).catch((e) => toast(errorText(e), 'error'));
});
$('leave-btn').addEventListener('click', () => void leaveRoom());

async function leaveRoom(): Promise<void> {
  rememberRoom(true);
  stopShare();
  store?.saveNow();
  localStream?.getTracks().forEach((t) => t.stop());
  await stopRecording().catch(() => undefined);
  await party?.leave().catch(() => undefined);
  await stopDownload().catch(() => undefined);
  if (!keepMovies()) await deleteSavedMovies().catch(() => undefined);
  location.href = location.pathname;
}

captionsInput.addEventListener('change', async () => {
  const file = captionsInput.files?.[0];
  captionsInput.value = '';
  if (!file || !party) return;
  try {
    const caps = await readCaptionFile(file);
    const id = newRoomId();
    captionCache = { id, ...caps };
    applyCaptions(caps);
    await party.captions.set({ id, name: caps.name });
    captionsOn = true;
    localStorage.setItem('wp-captions', 'on');
    setCaptionMode();
    renderControls();
    toast(`Captions added for everyone: ${caps.name}`, 'ok');
  } catch (err) {
    toast(errorText(err), 'error');
  }
});
// ---------- Caption size ----------
/** em of Chrome's caption box, which already grows with the video, so full screen scales too. */
const CUE_SIZES: Record<string, number> = { s: 0.8, m: 1.15, l: 1.5, xl: 1.9 };

function applyCaptionSize(): void {
  const key = CUE_SIZES[ccSize.value] ? ccSize.value : 'm';
  const css = `#player::cue { font-size: ${CUE_SIZES[key]}em; }`;
  for (const doc of [document, pipWindow?.document]) {
    if (!doc) continue;
    let style = doc.getElementById('cue-size');
    if (!style) {
      style = doc.createElement('style');
      style.id = 'cue-size';
      doc.head.append(style);
    }
    style.textContent = css;
  }
}
ccSize.value = CUE_SIZES[localStorage.getItem('wp-cue-size') ?? ''] ? (localStorage.getItem('wp-cue-size') as string) : 'm';
applyCaptionSize();
ccSize.addEventListener('change', () => {
  localStorage.setItem('wp-cue-size', ccSize.value);
  applyCaptionSize();
});

ccBtn.addEventListener('click', () => {
  captionsOn = !captionsOn;
  localStorage.setItem('wp-captions', captionsOn ? 'on' : 'off');
  setCaptionMode();
  renderControls();
});
camsBtn.addEventListener('click', () => setFloat(!floatWanted()));
$('cam-float-close').addEventListener('click', () => {
  setFloat(false);
  toast(app.dataset.layout === 'big' ? 'Cameras hidden. They come back when something else comes on, or with "Cameras on video".' : 'Cameras hidden from the video. Turn them back on with "Cameras on video".');
});
everyoneCheck.addEventListener('change', () => {
  const c = party.control.get();
  party.control.set({ everyone: everyoneCheck.checked, users: c.users }).catch((e) => toast(errorText(e), 'error'));
});

showHiddenBtn.addEventListener('click', () => {
  boxHidden.clear();
  sessionStorage.setItem('wp-box-hidden', '[]');
  renderFloat();
  repaintMovie();
});
document.addEventListener('fullscreenchange', () => setTimeout(repaintMovie, 150));
// Double-click goes to the site's full screen, which keeps the cameras and captions.
player.addEventListener('dblclick', (e) => {
  e.preventDefault();
  toggleFullscreen();
});
$('pip-btn').addEventListener('click', () => {
  if (!pipWindow && !requirePro('Pop out is part of Pro.')) return;
  togglePip().catch((err) => toast(`Couldn't open the pop-out: ${errorText(err)}`, 'error'));
});
resumeBtn.addEventListener('click', () => {
  const handle = resumeHandle;
  const m = party?.movie.get();
  if (!handle || !m) return;
  useHandle(handle, m.id, true).catch((err) => toast(errorText(err), 'error'));
});
// ---------- Music visualizer: the real Earthrise in a frame (visualizer.ts, public/earthrise) ----------
// Whoever turns it on runs it. Everyone can control it and use its music menu, unless that person switches it off.
const vizEl = $('viz');
const vizFrame = $<HTMLIFrameElement>('viz-frame');
const vizBtn = $<HTMLButtonElement>('viz-btn');
const vizSpotifyBtn = $<HTMLButtonElement>('viz-spotify');
const vizOpenBtn = $<HTMLButtonElement>('viz-open');
/** This person's own choice (show or hide), until someone changes it for everyone. */
let vizMine: boolean | null = null;
/** The movie's own sound, tapped without changing how it plays. Null where the browser or the site doesn't allow it. */
let vizTap: MediaStream | null = null;
let spotifyOffset = 0;
let spotifyBy = '';
let spotifyTimer = 0;
/** A friend added to Spotify's queue, so what plays next has to be read again. */
let spotifyQueueMoved = false;
/** When this person runs it: may everyone control it? Remembered on this device. */
let myVizOpen = localStorage.getItem('opi-viz-open') !== 'off';
/**
 * Friends only get at your Spotify when you put the visualizer on yourself in this room (or connected Spotify in it).
 * What the room says about who runs it is not enough: anyone's browser can write that.
 */
let vizSeenOn = false;
const lendsSpotify = (): boolean => !!party?.selfId && sessionStorage.getItem('opi-viz-mine') === party.roomId;
function lendSpotify(on: boolean): void {
  if (on) sessionStorage.setItem('opi-viz-mine', party.roomId);
  else sessionStorage.removeItem('opi-viz-mine');
}
const myDj = (): VizDj => ({ by: party.selfId, open: myVizOpen, spotify: spotifyOn() && lendsSpotify(), library: spotifyLibrary() && lendsSpotify() });

/** Who runs the visualizer: whoever turned it on, or added the song it came on for. The captain when they left. */
function vizBoss(): string {
  if (!party) return '';
  const who = party.visualizer.get() === 'on' ? party.vizDj.get()?.by : party.movie.get()?.by;
  return who && party.online().has(who) ? who : (party.host.get() ?? '');
}
const runsViz = (): boolean => !!party?.selfId && vizBoss() === party.selfId;
/** What the person who runs it told the room, once it is really about them. */
function vizDj(): VizDj | null {
  const d = party?.vizDj.get();
  return d && d.by === vizBoss() ? d : null;
}
const vizOpen = (): boolean => (runsViz() ? myVizOpen : vizDj()?.open !== false);
/** May play, pause, skip and add songs on it. */
const mayRunViz = (): boolean => !!party?.selfId && (vizOpen() || party.isHost());
/** The Spotify of whoever runs it can be used by this person. */
const djReady = (): boolean => (runsViz() ? spotifyOn() : vizOpen() && vizDj()?.spotify === true);

/** A song file rather than a film: it gets the visualizer by itself. */
function isSong(m: MovieMeta | null): boolean {
  return !!m && (m.mime?.startsWith('audio/') || /\.(mp3|m4a|aac|flac|wav|ogg|opus)$/i.test(m.name));
}

function vizShown(): boolean {
  if (!party?.selfId || plainOn() || gameUp() || shareTakesStage()) return false;
  if (vizMine !== null) return vizMine;
  const v = party.visualizer.get();
  return v === 'on' || (v !== 'off' && isSong(party.movie.get()));
}

function tapMovie(): MediaStream | null {
  if (media !== player || !player.currentSrc || player.readyState < HTMLMediaElement.HAVE_METADATA) return null;
  if (!vizTap) {
    try {
      vizTap = (player as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream?.() ?? null;
    } catch {
      return null; // a video from another site
    }
  }
  vizTap?.getVideoTracks().forEach((t) => t.stop()); // only the sound is needed
  return vizTap;
}

/** The Spotify song that is on, checked, as it comes from another browser. Null when they left or closed it. */
function spotifyNow(): NowPlaying | null {
  const n = party?.nowPlaying.get();
  if (!n || typeof n.title !== 'string' || typeof n.artist !== 'string' || !party.online().has(n.by)) return null;
  return n;
}
async function measureSpotifyClock(): Promise<void> {
  const by = spotifyNow()?.by ?? '';
  if (!by || by === spotifyBy) return;
  spotifyBy = by;
  spotifyOffset = await party.clockOffsetTo(by);
}

/** The cover inside the song file that is on, once it has been read. */
let fileCover = { movie: '', url: '' };
async function readFileCover(m: MovieMeta): Promise<void> {
  if (fileCover.movie === m.id || m.kind === 'web' || !player.currentSrc || m.size > 60_000_000) return;
  if (fileCover.url) URL.revokeObjectURL(fileCover.url);
  fileCover = { movie: m.id, url: '' };
  try {
    const picture = await coverInFile(await (await fetch(player.currentSrc)).blob());
    if (picture && fileCover.movie === m.id) fileCover.url = URL.createObjectURL(picture);
  } catch {
    // no cover to show: the record stays plain
  }
}
const spotifyCover = (u: unknown): string => (typeof u === 'string' && u.startsWith('https://i.scdn.co/') ? u : '');

function vizSong(): Song | null {
  const m = party?.movie.get() ?? null;
  const moviePlaying = !!m && !media.paused;
  const s = spotifyNow();
  if (s && !moviePlaying) {
    return { id: `sp:${s.id}`, title: s.title.slice(0, 200), artist: s.artist.slice(0, 200), album: String(s.album ?? '').slice(0, 200), cover: spotifyCover(s.cover), duration: Number(s.duration) || 0 };
  }
  if (m) {
    const named = isSong(m) ? songFromFile(m.name) : { title: m.name.replace(/\.[a-z0-9]{2,4}$/i, ''), artist: '' };
    if (isSong(m)) void readFileCover(m);
    const cover = typeof m.cover === 'string' && m.cover.startsWith('https://') ? m.cover : '';
    return { id: m.id, ...named, cover: cover || (fileCover.movie === m.id ? fileCover.url : ''), duration: Number.isFinite(media.duration) ? media.duration * 1000 : 0 };
  }
  const share = sharers()[0];
  return share ? { id: `share:${share[0]}`, title: 'Shared sound', artist: '', cover: '', duration: 0 } : null;
}
function onSpotify(): boolean {
  return !!spotifyNow() && !(party.movie.get() && !media.paused);
}

function vizPosition(): number {
  const s = onSpotify() ? spotifyNow() : null;
  if (!s) return media.currentTime * 1000;
  return s.pos + (s.playing ? Date.now() + spotifyOffset - s.at : 0);
}
const ear = new Ear({
  audio: () => audioCtx,
  music: () => [tapMovie(), ...sharers().map(([, s]) => s)].filter((s): s is MediaStream => !!s),
  voices: () => [...meters.values()].map((m) => m.stream),
  position: vizPosition,
  // Only what can't be heard here needs the made-up beat: Spotify, YouTube, and films from other sites.
  silent: () => (onSpotify() ? !!spotifyNow()?.playing : !!party?.movie.get() && !media.paused && !tapMovie()?.getAudioTracks().length),
});
/** Up next as Earthrise shows it: the Spotify queue, or the room's own list. */
function vizQueue(): QueuedSong[] {
  if (!onSpotify()) return upNextItems().slice(0, 6).map((i) => ({ title: i.name }));
  const next = spotifyNow()?.next;
  if (!Array.isArray(next)) return [];
  return next.slice(0, 6).filter((n) => typeof n?.title === 'string').map((n) => ({ title: n.title.slice(0, 120), artist: String(n.artist ?? '').slice(0, 120), cover: spotifyCover(n.cover) }));
}
/** Whether this person's Earthrise buttons do something for the song that is on. */
const vizDrives = (): boolean => (onSpotify() ? spotifyNow()?.by === vizBoss() && djReady() : !!party?.movie.get() && mayControl() && mayRunViz());

/** The person's words for why Spotify did not do it. */
function djWhy(why: DjWhy | undefined): string {
  const who = nameOf(vizBoss());
  const mine = runsViz();
  if (why === 'closed') return `${who} keeps the controls to themselves right now.`;
  if (why === 'away') return `Couldn't reach ${who}'s browser. Try again in a moment.`;
  if (why === 'device') return mine ? 'Start a song in Spotify first, on any of your devices.' : `${who} has to open Spotify on one of their devices first.`;
  if (why === 'premium') return mine ? 'Spotify only lets Premium accounts pick songs, play, pause and skip from here.' : `Spotify only allows this with a Premium account, and ${who} doesn't have one.`;
  if (why === 'again') return mine ? 'Disconnect Spotify and connect it again, so this can use it.' : `${who} has to connect Spotify again first.`;
  if (why === 'busy') return 'Too many requests to Spotify at once. Wait a few seconds.';
  return 'Spotify did not take that.';
}

const djTurns = new Turnstile(60);
/** On the browser of whoever runs it: a friend's request, checked, then done on their own Spotify. The login stays here. */
async function serveDj(raw: unknown, from: string): Promise<DjAnswer> {
  if (!party.online().has(from) || !runsViz() || !lendsSpotify() || !myVizOpen || !vizShown() || !spotifyOn()) return { s: 403, why: 'closed' };
  const ask = cleanAsk(raw);
  if (!ask) return { s: 403, why: 'no' };
  if (!djTurns.pass(from)) return { s: 429, why: 'busy' };
  const answer = await spotifyCall(ask, true).catch((): DjAnswer => ({ s: 502, why: 'no' }));
  if (answer.s < 300 && ask.m !== 'GET') {
    if (ask.b) toast(`${nameOf(from)} picked the music.`);
    spotifySoon(ask.p.startsWith('/me/player/queue'));
  }
  return answer;
}
function spotifySoon(queueMoved = false): void {
  if (queueMoved) spotifyQueueMoved = true;
  window.setTimeout(() => void readSpotify(), 500);
}

/** One request to Spotify, on this browser when this person runs it, otherwise through the browser of who does. */
async function askSpotify(m: string, p: string, b?: unknown): Promise<DjAnswer> {
  const ask = cleanAsk({ m, p, b });
  if (!ask) return { s: 403, why: 'no' };
  let answer: DjAnswer;
  if (runsViz()) {
    answer = await spotifyCall(ask, false).catch((): DjAnswer => ({ s: 502, why: 'no' }));
    if (answer.s < 300 && m !== 'GET') spotifySoon(p.startsWith('/me/player/queue'));
  } else {
    const peer = party.peerIdsOf(vizBoss())[0];
    answer = peer ? await party.dj.request(ask, { target: peer, timeoutMs: 15000 }).catch((): DjAnswer => ({ s: 504, why: 'away' })) : { s: 504, why: 'away' };
  }
  // Two songs at once is noise: Spotify starting stops the room's own song.
  if (answer.s < 300 && ask.b && isSong(party.movie.get()) && !media.paused && mayControl()) togglePlay();
  return answer;
}

/** Plays a free song for everyone, or puts it in Up next when something is on and `later` is asked. */
async function playFree(id: string, later: boolean): Promise<void> {
  if (!party?.selfId || !mayRunViz()) return;
  if (!party.mayAddMovie()) {
    toast('Only the captain can add songs and movies in this room.', 'error');
    return;
  }
  const song = await songById(id);
  const name = [song.artist, song.title].filter(Boolean).join(' - ').slice(0, 160);
  const now = party.movie.get();
  if (later && now) {
    if (upNextItems().length >= 20) {
      toast('Up next holds 20. Wait for a few to play.', 'error');
      return;
    }
    await party.upNext.set([...upNextItems(), { id: newRoomId(), url: songLink(id), name: name.slice(0, 120) }]);
    renderUpNext();
    toast(`${song.title} is in Up next.`, 'ok');
    return;
  }
  if (onSpotify() && spotifyNow()?.playing && djReady()) void askSpotify('PUT', '/me/player/pause');
  if (now?.id === `song-${id}`) {
    media.currentTime = 0;
    if (media.paused) togglePlay();
    return;
  }
  await startMovie({ id: `song-${id}`, kind: 'web', url: songLink(id), name, size: 0, mime: 'audio/mpeg', chunkSize: 0, cover: song.cover.slice(0, 400) });
  void autoStart(now?.id ?? null);
}

let tubeOff = false;
/** The music menu's search, besides Spotify: free songs, and YouTube where this site has its search switched on. */
async function findMusic(words: string): Promise<{ songs: FreeSong[]; tube: Found[]; error: string }> {
  let error = '';
  const [songs, tube] = await Promise.all([
    findSongs(words).catch((e) => ((error = errorText(e)), [] as FreeSong[])),
    tubeOff || !words
      ? ([] as Found[])
      : searchYouTube(`${words} song`).catch((e) => {
          tubeOff = e instanceof SearchOff;
          return [] as Found[];
        }),
  ]);
  return { songs, tube: tube.slice(0, 8), error };
}
async function vizControl(action: 'play' | 'pause' | 'next' | 'prev'): Promise<void> {
  if (!vizDrives()) return;
  if (onSpotify()) {
    const [m, p] = { play: ['PUT', 'play'], pause: ['PUT', 'pause'], next: ['POST', 'next'], prev: ['POST', 'previous'] }[action];
    const answer = await askSpotify(m, `/me/player/${p}`);
    if (answer.s >= 300) toast(djWhy(answer.why), 'error');
  } else if (action === 'next') {
    const next = upNextItems()[0];
    if (next) await playUpNext(next.id);
    else toast('Nothing is waiting in Up next.');
  } else if (action === 'prev') media.currentTime = 0;
  else if ((action === 'play') === media.paused) togglePlay();
}
/** How far down the small cameras reach when they sit in the top right corner, where Earthrise has its clock. */
function camsAtTopRight(): number {
  if (camFloat.hidden || camFloat.offsetParent === null) return 0;
  const c = camFloat.getBoundingClientRect();
  const s = stage.getBoundingClientRect();
  return c.right > s.left + s.width * 0.8 && c.top < s.top + s.height * 0.25 ? Math.round(c.bottom - s.top + 14) : 0;
}
const earthrise: EarthriseHost = {
  state: () => {
    const m = party?.movie.get() ?? null;
    const run = mayRunViz();
    const wide = app.dataset.layout === 'big' && document.fullscreenElement !== stage && window.innerWidth > 900;
    return {
      song: vizSong(),
      pos: vizPosition(),
      playing: onSpotify() ? !!spotifyNow()?.playing : m ? !media.paused : sharers().length > 0,
      queue: vizQueue(),
      drives: vizDrives(),
      connect: runsViz() && !spotifyOn(),
      add: run && party.mayAddMovie(),
      menu: run,
      mine: runsViz(),
      who: party?.selfId && vizBoss() ? nameOf(vizBoss()) : '',
      spotify: djReady(),
      library: runsViz() ? spotifyLibrary() : vizDj()?.library === true,
      mayConnect: vizOpen() && !(runsViz() ? spotifyOn() : vizDj()?.spotify === true),
      device: spotifyNow() && onSpotify() ? 'Spotify' : '',
      idle: run ? '*Search* a song / or *play* a file' : '*Waiting* for / *music*',
      calm: calmMotion(),
      top: Math.max(wide ? 84 : 0, camsAtTopRight()),
      bar: wide ? 84 : 0,
      side: camsAtTopRight() ? Math.round(stage.getBoundingClientRect().right - camFloat.getBoundingClientRect().left) : 0,
      bottom: (m ? 58 : 0) + (wide ? 76 : 0),
    };
  },
  bars: (into) => ear.bars(into),
  control: (action) => void vizControl(action),
  pick: (i) => {
    if (i < 0) return void vizControl(media.paused ? 'play' : 'pause');
    if (!onSpotify()) {
      const item = upNextItems()[i];
      if (item && vizDrives()) void playUpNext(item.id);
      return;
    }
    void (async () => {
      for (let n = 0; n <= i; n++) await vizControl('next');
    })();
  },
  connect: () => vizSpotifyBtn.click(),
  music: () => fileInput.click(),
  api: async (method, path, body) => {
    const a = await askSpotify(method, path, body);
    return { ok: a.s < 300, status: a.s, why: a.s < 300 ? '' : djWhy(a.why), json: () => Promise.resolve(a.j ?? {}) };
  },
  find: findMusic,
  free: (id, later) => void playFree(id, later).catch((e) => toast(errorText(e), 'error')),
  tube: (link) => {
    if (!mayRunViz()) return;
    const before = party.movie.get()?.id ?? null;
    void addLink(link, true).then(() => autoStart(before));
  },
  poke: () => pokeMovieControls(),
};
Object.assign(window, { opiEarthrise: earthrise });
// For the tests: what moves the bars.
(window as unknown as { opiViz?: () => unknown }).opiViz = () => ({ from: ear.from, song: vizSong(), state: earthrise.state() });

/** The one who runs it tells the room whether everyone may control it, and whether their Spotify is there. */
let tellingViz = false;
function tellViz(): void {
  if (tellingViz || !vizShown() || !runsViz()) return;
  const now = party.vizDj.get();
  // Standing in for someone who is away for a moment (a reload) is not taking it over from them
  if (now && now.by !== party.selfId && party.visualizer.get() === 'on') return;
  const want = myDj();
  if (now && now.by === want.by && now.open === want.open && now.spotify === want.spotify && now.library === want.library) return;
  tellingViz = true;
  party.vizDj
    .set(want)
    .catch(() => undefined)
    .finally(() => {
      tellingViz = false;
      renderViz();
    });
}

function renderViz(): void {
  const show = vizShown();
  const runs = runsViz();
  const forAll = !!party?.selfId && (runs || party.isHost());
  const was = !vizEl.hidden;
  vizEl.hidden = !show;
  stage.classList.toggle('viz-on', show);
  vizBtn.setAttribute('aria-pressed', String(show));
  vizBtn.classList.toggle('on', show);
  vizBtn.title = show ? (forAll ? 'Turn off the music visualizer for everyone' : 'Hide the music visualizer for you') : party?.selfId && party.mayAddMovie() ? 'Music visualizer for everyone' : 'Music visualizer, just for you';
  vizBtn.setAttribute('aria-label', vizBtn.title);
  $('viz-close').textContent = forAll ? 'Turn off' : 'Hide';
  vizSpotifyBtn.hidden = !runs || !spotifyOn(); // connecting is on Earthrise itself
  vizOpenBtn.hidden = !runs;
  vizOpenBtn.setAttribute('aria-checked', String(myVizOpen));
  $('viz-who').hidden = runs || !show;
  if (!runs && show) $('viz-who').textContent = vizOpen() ? `${nameOf(vizBoss())}'s music, everyone can control it` : `Only ${nameOf(vizBoss())} controls the music`;
  if (show) {
    ensureAudio();
    if (!vizFrame.hasAttribute('src')) vizFrame.src = 'earthrise/index.html';
  } else {
    vizFrame.removeAttribute('src');
    ear.stop();
    vizTap?.getTracks().forEach((t) => t.stop());
    vizTap = null;
  }
  if (show && runs && spotifyOn() && !spotifyTimer) void readSpotify();
  if (show && runs) tellViz();
  if (was !== show) renderFloat(); // the cameras go with it
}

function onVizChange(v: unknown): void {
  vizMine = null;
  renderViz();
  // Over: the next time is a new yes. Coming back into the room it says 'auto' for a moment first, which is not over.
  if (v !== 'on' && vizSeenOn) lendSpotify(false);
  vizSeenOn = v === 'on';
  if (v !== 'on' || plainOn()) return;
  // A moment later, when who put it on has arrived too
  window.setTimeout(() => {
    if (party.visualizer.get() !== 'on' || runsViz()) return;
    toast(`${nameOf(vizBoss())} put on the music visualizer.${app.dataset.layout === 'meet' ? ' Pick Big screen in the layout menu to see it.' : vizOpen() ? ' Everyone can control it.' : ''}`);
  }, 700);
}

function toggleViz(): void {
  if (!party?.selfId || plainSays()) return;
  const next = !vizShown();
  if (next && app.dataset.layout === 'meet') {
    wantedLayout = 'big'; // the meeting layout has no big screen to show it on
    applyLayout();
  }
  const v = party.visualizer.get();
  const onForAll = v === 'on' || (v !== 'off' && isSong(party.movie.get()));
  if (next && onForAll) {
    vizMine = null; // it was only hidden here
    renderViz();
  } else if (next ? party.mayAddMovie() : runsViz() || party.isHost()) {
    vizMine = null;
    lendSpotify(next);
    const dj = next ? myDj() : null;
    Promise.all([party.vizDj.set(dj), party.visualizer.set(next ? 'on' : 'off')]).then(renderViz, (e) => toast(errorText(e), 'error'));
  } else {
    vizMine = next;
    renderViz();
  }
  $<HTMLDetailsElement>('more-menu').open = false;
}
vizBtn.addEventListener('click', toggleViz);
$('viz-close').addEventListener('click', toggleViz);
vizOpenBtn.addEventListener('click', () => {
  myVizOpen = !myVizOpen;
  if (myVizOpen) lendSpotify(true); // switching it on is saying yes
  // The captain standing in for whoever left takes it over by using the switch
  if (party.visualizer.get() === 'on' && party.vizDj.get()?.by !== party.selfId) void party.vizDj.set(myDj()).then(renderViz, () => undefined);
  localStorage.setItem('opi-viz-open', myVizOpen ? 'on' : 'off');
  renderViz();
  toast(
    myVizOpen
      ? spotifyOn()
        ? 'Everyone can control the music now, and pick from your Spotify: search, liked, recent and playlists that are not private.'
        : 'Everyone can control the music now.'
      : 'Only you control the music now.',
  );
});
/** The person whose Spotify it is runs the visualizer, so the switch for sharing it is theirs. */
async function runVizMyself(): Promise<void> {
  lendSpotify(true);
  if (party.visualizer.get() === 'on' && party.vizDj.get()?.by === party.selfId) return;
  await Promise.all([party.vizDj.set(myDj()), party.visualizer.set('on')]);
}
vizSpotifyBtn.addEventListener('click', () => {
  if (spotifyOn() && !runsViz()) {
    void runVizMyself().then(renderViz, (e) => toast(errorText(e), 'error'));
    return;
  }
  if (spotifyOn()) {
    spotifyOff();
    renderViz();
    void readSpotify();
    toast('Spotify is disconnected from this browser.');
    return;
  }
  connectSpotify().then(
    async (ok) => {
      if (ok) {
        await runVizMyself();
        toast(`Spotify connected. Pick a song in the music menu. ${myVizOpen ? 'Everyone can pick from it too; the switch at the top left changes that. ' : ''}To let everyone hear it, share the Spotify tab with its sound.`, 'ok', 14000);
      }
      renderViz();
    },
    (err) => toast(`Couldn't connect Spotify: ${errorText(err)}`, 'error', 9000),
  );
});

/** The browser of whoever runs it asks Spotify what is on every few seconds, and tells the room only when something changed. */
async function readSpotify(): Promise<void> {
  window.clearTimeout(spotifyTimer);
  spotifyTimer = 0;
  if (!party?.selfId) return;
  const was = party.nowPlaying.get();
  if (!vizShown() || !runsViz() || !spotifyOn()) {
    if (was && (was.by === party.selfId || (party.isHost() && !party.online().has(was.by)))) await party.nowPlaying.set(null).catch(() => undefined);
    return;
  }
  spotifyTimer = -1; // busy asking
  let wait = 3000;
  try {
    const s = await spotifySong();
    if (s === null && was) await party.nowPlaying.set(null);
    if (s) {
      const expected = was ? was.pos + (was.playing ? Date.now() - was.at : 0) : 0;
      const same = was && was.by === party.selfId && was.id === s.id && was.playing === s.playing && Math.abs(expected - s.pos) < 1200;
      if (!same || spotifyQueueMoved) {
        const next = was?.id === s.id && was.next && !spotifyQueueMoved ? was.next : await spotifyNext().catch(() => []);
        spotifyQueueMoved = false;
        await party.nowPlaying.set({ ...s, next, at: Date.now(), by: party.selfId });
      }
    }
  } catch (err) {
    wait = 20000;
    toast(`Spotify: ${errorText(err)}`, 'error');
    renderViz();
  }
  spotifyTimer = window.setTimeout(() => void readSpotify(), wait);
}

// ---------- Voices: who is talking, and lowering the movie for them ----------
let audioCtx: AudioContext | null = null;
const meters = new Map<string, { stream: MediaStream; analyser: AnalyserNode; source: MediaStreamAudioSourceNode; lastLoud: number; peak: number }>();
const meterBuf = new Float32Array(512);

function ensureAudio(): void {
  try {
    audioCtx ??= new AudioContext();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => undefined);
  } catch {
    audioCtx = null; // no Web Audio: no talk detection, everything else works
  }
}

function meterFor(userId: string, stream: MediaStream | null): void {
  const existing = meters.get(userId);
  if (existing && existing.stream === stream) return;
  dropMeter(userId);
  if (!audioCtx || !stream || !stream.getAudioTracks().length) return;
  try {
    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    meters.set(userId, { stream, analyser, source, lastLoud: 0, peak: 0 });
  } catch {
    // this stream cannot be measured; skip it
  }
}

function dropMeter(userId: string): void {
  const m = meters.get(userId);
  if (!m) return;
  m.source.disconnect();
  meters.delete(userId);
}

function checkVoices(): void {
  if (!party?.selfId) return;
  const now = performance.now();
  let someoneTalking = false;
  for (const [userId, m] of meters) {
    m.analyser.getFloatTimeDomainData(meterBuf);
    let sum = 0;
    for (const s of meterBuf) sum += s * s;
    const rms = Math.sqrt(sum / meterBuf.length);
    m.peak = Math.max(m.peak * 0.97, rms); // loudest lately, for the test readout
    const self = userId === party.selfId;
    const micLive = self ? micOn : (party.profiles.get(userId)?.mic ?? true);
    if (micLive && rms > 0.035) m.lastLoud = now;
    const talking = now - m.lastLoud < 700;
    tiles.get(userId)?.el.classList.toggle('speaking', talking);
    minis.get(userId)?.el.classList.toggle('speaking', talking);
    pipCallItems.get(userId)?.el.classList.toggle('speaking', talking);
    callStage.speaking(userId, talking);
    if (talking && !self) someoneTalking = true;
  }
  const target = duckCheck.checked && roomProOn && someoneTalking ? 0.3 : 1;
  // Drop quickly when someone starts, come back up slowly after they stop.
  duckLevel += (target - duckLevel) * (target < duckLevel ? 0.5 : 0.12);
  if (Math.abs(duckLevel - target) < 0.01) duckLevel = target;
  applyVolume();
}
window.setInterval(checkVoices, 100);
// For tests and troubleshooting: which voices are being measured.
(window as unknown as { opiVoices?: () => unknown }).opiVoices = () => ({
  ctx: audioCtx?.state ?? 'none',
  meters: [...meters.entries()].map(([id, m]) => ({ id: id.slice(0, 6), tracks: m.stream.getAudioTracks().map((t) => [t.enabled, t.muted, t.readyState]), peak: Math.round(m.peak * 1000) / 1000 })),
  duck: duckLevel,
});

// ---------- Deleting the movie from this device ----------
function canDeleteCopy(m: MovieMeta): boolean {
  if (m.kind && m.kind !== 'file') return false;
  if (localSource && localSourceId === m.id) return false;
  return !!store && store.meta.id === m.id;
}

let endHandledFor: string | null = null;

function onMovieEnded(): void {
  const m = party?.movie.get();
  if (!m || endHandledFor === m.id) return;
  endHandledFor = m.id;
  systemMessage(lineFor(m.id, LAND_HO));
  if (autoLeaveSelect.value === 'end') startLeaveCountdown('The movie ended.');
  // Kept movies stay: the person asked for that on the Downloads page.
  if (autoDeleteCheck.checked && !keepMovies() && canDeleteCopy(m)) void deleteMyCopy(true);
  onUpNextEnd();
}

/** Followers are often stopped on the last frame instead of playing past it, so "ended" may never fire. */
function checkForEnd(): void {
  const m = party?.movie.get();
  if (!m || !player.dataset.movie) return;
  const d = media.duration;
  if (!Number.isFinite(d) || d <= 0) return;
  if (media.currentTime < d - 5 && endHandledFor === m.id) endHandledFor = null; // watching again
  if (media.paused && media.currentTime >= d - 0.5) onMovieEnded();
}

async function deleteMyCopy(auto: boolean): Promise<void> {
  const m = party.movie.get();
  if (!m || !canDeleteCopy(m)) return;
  deletedFor = m.id;
  await stopDownload();
  await removeSavedMovie(m.id).catch(() => undefined);
  clearPlayer();
  renderAll();
  publishProfileNow();
  toast(auto ? 'Movie over. It was deleted from this device.' : 'Deleted from this device.', 'ok');
}

deleteNowBtn.addEventListener('click', () => {
  if (!confirm('Delete the movie from this device now? You stop watching until you press Watch again.')) return;
  void deleteMyCopy(false);
});
$('watch-again-btn').addEventListener('click', () => {
  deletedFor = null;
  queueMovie(party.movie.get());
});

// ---------- Little nods: original pirate touches ----------
// All original: no characters, logos, art or lines from the show. The hat is this site's own drawing.
const HAT = 'hat';
const CAST_OFF = [
  'Anchors up. The movie is under way.',
  'Full sail ahead. Enjoy the voyage.',
  "All hands on deck, it's showtime.",
  'The crew is aboard. Casting off.',
  'Steady as she goes.',
];
const LAND_HO = ["Land ho! That's the end of this voyage.", 'And that is the voyage. Same ship next time?', 'Docked. What did the crew think?'];

/** The same line on every screen for the same movie. */
function lineFor(seed: string, lines: string[]): string {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return lines[Math.abs(h) % lines.length];
}

let castOffFor: string | null = null;
/** A captain line in the chat when a movie starts from the top. */
function castOffLine(pb: Playback | null): void {
  const m = party.movie.get();
  if (!pb?.playing || !m || castOffFor === m.id) return;
  castOffFor = m.id;
  if (pb.pos < 3) systemMessage(lineFor(m.id, CAST_OFF));
}

/** The hidden straw hat: it drops onto that person's camera (or the stage, or the lobby card). */
function dropHat(userId: string | null): void {
  const art = document.querySelector('svg.straw-hat');
  if (!art) return;
  const inRoom = !!party?.selfId && !app.hidden;
  // their camera tile when it is on screen (the crew panel may be closed), else the stage
  const tile = inRoom && userId ? tiles.get(userId)?.el : undefined;
  const tileShown = !!tile && tile.getBoundingClientRect().width > 60 && getComputedStyle(tile).visibility !== 'hidden';
  const target = tileShown ? tile : inRoom ? stage : document.querySelector<HTMLElement>('.lobby-card');
  if (!target) return;
  target.querySelector('.hat-drop')?.remove();
  const hat = art.cloneNode(true) as SVGElement;
  hat.setAttribute('class', 'hat-drop');
  hat.setAttribute('aria-hidden', 'true');
  target.classList.add('hat-host');
  target.append(hat);
  window.setTimeout(() => hat.remove(), 7000);
  if (!inRoom) toast('You found the straw hat. It suits you.', 'ok');
  else if (userId === party.selfId) toast('You found the straw hat. The crew can see it on you.', 'ok');
  else if (userId) toast(`${nameOf(userId)} found the straw hat.`, 'info');
}

/** The logo: to the front page, and out of a room only after asking. */
function goHome(): void {
  logoTaps = [];
  if (!app.hidden) return $<HTMLDialogElement>('home-sheet').showModal();
  $('tour-btn').click();
}
$('home-stay').addEventListener('click', () => $<HTMLDialogElement>('home-sheet').close());
$('home-go').addEventListener('click', () => {
  $<HTMLButtonElement>('home-go').disabled = true;
  void leaveRoom();
});
for (const b of document.querySelectorAll<HTMLElement>('.brand')) {
  if (b.closest('#landing')) continue;
  b.tabIndex = 0;
  b.setAttribute('role', 'link');
  b.title = 'Home';
  b.setAttribute('aria-label', 'OnePieceIt, home');
  b.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') goHome();
  });
}
// Tap the logo five times quickly
let logoTaps: number[] = [];
let logoWait = 0;
document.addEventListener('click', (e) => {
  if (!(e.target as HTMLElement).closest('.brand')) return;
  const now = Date.now();
  logoTaps = [...logoTaps.filter((t) => now - t < 2500), now];
  window.clearTimeout(logoWait);
  if (logoTaps.length < 5) {
    // One press goes home; five quick ones drop the hat
    if (!(e.target as HTMLElement).closest('.landing, #landing')) logoWait = window.setTimeout(goHome, logoTaps.length > 1 ? 700 : 260);
    return;
  }
  logoTaps = [];
  const inRoom = !!party?.selfId && !app.hidden;
  dropHat(inRoom ? party.selfId : null);
  if (inRoom) party.react.send({ emoji: HAT }).catch(() => undefined);
});

/** Type "treasure" anywhere outside a text box: gold coins rain down. */
let typed = '';
document.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('input, textarea, select, [contenteditable]') || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
  typed = (typed + e.key.toLowerCase()).slice(-8);
  if (typed !== 'treasure') return;
  typed = '';
  findTreasure();
});

function findTreasure(): void {
  const layer = document.createElement('div');
  layer.className = 'coin-rain';
  layer.setAttribute('aria-hidden', 'true');
  const calm = document.body.classList.contains('calm');
  for (let i = 0; i < (calm ? 0 : 28); i++) {
    const coin = document.createElement('i');
    coin.style.left = `${Math.random() * 100}%`;
    coin.style.animationDelay = `${Math.random() * 0.9}s`;
    coin.style.animationDuration = `${1.6 + Math.random() * 1.2}s`;
    layer.append(coin);
  }
  document.body.append(layer);
  window.setTimeout(() => layer.remove(), 4000);
  toast('You found the treasure. Turns out it was the crew all along.', 'ok');
}

// ---------- Recording the room ----------
// Records this tab (the movie, the cameras and everyone's voices) plus this person's mic, into a file on this
// device: straight into the folder from the Downloads page when there is one, otherwise saved when it stops.
// Everyone in the room sees a Recording badge and is told when it starts and stops.
const recBtn = $<HTMLButtonElement>('rec-btn');
const recBadge = $('rec-badge');
let recorder: MediaRecorder | null = null;
let recCapture: MediaStream | null = null;
let recMix: AudioNode[] = [];
let recSink: { write(b: Blob): Promise<void>; close(): Promise<void>; abort(): Promise<void>; done(): Promise<void> } | null = null;
let recWrites: Promise<void> = Promise.resolve();
const recSeen = new Map<string, boolean>();

function recMime(): string {
  const options = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
  return options.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
}

function recFileName(mime: string): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const title = roomTitle(party.roomId);
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}`;
  return `OnePieceIt${title ? ` ${title}` : ''} ${stamp}.${mime.startsWith('video/mp4') ? 'mp4' : 'webm'}`;
}

/** Where the recording goes: the picked folder, else the browser's own storage (saved as a download at the end). */
async function openRecSink(fileName: string): Promise<NonNullable<typeof recSink>> {
  if (canPickFolder()) downloadsFolder ??= await recallFolder();
  if (downloadsFolder && (await folderAccess(false))) {
    const folder = downloadsFolder;
    const out = await (await folder.getFileHandle(fileName, { create: true })).createWritable();
    return {
      write: (b) => out.write(b),
      close: () => out.close(),
      abort: () => out.abort().catch(() => undefined),
      done: async () => toast(`Recording saved in your folder "${folder.name}".`, 'ok', 8000),
    };
  }
  // The browser's own storage keeps a long recording out of memory. Only the latest recording is kept there.
  let file: FileSystemFileHandle | null = null;
  let out: FileSystemWritableFileStream | null = null;
  const parts: Blob[] = [];
  try {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('recordings', { create: true });
    for await (const name of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) await dir.removeEntry(name).catch(() => undefined);
    file = await dir.getFileHandle(fileName, { create: true });
    out = await file.createWritable();
  } catch {
    file = null;
    out = null; // no writable files here (Safari): keep the pieces in memory instead
  }
  return {
    write: async (b) => {
      if (out) await out.write(b);
      else parts.push(b);
    },
    close: async () => {
      await out?.close();
    },
    abort: async () => {
      await out?.abort().catch(() => undefined);
    },
    done: async () => {
      const blob = file ? await file.getFile() : new Blob(parts, { type: recorder?.mimeType || 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.append(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      toast(`Recording saved: ${fileName} (${formatBytes(blob.size)}).`, 'ok', 8000);
    },
  };
}

async function startRecording(): Promise<void> {
  if (recorder) return;
  const md = navigator.mediaDevices as MediaDevices | undefined;
  if (!md?.getDisplayMedia || typeof MediaRecorder === 'undefined') {
    toast('Recording needs Chrome, Edge or Firefox on a computer.', 'error');
    return;
  }
  let capture: MediaStream;
  try {
    capture = await md.getDisplayMedia({
      video: { frameRate: 30 },
      audio: true,
      preferCurrentTab: true,
      selfBrowserSurface: 'include',
      surfaceSwitching: 'exclude',
    } as DisplayMediaStreamOptions);
  } catch (err) {
    if (!(err instanceof DOMException && err.name === 'NotAllowedError')) toast(`Couldn't start recording: ${errorText(err)}`, 'error');
    return;
  }
  // One sound track: the tab's sound (movie and voices) plus this person's mic.
  const tracks: MediaStreamTrack[] = [...capture.getVideoTracks()];
  ensureAudio();
  const mic = localStream?.getAudioTracks()[0];
  if (audioCtx && (capture.getAudioTracks().length || mic)) {
    const dest = audioCtx.createMediaStreamDestination();
    const nodes: AudioNode[] = [dest];
    for (const t of [...capture.getAudioTracks(), ...(mic ? [mic] : [])]) {
      const src = audioCtx.createMediaStreamSource(new MediaStream([t]));
      src.connect(dest);
      nodes.push(src);
    }
    recMix = nodes;
    tracks.push(...dest.stream.getAudioTracks());
  } else tracks.push(...capture.getAudioTracks());
  const mime = recMime();
  const fileName = recFileName(mime);
  let sink: NonNullable<typeof recSink>;
  try {
    sink = await openRecSink(fileName);
  } catch (err) {
    capture.getTracks().forEach((t) => t.stop());
    toast(`Couldn't start recording: ${errorText(err)}`, 'error');
    return;
  }
  const rec = new MediaRecorder(new MediaStream(tracks), mime ? { mimeType: mime, videoBitsPerSecond: 2_500_000 } : undefined);
  recorder = rec;
  recCapture = capture;
  recSink = sink;
  recWrites = Promise.resolve();
  rec.ondataavailable = (e) => {
    if (!e.data.size) return;
    recWrites = recWrites.then(() => sink.write(e.data)).catch((err) => {
      toast(`Recording stopped: couldn't save it (${errorText(err)}).`, 'error');
      void stopRecording();
    });
  };
  capture.getVideoTracks()[0]?.addEventListener('ended', () => void stopRecording()); // stopped from the browser's bar
  rec.start(2000);
  renderRecButton();
  publishProfileNow();
  systemMessage('You started recording this room');
  toast('Recording. Everyone in the room can see that you are.', 'info');
}

async function stopRecording(): Promise<void> {
  const rec = recorder;
  const sink = recSink;
  if (!rec || !sink) return;
  recorder = null;
  recSink = null;
  const stopped = new Promise<void>((resolve) => rec.addEventListener('stop', () => resolve(), { once: true }));
  if (rec.state !== 'inactive') rec.stop();
  await stopped;
  recCapture?.getTracks().forEach((t) => t.stop());
  recCapture = null;
  for (const n of recMix) n.disconnect();
  recMix = [];
  renderRecButton();
  publishProfileNow();
  systemMessage('You stopped recording');
  try {
    await recWrites;
    await sink.close();
    await sink.done();
  } catch (err) {
    await sink.abort();
    toast(`Couldn't save the recording: ${errorText(err)}`, 'error');
  }
}

function renderRecButton(): void {
  const on = !!recorder;
  recBtn.classList.toggle('on', on);
  recBtn.setAttribute('aria-pressed', String(on));
  recBtn.setAttribute('aria-label', on ? 'Stop recording' : 'Record the room');
  recBtn.title = on ? 'Stop recording and save the file' : 'Record the room to a file on this device';
  renderRecBadge();
}

/** The badge in the top bar: who is recording right now, this person included. */
function renderRecBadge(): void {
  if (!party?.selfId) return;
  const who: string[] = [];
  if (recorder) who.push('You');
  for (const id of party.online()) {
    if (id !== party.selfId && party.profiles.get(id)?.rec) who.push(nameOf(id));
  }
  // Always shown, so everyone knows either way: a calm Not recorded, or who is recording right now.
  recBadge.hidden = false;
  recBadge.classList.toggle('off', !who.length);
  recBadge.textContent = who.length ? `Recording: ${listNames(who)}` : 'Not recorded';
  recBadge.title = who.length
    ? `${listNames(who)} ${who.length === 1 && who[0] !== 'You' ? 'is' : 'are'} recording this room to a file on their device`
    : 'Nobody is recording this room. If someone starts, everyone sees it here.';
}

/** Tells everyone when someone starts or stops recording (and about a recording already going when they join). */
function noticeRecording(userId: string, on: boolean, name: string): void {
  const was = recSeen.get(userId) ?? false;
  if (was === on) return;
  recSeen.set(userId, on);
  const text = on ? `${name} started recording this room` : `${name} stopped recording`;
  systemMessage(text);
  toast(on ? `${name} is recording this room.` : `${name} stopped recording.`, 'info');
}

// Phones and tablets can't capture a tab, so the button only shows where recording works.
recBtn.hidden = !navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === 'undefined';
recBtn.addEventListener('click', () => void (recorder ? stopRecording() : startRecording()));

// ---------- Downloads on this device ----------
const downloadsSheet = $<HTMLDialogElement>('downloads-sheet');
const downloadsList = $('downloads-list');
const downloadsTotal = $('downloads-total');
const keepCheck = $<HTMLInputElement>('keep-check');
const dlDeleteSelected = $<HTMLButtonElement>('downloads-delete-selected');
const dlDeleteAll = $<HTMLButtonElement>('downloads-delete-all');
const folderHint = $('folder-hint');
const folderAllowBtn = $<HTMLButtonElement>('folder-allow-btn');
const folderPickBtn = $<HTMLButtonElement>('folder-pick-btn');
const folderDeleteSelected = $<HTMLButtonElement>('folder-delete-selected');
const folderList = $('folder-list');
const VIDEO_FILE = /\.(mp4|m4v|mkv|webm|mov|avi|ogv)$/i;
let downloadsFolder: DownloadsFolder | null = null;
let savedMovies: SavedMovie[] = [];
const copying = new Set<string>();

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** A movie's name as a file name Windows and macOS accept. */
function folderFileName(name: string): string {
  const clean = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 150) || 'movie';
  return VIDEO_FILE.test(clean) ? clean : `${clean}.mp4`;
}

async function folderAccess(ask: boolean): Promise<boolean> {
  if (!downloadsFolder) return false;
  try {
    if ((await downloadsFolder.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
    return ask && (await downloadsFolder.requestPermission({ mode: 'readwrite' })) === 'granted';
  } catch {
    return false;
  }
}

/** Copies a finished movie into the picked folder. Called when a download completes and from the list. */
async function copyToFolder(id: string, name: string, fromList: boolean): Promise<void> {
  if (copying.has(id) || !canPickFolder()) return;
  downloadsFolder ??= await recallFolder();
  if (!downloadsFolder) return;
  if (!(await folderAccess(fromList))) {
    if (!fromList) toast(`Open Downloads and press Allow access to copy it into "${downloadsFolder.name}".`, 'info');
    return;
  }
  copying.add(id);
  if (downloadsSheet.open) void renderDownloads();
  try {
    await copySavedMovie(id, downloadsFolder, folderFileName(name));
    toast(`Copied into your folder "${downloadsFolder.name}".`, 'ok');
  } catch (err) {
    toast(`Couldn't copy it into the folder: ${errorText(err)}`, 'error');
  } finally {
    copying.delete(id);
    if (downloadsSheet.open) void renderDownloads();
  }
}

function checkRow(id: string, title: string, detail: string, group: string): { li: HTMLLIElement; tools: HTMLElement } {
  const li = document.createElement('li');
  li.className = 'download-row';
  const box = document.createElement('label');
  box.className = 'download-pick';
  const check = document.createElement('input');
  check.type = 'checkbox';
  check.dataset.id = id;
  check.dataset.group = group;
  check.setAttribute('aria-label', `Select ${title}`);
  box.append(check);
  const text = document.createElement('div');
  text.className = 'download-text';
  const name = document.createElement('strong');
  name.textContent = title;
  const sub = document.createElement('span');
  sub.textContent = detail;
  text.append(name, sub);
  const tools = document.createElement('div');
  tools.className = 'download-tools';
  li.append(box, text, tools);
  return { li, tools };
}

function savedRow(m: SavedMovie, playing: boolean): HTMLLIElement {
  const have = m.have >= 1 ? 'whole movie' : `${Math.floor(m.have * 100)}% here`;
  const notes = [formatBytes(m.size), have];
  if (playing) notes.push('open now');
  if (copying.has(m.id)) notes.push('copying to your folder');
  else if (m.copied) notes.push('also in your folder');
  const { li, tools } = checkRow(m.id, m.name, notes.join(' · '), 'saved');
  if (downloadsFolder && m.have >= 1 && !copying.has(m.id)) {
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'btn small';
    copy.dataset.icon = 'folder';
    copy.textContent = m.copied ? 'Copy again' : 'Copy to folder';
    copy.addEventListener('click', () => void copyToFolder(m.id, m.name, true));
    tools.append(copy);
  }
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'btn icon ghost small';
  del.dataset.icon = 'trash';
  del.setAttribute('aria-label', `Delete ${m.name}`);
  del.title = 'Delete from this device';
  del.addEventListener('click', () => {
    if (!confirm(`Delete "${m.name}" from this device? You would have to download it again.`)) return;
    void deleteSaved([m.id]);
  });
  tools.append(del);
  return li;
}

function selected(group: string): string[] {
  return [...document.querySelectorAll<HTMLInputElement>(`input[data-group="${group}"]:checked`)].map((c) => c.dataset.id!);
}

function syncSelected(): void {
  const saved = selected('saved').length;
  dlDeleteSelected.disabled = !saved;
  dlDeleteSelected.textContent = saved ? `Delete selected (${saved})` : 'Delete selected';
  const inFolder = selected('folder').length;
  folderDeleteSelected.disabled = !inFolder;
  folderDeleteSelected.textContent = inFolder ? `Remove selected from the folder (${inFolder})` : 'Remove selected from the folder';
}

async function deleteSaved(ids: string[]): Promise<void> {
  for (const id of ids) {
    if (store?.meta.id === id) {
      const m = party?.movie.get();
      if (m?.id === id && canDeleteCopy(m)) {
        await deleteMyCopy(false);
        continue;
      }
      await stopDownload();
    }
    await removeSavedMovie(id).catch(() => undefined);
  }
  if (ids.length > 1) toast(`Deleted ${plural(ids.length, 'movie', 'movies')} from this device.`, 'ok');
  else if (!party?.movie.get() || party.movie.get()?.id !== ids[0]) toast('Deleted from this device.', 'ok');
  await renderDownloads();
}

async function renderFolder(): Promise<void> {
  folderList.replaceChildren();
  folderDeleteSelected.hidden = true;
  folderAllowBtn.hidden = true;
  if (!canPickFolder()) {
    folderHint.textContent = "This browser can't save to a folder. Chrome and Edge on a computer can.";
    folderPickBtn.hidden = true;
    return;
  }
  downloadsFolder ??= await recallFolder();
  if (!downloadsFolder) {
    folderHint.textContent = 'Finished movies are copied here too.';
    folderPickBtn.textContent = 'Choose a folder';
    return;
  }
  folderPickBtn.textContent = 'Change folder';
  if (!(await folderAccess(false))) {
    folderHint.textContent = `Your folder is "${downloadsFolder.name}". The browser asks for your OK again after a restart.`;
    folderAllowBtn.hidden = false;
    return;
  }
  const files: Array<{ name: string; size: number }> = [];
  try {
    for await (const entry of downloadsFolder.values()) {
      if (entry.kind !== 'file' || !VIDEO_FILE.test(entry.name)) continue;
      const file = await (entry as FileSystemFileHandle).getFile().catch(() => null);
      files.push({ name: entry.name, size: file?.size ?? 0 });
    }
  } catch (err) {
    folderHint.textContent = `Couldn't open "${downloadsFolder.name}": ${errorText(err)}`;
    return;
  }
  files.sort((a, b) => a.name.localeCompare(b.name));
  const used = files.reduce((n, f) => n + f.size, 0);
  folderHint.textContent = files.length
    ? `"${downloadsFolder.name}" has ${plural(files.length, 'video', 'videos')}, ${formatBytes(used)}. New downloads are copied here when they finish.`
    : `"${downloadsFolder.name}" has no videos yet. New downloads are copied here when they finish.`;
  folderList.replaceChildren(...files.map((f) => checkRow(f.name, f.name, formatBytes(f.size), 'folder').li));
  folderDeleteSelected.hidden = !files.length;
}

async function renderDownloads(): Promise<void> {
  try {
    savedMovies = await listSavedMovies();
  } catch {
    savedMovies = [];
  }
  if (canPickFolder()) downloadsFolder ??= await recallFolder(); // the rows offer Copy when there is a folder
  const open = store?.meta.id ?? null;
  // the open movie's progress is saved every few seconds, so read it live
  for (const m of savedMovies) if (store && m.id === open) m.have = store.fraction;
  downloadsList.replaceChildren(...savedMovies.map((m) => savedRow(m, m.id === open)));
  if (!savedMovies.length) {
    const li = document.createElement('li');
    li.className = 'downloads-empty';
    li.textContent = 'No movies are saved on this device.';
    downloadsList.append(li);
  }
  const used = savedMovies.reduce((n, m) => n + m.onDisk, 0);
  let total = savedMovies.length ? `${plural(savedMovies.length, 'movie', 'movies')}, ${formatBytes(used)} in all.` : 'Nothing saved yet.';
  const est = await navigator.storage?.estimate?.().catch(() => null);
  if (est?.quota) total += ` This browser can use about ${formatBytes(Math.max(0, est.quota - (est.usage ?? 0)))} more.`;
  downloadsTotal.textContent = total;
  dlDeleteAll.disabled = !savedMovies.length;
  await renderFolder();
  syncSelected();
}

// ---------- Games: on the big screen in a room, over the whole page on the start page ----------
const gamesSheet = $<HTMLDialogElement>('games-sheet');
const gamesFrame = $<HTMLIFrameElement>('games-frame');
const stageGameEl = $('stage-game');
const stageGameFrame = $<HTMLIFrameElement>('stage-game-frame');
const GAME_NAMES: Record<string, string> = { 'play.html': 'Pinch Shot', 'pool.html': 'Eight Ball', 'four.html': 'Four in a Row', 'memory.html': 'Memory', 'chess.html': 'Chess', 'stocks.html': 'Stock School', 'race.html': 'Lap Dash', 'land.html': 'Land Grab', 'worms.html': 'Glow Worms', 'sketch.html': 'Sketch It', 'snakes.html': 'Snakes and Ladders', 'flip.html': 'Sun and Moon', 'boxes.html': 'Box It' };
const isGame = (g: unknown): g is string => typeof g === 'string' && Object.hasOwn(GAME_NAMES, g);
/** The TV home takes the same place on the big screen as a game. */
const HOME = 'home';
const bigName = (g: string) => (g === HOME ? 'TV home' : GAME_NAMES[g]);
/** This person opened the current game from the TV home, so closing it goes back there. */
let fromHome = false;

/** Your own choice while the room has a game on: a game just for you, null when you hid it, undefined to follow the room. */
let myGame: string | null | undefined;
/** The layout while a game is on: cameras beside it, until you pick another. */
let gameLayout: Layout = 'split';

/** The game the room has on, checked, as it comes from another browser. */
function roomGame(): StageGame | null {
  const s = party?.selfId ? party.stageGame.get() : null;
  return s && (isGame(s.g) || s.g === HOME) && typeof s.by === 'string' ? s : null;
}
/** The game on this big screen, or null. */
function gameUp(): string | null {
  if (!party?.selfId || tvMode) return null;
  return myGame !== undefined ? myGame : (roomGame()?.g ?? null);
}
/** Closing takes the game off everyone's screen for whoever opened it and the captain. The rest only hide it. */
function mayCloseGame(): boolean {
  const s = roomGame();
  return !!s && (s.by === party.selfId || party.isHost() || !party.online().has(s.by));
}

/** Puts a game in a frame, or empties the frame. Leaving a game unloads it, so its camera and sound stop. The game
 *  cannot say goodbye as it unloads, so this page tells the room it got up. */
function loadGame(frame: HTMLIFrameElement, game: string | null): void {
  if ((frame.getAttribute('src') || null) === game) return;
  if (gameHello && inRoomNow()) party.game.send({ g: gameHello, d: { t: 'leave' } }).catch(() => undefined);
  gameHello = null;
  if (game) {
    frame.src = game;
    frame.focus();
  } else frame.removeAttribute('src');
}

function renderStageGame(): void {
  const g = gameUp();
  const was = !stageGameEl.hidden;
  stageGameEl.hidden = !g;
  stage.classList.toggle('game-on-stage', !!g);
  app.classList.toggle('gaming', !!g);
  app.dataset.game = g === HOME ? 'home' : (g ?? '').replace('.html', ''); // where the small cameras go in full screen
  if (inRoomNow() || !g) loadGame(stageGameFrame, g === HOME ? null : g);
  stageGameFrame.hidden = g === HOME;
  $('stage-game-list').hidden = g === HOME;
  tvHome.show(g === HOME);
  stage.classList.toggle('with-remote', g === HOME && mayDriveHome());
  if (g) {
    const s = roomGame();
    const shared = s?.g === g ? s : null;
    $('stage-game-name').textContent = bigName(g);
    $('stage-game-by').textContent = !shared ? 'Only on your screen' : shared.by === party.selfId ? "On everyone's screen" : `${nameOf(shared.by)} opened it`;
    $('stage-game-close').textContent = shared && mayCloseGame() ? 'Close for everyone' : shared ? 'Hide' : 'Close';
  }
  if (was !== !!g) {
    renderViz(); // it rests behind a game
    applyLayout();
  }
}

function onStageGame(): void {
  const s = roomGame();
  myGame = undefined;
  gameLayout = 'split';
  if (s && s.by !== party.selfId && party.online().has(s.by) && party.playback.get()?.playing) {
    // Never over a film someone is watching: they get to choose.
    myGame = null;
    toastAction(`${nameOf(s.by)} opened ${bigName(s.g)}`, 'Open', () => openGames(s.g));
  }
  renderStageGame();
}

function closeStageGame(): void {
  const s = roomGame();
  if (fromHome && s && s.g !== HOME && s.by === party.selfId && s.g === gameUp()) return playGame(HOME);
  if (s && s.g === gameUp() && mayCloseGame()) party.stageGame.set(null).then(onStageGame, (e) => toast(errorText(e), 'error'));
  else {
    myGame = s ? null : undefined;
    renderStageGame();
  }
}

let gameWait = 0;
/** The room is on the screen but still connecting: the game opens on the big screen as soon as it can. */
function playWhenReady(game: string): void {
  window.clearInterval(gameWait);
  gamesSheet.close();
  const began = Date.now();
  let told = false;
  gameWait = window.setInterval(() => {
    const waited = Date.now() - began;
    if (app.hidden || inRoomNow() || waited > 60000) {
      window.clearInterval(gameWait);
      if (inRoomNow()) playGame(game);
    } else if (!told && waited > 600) {
      told = true;
      toast(`${bigName(game)} opens as soon as the room is connected.`);
    }
  }, 60);
}
/** Opens a game. In a room it goes on everyone's big screen; if someone else already has another one on, only on yours. */
function playGame(game: string): void {
  if (deckPage(game) && !deckOn()) return;
  if (!inRoomNow()) return app.hidden ? showGame(game) : playWhenReady(game);
  gamesSheet.close();
  gameLayout = 'split';
  const s = roomGame();
  fromHome = game !== HOME && (fromHome || gameUp() === HOME);
  if (game === HOME) homeSince = bigScreenNow();
  if (s && s.g !== game && !mayCloseGame()) myGame = game;
  else {
    myGame = undefined;
    // The captain can take the remote of a TV home someone else opened
    const take = game === HOME && s?.by !== party.selfId && mayCloseGame();
    if (s?.g !== game || take) {
      party.stageGame.set({ g: game, by: party.selfId, at: Date.now() }).then(onStageGame, (e) => toast(errorText(e), 'error'));
      return;
    }
  }
  renderStageGame();
  applyLayout();
}

// ---------- TV home: the real Glass Home on the big screen, run by whoever opened it (tvhome.ts, public/glass) ----------
/** What is on the big screen besides the TV home, so the home can step aside when the person with the remote starts something. */
const bigScreenNow = () => `${party?.movie.get()?.id ?? ''}|${shareTakesStage()}`;
let homeSince = '';
function leaveHome(): void {
  if (roomGame()?.g === HOME && mayCloseGame()) party.stageGame.set(null).then(onStageGame, (e) => toast(errorText(e), 'error'));
  else if (gameUp() === HOME) {
    myGame = roomGame() ? null : undefined;
    renderStageGame();
  }
}
function musicFromHome(): void {
  leaveHome();
  if (!vizShown()) window.setTimeout(() => !vizShown() && toggleViz(), 400);
}
// The ids are the ones Glass Home knows, so its own line icons and Jarvis's names for them work.
const tvApps: TvApp[] = [
  { id: 'org.smarttube.stable', name: 'YouTube', run: () => openBrowse('youtube') },
  { id: 'opi.films', name: 'Free films', run: () => openBrowse('films') },
  { id: 'com.stremio.one', name: 'Stremio', run: () => showSiteOnScreen('https://web.stremio.com/', 'Stremio') },
  { id: 'opi.file', name: 'A film from here', run: () => fileInput.click() },
  { id: 'opi.music', name: 'Music', run: musicFromHome },
  { id: 'opi.pool', name: 'Eight Ball', run: () => playGame('pool.html') },
  { id: 'opi.pinch', name: 'Pinch Shot', run: () => playGame('play.html') },
  { id: 'opi.games', name: 'More games', run: () => openGames() },
  { id: 'opi.window', name: 'An app or window', run: () => presentApp() },
  { id: 'local.sendtotv', name: 'Send to a real TV', run: () => $('tv-btn').click() },
];
let tvSleepAt = 0;
let tvSleepTimer = 0;
function tvSleep(minutes: number): void {
  window.clearTimeout(tvSleepTimer);
  tvSleepAt = minutes > 0 ? Date.now() + minutes * 60_000 : 0;
  if (!tvSleepAt) return;
  tvSleepTimer = window.setTimeout(() => {
    tvSleepAt = 0;
    if (party?.selfId && mayControl() && !media.paused) media.pause();
    leaveHome();
    toast('The sleep timer ended, so the big screen is off.');
  }, minutes * 60_000);
}
function askedByHome(a: GlassAsk): void {
  if (!tvHome.shown || !mayDriveHome()) return;
  if (a.do === 'stremio') {
    const type = /^[a-z]{2,12}$/.test(a.type) ? a.type : 'movie';
    const id = encodeURIComponent(String(a.id).slice(0, 80));
    showSiteOnScreen(`https://web.stremio.com/#/detail/${type}/${id}${type === 'movie' ? `/${id}` : ''}`, 'Stremio');
  } else if (a.do === 'search') {
    const q = encodeURIComponent(a.text);
    if (a.where === 'stremio') showSiteOnScreen(`https://web.stremio.com/#/search?search=${q}`, 'Stremio');
    else if (a.where === 'spotify') showSiteOnScreen(`https://open.spotify.com/search/${q}`, 'Spotify');
    else {
      browseInput.value = a.text;
      openBrowse('youtube');
    }
  } else if (a.do === 'media') {
    if (a.action === 'next') void vizControl('next');
    else if (a.action === 'previous') void vizControl('prev');
    else if (vizDrives()) {
      const playing = earthrise.state().playing;
      if (a.action === 'play_pause' || (a.action === 'play') !== playing) void vizControl(playing ? 'pause' : 'play');
    }
  } else if (a.do === 'sleep') tvSleep(Number(a.minutes) || 0);
  else if (a.do === 'invite') void copyInvite();
  else if (a.do === 'music') musicFromHome();
  else if (a.do === 'share') presentApp();
  else if (a.do === 'games') openGames();
  else if (a.do === 'send') $('tv-btn').click();
  else if (a.do === 'settings') $<HTMLDetailsElement>('settings').open = true;
  else if (a.do === 'close') closeStageGame();
}
const mayDriveHome = (): boolean => !roomGame() || roomGame()?.by === party.selfId;
const tvHome = new TvHome($<HTMLIFrameElement>('tv-home'), {
  apps: () => [...tvApps, ...loadSites().slice(0, 12).map((s) => ({ id: `site:${s.url}`.slice(0, 60), name: s.name, run: () => openSite(s) }))],
  mayDrive: mayDriveHome,
  driver: () => nameOf(roomGame()?.by ?? ''),
  calm: calmMotion,
  crew: () => party?.online().size ?? 1,
  sleepAt: () => tvSleepAt,
  nowPlaying: () => {
    const s = party ? vizSong() : null;
    return s && { title: s.title, artist: s.artist, app: onSpotify() ? 'Spotify' : 'the big screen', duration: s.duration, position: vizPosition(), playing: earthrise.state().playing };
  },
  ask: askedByHome,
  send: (d) => {
    if (roomGame()?.g === HOME) party.game.send({ g: HOME, d: d as JsonValue }).catch(() => undefined);
  },
  say: (text) => toast(text),
});
Object.assign(window, { opiGlass: tvHome.host });
/** The remote works while the room has the keyboard too, not only after a click on the TV home. */
const REMOTE_KEYS: Record<string, string> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'ok', Backspace: 'back' };
document.addEventListener(
  'keydown',
  (e) => {
    const k = REMOTE_KEYS[e.key];
    if (!k || !tvHome.shown || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open], details[open]')) return;
    const at = e.target as HTMLElement | null;
    if (at?.closest?.('input, textarea, select, [contenteditable]') || (k === 'ok' && at?.closest?.('button, summary, a'))) return;
    if (!tvHome.key(k)) return;
    e.preventDefault();
    e.stopPropagation();
  },
  true,
);
window.setInterval(() => {
  if (gameUp() === HOME && roomGame()?.by === party.selfId && bigScreenNow() !== homeSince) leaveHome();
}, 400);
$('home-btn').addEventListener('click', () => openGames(HOME));
$('add-home-btn').addEventListener('click', () => openGames(HOME));

/** The start page has no big screen, so there a game covers the whole page. */
function showGame(game: string | null): void {
  const playing = isGame(game);
  gamesSheet.classList.toggle('playing', playing);
  $('games-list').hidden = playing;
  $('games-back').hidden = !playing;
  gamesFrame.hidden = !playing;
  $('games-title').textContent = playing ? GAME_NAMES[game] : 'Games';
  if (playing || gamesFrame.hasAttribute('src')) loadGame(gamesFrame, playing ? game : null);
  $('games-score').hidden = playing;
  $('games-kinds').hidden = playing;
  $('games-code').hidden = playing;
  if (!playing && gamesSheet.open) renderScores();
}
/** Your score with each person, over the list of games. Loaded the first time the panel opens. */
function renderScores(): void {
  void import('./scoreboard')
    .then((m) => m.drawScores($('games-score'), gamesSheet.querySelectorAll<HTMLElement>('.game-card'), new Map(gameMates().map((x) => [x.id, x.name]))))
    .catch(() => undefined); // offline: the games still open, just without the score
}
addEventListener('storage', (e) => {
  if ((e.key === 'opi-tally' || e.key === 'pool-record') && gamesSheet.open && !$('games-list').hidden) renderScores();
});
function openGames(game: string | null = null): void {
  for (const id of ['settings', 'more-menu', 'fx-menu']) $<HTMLDetailsElement>(id).open = false;
  if (game && !app.hidden) return playGame(game);
  if (!gamesSheet.open) gamesSheet.showModal();
  showCards();
  showGame(game);
}
gamesSheet.addEventListener('close', () => showGame(null));
$('games-back').addEventListener('click', () => showGame(null));
gamesSheet.querySelectorAll<HTMLButtonElement>('.game-card').forEach((b) => b.addEventListener('click', () => playGame(b.dataset.game!)));
$('games-btn').addEventListener('click', () => openGames());
$('add-games-btn').addEventListener('click', () => openGames());
$('games-kinds').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button');
  if (!b) return;
  const kind = b.dataset.kind!;
  for (const x of $('games-kinds').children) x.setAttribute('aria-pressed', String(x === b));
  gameKind = kind;
  showCards();
});
let gameKind = '';
/** The room's private deck, once someone typed its code: games whose words are not in this site's code. */
interface DeckCard {
  id: string;
  title: string;
  tag: string;
  text: string;
  colors: [string, string];
}
interface DeckNow {
  filter: string;
  confirm: string;
  on: string;
  off: string;
  hide: string;
  waiting?: string;
  side?: { title: string; open: string; placeholder: string; send: string };
  games: DeckCard[];
}
let deckNow: DeckNow | null = null;
let deckKey: string | null = null;
const isDeck = (d: unknown): d is DeckNow => !!d && typeof d === 'object' && Array.isArray((d as DeckNow).games) && (d as DeckNow).games.every((g) => typeof g?.id === 'string' && typeof g.title === 'string');
const deckPage = (g: string): boolean => g.startsWith('deck.html#');
const deckOn = (): boolean => inRoomNow() && !!deckNow;
/** Puts the deck's games in the list (or takes them out), and lets them be played. */
function deckCards(): void {
  for (const c of gamesSheet.querySelectorAll('.game-card.deck')) c.remove();
  for (const k of Object.keys(GAME_NAMES)) if (deckPage(k)) delete GAME_NAMES[k];
  const d = deckOn() ? deckNow : null;
  $('games-kind-deck').textContent = d?.filter ?? '';
  $('deck-off').textContent = d?.hide ?? '';
  if (!d) return;
  const list = $('games-list');
  for (const g of d.games) {
    const page = `deck.html#${g.id}`;
    GAME_NAMES[page] = g.title;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'game-card deck';
    b.dataset.game = page;
    b.dataset.kinds = 'friends deck';
    const art = document.createElement('i');
    art.className = 'deck-art';
    art.style.setProperty('--a', /^#[0-9a-f]{6}$/i.test(g.colors?.[0] ?? '') ? g.colors[0] : '#b4142e');
    art.style.setProperty('--b', /^#[0-9a-f]{6}$/i.test(g.colors?.[1] ?? '') ? g.colors[1] : '#120507');
    art.append(Object.assign(document.createElement('span'), { textContent: g.title }));
    b.append(art, Object.assign(document.createElement('em'), { className: 'game-tag', textContent: g.tag }), Object.assign(document.createElement('b'), { textContent: g.title }), Object.assign(document.createElement('span'), { textContent: g.text }));
    b.addEventListener('click', () => playGame(page));
    list.append(b);
  }
}
function showCards(): void {
  const on = deckOn();
  if (!on && gameKind === 'deck') gameKind = '';
  for (const x of $('games-kinds').children) x.setAttribute('aria-pressed', String((x as HTMLElement).dataset.kind === gameKind));
  $('games-kind-deck').hidden = !on;
  for (const c of gamesSheet.querySelectorAll<HTMLElement>('.game-card')) {
    const kinds = c.dataset.kinds!.split(' ');
    c.hidden = !!gameKind && !kinds.includes(gameKind);
  }
  $('deck-off').hidden = !on;
  const shut = deckShut();
  if (shut) $('games-code-form').hidden = true;
  $('games-code-open').hidden = on || shut || !$('games-code-form').hidden;
  // Only the captain sees this one, and only once they opened the deck themselves, or to lift it again
  const block = $('deck-block');
  block.hidden = !inRoomNow() || !party.isHost() || !(on || shut);
  block.textContent = shut ? 'Allow codes in this call again' : 'Turn codes off for this whole call';
  document.body.toggleAttribute('data-mood', on);
}
/** The room's word on the deck: 'off' while the captain has codes turned off, or a number that is new each time someone puts it away for everyone. Never the key: each person types the code. */
const deckShut = (): boolean => inRoomNow() && party.deck.get() === 'off';
let awaySeen: string | null = null;
function closeDeck(): void {
  const say = deckNow?.off ?? '';
  deckNow = null;
  deckKey = null;
  if (say) toast(say, 'ok');
  deckChanged();
}
/** Puts the deck away here at once, then on every other screen. */
function putDeckAway(): void {
  if (!deckNow) return;
  const s = party.stageGame.get();
  if (s && deckPage(s.g)) party.stageGame.set(null).catch(() => undefined);
  closeDeck();
  awaySeen = String(Date.now());
  party.deck.set(awaySeen).catch(() => undefined);
}
addEventListener('keydown', (e) => {
  if (e.code !== 'Backquote' || e.repeat || !deckNow || (e.target as Element).closest?.('input, textarea, select')) return;
  e.preventDefault();
  putDeckAway();
});
$('deck-block').addEventListener('click', () => {
  if (!inRoomNow() || !party.isHost()) return;
  const shut = !deckShut();
  party.deck
    .set(shut ? 'off' : null)
    .then(() => {
      onDeck();
      toast(shut ? 'Codes are off for this call.' : 'Codes work again in this call.', 'ok');
    })
    .catch((err) => toast(errorText(err), 'error'));
});
$('games-code-open').addEventListener('click', () => {
  $('games-code-form').hidden = false;
  $('games-code-open').hidden = true;
  $<HTMLInputElement>('games-code-input').focus();
});
$('games-code-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $<HTMLInputElement>('games-code-input');
  const code = input.value.trim();
  if (!code) return;
  input.disabled = true;
  void import('./deck-lock')
    .then((m) => m.openWithCode(code))
    .then((got) => {
      input.value = '';
      if (!got || !isDeck(got.deck)) return toast('That code does not work.', 'error');
      if (!inRoomNow()) return toast('This code works inside a room. Start or join one, then type it again.', 'error');
      if (deckShut()) return toast('Codes are turned off for this call.', 'error');
      if (!confirm(got.deck.confirm)) return;
      $('games-code-form').hidden = true;
      deckNow = got.deck;
      deckKey = got.key;
      awaySeen = party.deck.get();
      toast(got.deck.on, 'ok');
      void import('./deck-days').then((m) => m.waiting() && deckNow?.waiting && toast(deckNow.waiting, 'ok', 9000)).catch(() => undefined);
      deckChanged();
    })
    .catch(() => toast('That code could not be checked here.', 'error'))
    .finally(() => {
      input.disabled = false;
    });
});
$('deck-off').addEventListener('click', putDeckAway);
/** The room's word changed: someone put the deck away for everyone, or the captain turned codes off. */
function onDeck(): void {
  const now = inRoomNow() ? party.deck.get() : null;
  if (deckNow && (!inRoomNow() || now === 'off' || (now && now !== awaySeen))) closeDeck();
  awaySeen = now;
  showCards();
}
/** Shows what the deck brings on this screen, or takes it all away. */
function deckChanged(): void {
  deckCards();
  showCards();
  toGame({ opi: 'game-deck', deck: deckOn() ? deckNow : null });
  // A deck game on the big screen goes when the deck is put away
  if (!deckOn() && deckPage(stageGameFrame.getAttribute('src') ?? '')) closeStageGame();
  renderStageGame();
  sideShow();
}
// ---------- The side chat: only for people who opened the deck. Sealed with its key, kept nowhere ----------
let sideUnread = 0;
function sideShow(): void {
  const on = deckOn() && !!deckKey;
  const s = deckNow?.side;
  $('side-open').hidden = !on;
  $('side-open-text').textContent = s?.open ?? '';
  $('side-title').textContent = s?.title ?? '';
  $<HTMLInputElement>('side-input').placeholder = s?.placeholder ?? '';
  $('side-send').textContent = s?.send ?? 'Send';
  if (!on) {
    $('side-chat').hidden = true;
    $('side-msgs').replaceChildren();
    sideUnread = 0;
  }
  $('side-dot').hidden = !sideUnread;
}
function sideLine(who: string, text: string, mine: boolean): void {
  const li = document.createElement('li');
  if (mine) li.className = 'mine';
  li.append(Object.assign(document.createElement('b'), { textContent: who }), Object.assign(document.createElement('span'), { textContent: text }));
  const list = $('side-msgs');
  list.append(li);
  while (list.children.length > 200) list.firstElementChild?.remove();
  list.scrollTop = list.scrollHeight;
  if (!mine && $('side-chat').hidden) {
    sideUnread++;
    sideShow();
  }
}
function hearSide(msg: unknown, from: string): void {
  const key = deckKey;
  if (!key || !deckOn()) return;
  void import('./deck-lock')
    .then((m) => m.openNote(key, msg))
    .then((text) => {
      if (text?.trim() && deckKey === key) sideLine(nameOf(from), text.slice(0, 500), false);
    })
    .catch(() => undefined);
}
$('side-open').addEventListener('click', () => {
  const box = $('side-chat');
  box.hidden = !box.hidden;
  if (box.hidden) return;
  sideUnread = 0;
  sideShow();
  $<HTMLInputElement>('side-input').focus();
});
$('side-close').addEventListener('click', () => {
  $('side-chat').hidden = true;
});
$('side-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $<HTMLInputElement>('side-input');
  const text = input.value.trim().slice(0, 500);
  const key = deckKey;
  if (!text || !key || !deckOn()) return;
  input.value = '';
  void import('./deck-lock')
    .then((m) => m.sealNote(key, text))
    .then((note) => party.side.send(note))
    .then(() => sideLine('You', text, true))
    .catch(() => toast('Message not sent. Check your connection.', 'error'));
});
$('lobby-games-btn').addEventListener('click', () => openGames());
$('stage-game-list').addEventListener('click', () => openGames());
$('stage-game-close').addEventListener('click', closeStageGame);
$('stage-game-full').addEventListener('click', toggleFullscreen);

// ---------- Games with the room: the open game reaches the others through this page ----------
/** The game page that said hello from the frame, so messages for it can go in. */
let gameHello: string | null = null;
/** An invite someone tapped Join on, handed to the game when it says hello. */
let pendingInvite: { g: string; from: string; d: unknown } | null = null;
let matesSent = '';
const inRoomNow = () => !!party?.selfId && !app.hidden;
function gameMates(): { id: string; name: string }[] {
  if (!inRoomNow()) return [];
  return [...party.online()].filter((id) => id !== party.selfId).map((id) => ({ id, name: nameOf(id) }));
}
/** The frame a game is in right now. */
const gameFrame = (): HTMLIFrameElement => (stageGameFrame.hasAttribute('src') ? stageGameFrame : gamesFrame);
function toGame(m: Record<string, unknown>): void {
  gameFrame().contentWindow?.postMessage(m, location.origin);
}
addEventListener('message', (e) => {
  if (!e.source || e.source !== gameFrame().contentWindow || e.origin !== location.origin) return;
  const m = e.data as { opi?: string; game?: unknown; d?: unknown; to?: unknown };
  if (m?.opi === 'game-hello' && isGame(m.game)) {
    gameHello = m.game;
    if (!inRoomNow()) return toGame({ opi: 'game-ready', self: null });
    const invite = pendingInvite?.g === m.game ? { from: pendingInvite.from, d: pendingInvite.d } : null;
    pendingInvite = null;
    const mates = gameMates();
    matesSent = JSON.stringify(mates);
    toGame({ opi: 'game-ready', self: { id: party.selfId, name: myName || 'You' }, mates, invite, deck: deckOn() ? deckNow : null });
  } else if (m?.opi === 'game-full') {
    if (gameFrame() === stageGameFrame) toggleFullscreen();
  } else if (m?.opi === 'game-esc') {
    if (gamesSheet.open) gamesSheet.close(); // on the big screen Escape must not take the game off everyone's screen
  } else if (m?.opi === 'game-away') {
    putDeckAway();
  } else if (m?.opi === 'game-open' && isGame(m.game) && deckPage(m.game)) {
    playGame(m.game);
  } else if (m?.opi === 'game-send' && gameHello && inRoomNow()) {
    const to = typeof m.to === 'string' ? party.peerIdsOf(m.to) : null;
    if (to && !to.length) return;
    party.game.send({ g: gameHello, d: (m.d ?? null) as JsonValue }, to ? { target: to } : undefined).catch(() => undefined);
  }
});
window.setInterval(() => {
  if (!gameHello) return;
  const mates = gameMates();
  const sig = JSON.stringify(mates);
  if (sig === matesSent) return;
  matesSent = sig;
  toGame({ opi: 'game-mates', mates });
}, 1000);

/** A toast with one button, for invites. Shown inside the games panel while it is open, so it is not hidden. */
function toastAction(text: string, label: string, act: () => void, ms = 20000): void {
  const el = document.createElement('div');
  el.className = 'toast ok has-action';
  const span = document.createElement('span');
  span.textContent = text;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn primary mini';
  btn.textContent = label;
  btn.addEventListener('click', () => {
    el.remove();
    act();
  });
  el.append(span, btn);
  (gamesSheet.open ? $('games-toasts') : toastsEl).append(el);
  window.setTimeout(() => el.remove(), ms);
}

const inviteTurns = new Turnstile(4); // game invites from one person in half a minute
function onGameMessage(msg: { g?: unknown; d?: unknown }, userId: string): void {
  if (msg?.g === HOME && userId === roomGame()?.by) return tvHome.mirror(msg.d);
  if (!isGame(msg?.g) || party.isWaiting(userId)) return;
  if (gameHello === msg.g) return toGame({ opi: 'game-msg', from: userId, d: msg.d });
  const d = msg.d as { t?: unknown } | null;
  if (d?.t !== 'invite' || !inviteTurns.pass(userId)) return;
  const g = msg.g;
  toastAction(`${nameOf(userId)} wants to play ${GAME_NAMES[g]}`, 'Join', () => {
    pendingInvite = { g, from: userId, d: msg.d };
    openGames(g);
  });
}

async function openDownloads(): Promise<void> {
  $<HTMLDetailsElement>('settings').open = false;
  keepCheck.checked = keepMovies();
  if (!downloadsSheet.open) {
    // Not the list from last time while the new one is read
    downloadsList.replaceChildren();
    downloadsTotal.textContent = '';
    downloadsSheet.showModal();
  }
  await renderDownloads();
}

$('downloads-btn').addEventListener('click', () => void openDownloads());
$('lobby-downloads-btn').addEventListener('click', () => void openDownloads());
downloadsSheet.addEventListener('change', (e) => {
  if ((e.target as HTMLElement).matches('input[data-group]')) syncSelected();
});
keepCheck.addEventListener('change', () => {
  setKeepMovies(keepCheck.checked);
  toast(
    keepCheck.checked
      ? 'Movies stay on this device until you delete them here.'
      : 'Only the latest movie stays now, for 6 hours. Older ones go when the next movie starts.',
    'ok',
  );
});
dlDeleteSelected.addEventListener('click', () => {
  const ids = selected('saved');
  if (!ids.length || !confirm(`Delete ${plural(ids.length, 'movie', 'movies')} from this device? You would have to download them again.`)) return;
  void deleteSaved(ids);
});
dlDeleteAll.addEventListener('click', () => {
  if (!savedMovies.length || !confirm(`Delete all ${plural(savedMovies.length, 'movie', 'movies')} saved on this device? You would have to download them again.`)) return;
  void deleteSaved(savedMovies.map((m) => m.id));
});
folderPickBtn.addEventListener('click', async () => {
  try {
    const dir = await pickFolder();
    if (!dir) return;
    downloadsFolder = dir;
    toast(`Finished movies are copied into "${dir.name}" now.`, 'ok');
  } catch (err) {
    toast(`Couldn't use that folder: ${errorText(err)}`, 'error');
  }
  await renderDownloads();
});
folderAllowBtn.addEventListener('click', async () => {
  await folderAccess(true);
  await renderDownloads();
});
folderDeleteSelected.addEventListener('click', async () => {
  const names = selected('folder');
  if (!downloadsFolder || !names.length) return;
  if (!confirm(`Delete ${plural(names.length, 'video', 'videos')} from "${downloadsFolder.name}"? They are deleted from this PC, not moved to the Recycle Bin.`)) return;
  let failed = 0;
  for (const name of names) await downloadsFolder.removeEntry(name).catch(() => failed++);
  toast(failed ? `Deleted ${names.length - failed}, ${failed} couldn't be deleted (open in another app?).` : `Deleted ${plural(names.length, 'video', 'videos')} from the folder.`, failed ? 'error' : 'ok');
  await renderDownloads();
});

// ---------- Removed by the captain ----------
async function kickedOut(): Promise<void> {
  if (kicked) return;
  forgetRoom(party.roomId); // they can't come back with this link
  kicked = true;
  scribe?.end();
  faceWatch?.stop();
  faceWatch = null;
  localStream?.getTracks().forEach((t) => t.stop());
  await stopRecording().catch(() => undefined);
  await party?.leave().catch(() => undefined);
  await stopDownload().catch(() => undefined);
  if (!keepMovies()) await deleteSavedMovies().catch(() => undefined);
  useVideo();
  clearPlayer();
  app.hidden = true;
  lobby.hidden = false;
  lobbyForm.hidden = true;
  $('lobby-title').textContent = 'The captain removed you from this room';
  $('lobby-lead').textContent = 'You can start a room of your own instead.';
  $('new-room-link').hidden = false;
}

// ---------- Layouts and settings ----------
const LAYOUTS = ['big', 'classic', 'split', 'meet'] as const;
type Layout = (typeof LAYOUTS)[number];

function setLayout(layout: Layout, remember = true): void {
  const was = app.dataset.layout;
  app.dataset.layout = layout;
  // Big screen always opens with the camera box on the movie. People you hid stay out of it.
  if (layout !== was) {
    floatShutFor = null;
    if (party?.selfId) {
      renderFloat();
      renderControls();
    }
  }
  layoutSelect.value = layout;
  if (remember) localStorage.setItem('wp-layout', layout);
  app.classList.remove('crew-open', 'chat-open');
  placeScreens();
  crewBtn.classList.remove('on');
  const fab = $('chat-fab');
  fab.classList.remove('open');
  fab.setAttribute('aria-expanded', 'false');
  window.setTimeout(repaintMovie, 150);
}
// ---------- Camera on camera: the main screen while nothing plays (callstage.ts) ----------
/** Who you made big by tapping their small picture. Empty: the others are big and you are small. */
let bigFace: string | null = null;
/** You opened "Add a movie" over the cameras. */
let addOpen = false;
let callWas = false;
/** You asked to change the film, so the card for the next one opens instead of the cameras. */
let addWanted = false;
const callStage = new CallStage(callStageEl, (id) => {
  // Your own small picture: you big, and back again. Someone else's: them big, when there are several.
  bigFace = id === party.selfId ? (bigFace === null ? id : null) : othersHere().length < 2 ? null : id;
  renderCall();
});
/** Everyone else in the room whose picture you have not hidden. */
const othersHere = (): string[] => [...aboard()].filter((id) => id !== party.selfId && !hiddenCams.has(id) && !isTvUser(id));
/** Nothing on the main screen: the cameras fill it. Alone, that is you. */
const callUp = (): boolean => !!party?.selfId && !tvMode && !party.movie.get() && !gameUp() && !shareTakesStage() && !vizShown();
/** With nothing to put beside the cameras, those layouts would only show an empty screen next to small pictures. */
const callFills = (picked: Layout): boolean => (picked === 'split' || picked === 'classic') && callUp() && !shownShares().length;
/** The layout you picked, also while the cameras stand in for it. */
const layoutPick = (): Layout => {
  const picked = layoutSelect.value as Layout;
  return callFills(picked) || (roomFull && !gameUp()) ? picked : ((app.dataset.layout ?? 'big') as Layout);
};
const callOnStage = (): boolean => app.dataset.layout === 'big' && callUp();
function renderCall(): void {
  if (!party?.selfId) return;
  const up = callUp();
  if (up !== callWas) {
    callWas = up;
    // The film ended while you were busy with the card: it stays until you are done
    if (up) addOpen = addWanted || empty.contains(document.activeElement) || !!$<HTMLInputElement>('link-input').value;
    else bigFace = null;
    if (up) addWanted = false;
    applyLayout(); // draws this again
    return;
  }
  const on = callOnStage();
  callStageEl.hidden = !on;
  app.classList.toggle('on-call', on);
  empty.hidden = !!party.movie.get() || (on && !addOpen);
  $('add-close').hidden = !on;
  callStageEl.classList.toggle('under-card', on && addOpen);
  $('call-add').hidden = !up || !party.mayAddMovie();
  $('call-add').classList.toggle('on', on && addOpen);
  if (!on) return callStage.clear();
  const others = othersHere();
  if (bigFace && bigFace !== party.selfId && !others.includes(bigFace)) bigFace = null;
  const lead = bigFace ?? (pinnedId && others.includes(pinnedId) ? pinnedId : null);
  const big = lead ? [lead] : others.length ? others : [party.selfId];
  const small = [party.selfId, ...others].filter((id) => !big.includes(id));
  callStage.render(big.map(faceOf), small.map(faceOf), asideScreens().length > 0);
}
function faceOf(id: string): Face {
  const self = id === party.selfId;
  const stream = self ? (fxPreview ?? localStream) : (remoteStreams.get(id) ?? null);
  const profile = self ? myProfile() : party.profiles.get(id);
  return { id, self, name: self ? myName || 'You' : nameOf(id), stream, cam: !!stream && stream.getVideoTracks().length > 0 && (profile?.cam ?? true), micOff: profile?.mic === false };
}
function openAdd(open: boolean): void {
  addOpen = open;
  renderCall();
  if (open) $('add-close').focus({ preventScroll: true });
}
$('call-add').addEventListener('click', () => {
  if (callOnStage()) return openAdd(!addOpen);
  // Cameras only has no middle for the card
  wantedLayout = 'big';
  applyLayout();
  openAdd(true);
});
$('add-close').addEventListener('click', () => openAdd(false));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && addOpen && callOnStage() && !document.querySelector('dialog[open]')) openAdd(false);
});
const FREE_LAYOUTS: readonly Layout[] = ['big', 'meet'];
const savedLayout = localStorage.getItem('wp-layout') as Layout | null;
let wantedLayout: Layout = savedLayout && LAYOUTS.includes(savedLayout) ? savedLayout : 'big';
/** Who shares first, as a key that changes each time a new share starts. Empty when nobody shares. */
function shareKey(): string {
  const first = party?.selfId ? shownShares()[0] : undefined;
  return first ? `${first[0]}:${first[1].id}` : '';
}
/** Where you put the shared screen yourself: in the middle, or aside with the cameras. A new share starts fresh. */
let shareWish: { key: string; middle: boolean } | null = null;
let shareToldFor = '';
/** The notice that someone shares. It goes once you moved or hid the screen, so it never covers the Show button. */
let shareTold: Element | null = null;
/** A shared screen takes the main screen for everyone, also over a movie, until it ends. Only you can move it, for yourself. */
function shareTakesStage(): boolean {
  const key = shareKey();
  if (!key) return false;
  return shareWish?.key === key ? shareWish.middle : true;
}
/** Someone starts to share while a movie runs: the captain's browser pauses it for everyone, so nobody misses a part. */
function restMovieForShare(): void {
  if (party.isHost() && party.playback.get()?.playing && !media.paused) media.pause();
}
/** The button on a shared screen: take it out of the middle, or put it back. Only on your own screen. */
function moveShare(middle: boolean): void {
  shareTold?.remove();
  shareWish = { key: shareKey(), middle };
  if (!middle) boxHidden.delete(`screen:${shownShares()[0]?.[0] ?? ''}`); // aside means the camera box, not gone
  applyLayout();
  renderShareLabels();
}
/**
 * A shared screen in the middle needs a layout that has a middle, so Cameras only gives way to Big screen. After that
 * the captain's locked layout, else the layout you picked (Big screen while it's a Pro layout and nobody has Pro).
 */
function applyLayout(): void {
  const lock = lockedLayout();
  const sharing = shareTakesStage();
  const picked = lock ?? (roomProOn || FREE_LAYOUTS.includes(wantedLayout) ? wantedLayout : 'big');
  const layout = gameUp() ? gameLayout : roomFull || (sharing && picked === 'meet') || callFills(picked) ? 'big' : picked;
  if (app.dataset.layout !== layout) setLayout(layout, false);
  if (callFills(picked) || (roomFull && !gameUp())) layoutSelect.value = picked; // your pick is back as soon as something plays
  renderCall();
  const key = shareKey();
  if (sharing && !gameUp() && shareToldFor !== key) {
    shareToldFor = key;
    const who = shownShares()[0]?.[0];
    if (who && who !== party.selfId) {
      toast(`${nameOf(who)} is sharing their screen. Hide or Move aside, on the picture, take it out of your way.`);
      shareTold = toastsEl.lastElementChild;
    }
  }
  placeScreens();
  if (party?.selfId) renderFloat();
  seatFloat();
  layoutSelect.disabled = !!lock && !gameUp();
  layoutSelect.title = lock ? 'The captain picked the layout for everyone' : 'Layout';
}
applyLayout();
// A picked layout or a picked More item closes its menu, so the bars can slide away again.
layoutSelect.addEventListener('change', () => {
  $<HTMLDetailsElement>('settings').open = false;
});
// ---------- Show me around ----------
const TOUR_KEY = 'opi-tour-seen';
function showAround(): void {
  const phone = phoneBar.matches;
  const el = (id: string) => (): HTMLElement | null => document.getElementById(id);
  const stops: TourStop[] = [
    { title: 'Bring your crew', text: 'Invite copies the link to this room. Whoever opens it walks in from their browser: nothing to install, no account.', at: el('invite-btn') },
    { title: 'Pick something to watch', text: `${wideBar.matches ? 'The film button' : 'Add a movie, under More,'} takes a film from this device, a YouTube link, or a site. It plays for everyone at the same moment, and anyone can pause.`, at: () => document.querySelector<HTMLElement>(wideBar.matches ? '#call-add:not([hidden])' : '#more-menu > summary') },
    { title: 'You, on camera', text: 'Mic and camera. Press again to turn them off; the camera light goes off too.', at: el('cam-btn') },
    ...(phone
      ? [{ title: 'Chat and people', text: 'Chat opens over the film. People shows who is aboard and how loud each one is for you. The captain lets people in or mutes them from there.', at: el('chat-fab') }]
      : [
          { title: 'Effects', text: 'Blur your room or put a picture behind you. Or vanish in a flock of crows.', at: () => document.querySelector<HTMLElement>('#fx-menu > summary') },
          { title: 'People and chat', text: 'Who is aboard, and the chat beside it. The captain lets people in, mutes, or hands over the wheel from here.', at: el('people-fab') },
        ]),
    { title: 'Everything else', text: `${phone ? 'Effects, reactions, a vote on what to watch, the TV home, games, the music visualizer and recording' : 'Share your screen, pop out, a vote on what to watch, the TV home, games, the music visualizer and recording'} are under More. This walkthrough is there too.`, at: () => document.querySelector<HTMLElement>('#more-menu > summary') },
    { title: 'Make it yours', text: 'Settings has the layout (big screen, side by side with the cameras stacked, or cameras only), the theme, and what happens by itself.', at: () => document.querySelector<HTMLElement>('#settings > summary') },
  ];
  wakeControls();
  startTour(stops);
  try {
    localStorage.setItem(TOUR_KEY, '1');
  } catch {
    // Not kept: it may offer itself once more.
  }
}
/** The first time on this device: it opens for someone who starts a room, and only offers itself to a guest. */
function offerTour(): void {
  if (tvMode || localStorage.getItem(TOUR_KEY)) return;
  window.setTimeout(() => {
    if (app.hidden || kicked || document.querySelector('dialog[open]')) return;
    if (party.isHost() && party.online().size < 2 && !party.movie.get()) showAround();
    else {
      localStorage.setItem(TOUR_KEY, '1');
      toastAction('First time here? See what the buttons do.', 'Show me around', showAround);
    }
  }, 2500);
}
$('tour-room-btn').addEventListener('click', showAround);

/** Buttons that only the phone's More has; each presses the real one, which a phone has no room for. */
for (const b of $('more-pop').querySelectorAll<HTMLButtonElement>('[data-press]')) {
  b.addEventListener('click', (e) => {
    e.stopPropagation(); // or the menu it opens would count this as a click outside it
    $<HTMLDetailsElement>('more-menu').open = false;
    const to = $(b.dataset.press ?? '');
    if (to instanceof HTMLDetailsElement) to.open = true;
    else to.click();
  });
}
/** On a phone, chat and people sit in the call bar instead of floating over the page. */
const phoneBar = window.matchMedia('(max-width: 760px)');
function placeRoundButtons(): void {
  const fabs = [$('chat-fab'), $('people-fab')];
  for (const f of fabs) f.classList.toggle('in-dock', phoneBar.matches);
  if (phoneBar.matches) $('more-menu').before(...fabs);
  else $('dock').parentElement?.append(...fabs);
}
/** Share and Games are what people look for most: on a computer they stand in the bar, on a phone under More. */
const wideBar = window.matchMedia('(min-width: 901px)');
function placeMainButtons(): void {
  if (wideBar.matches) $('more-menu').before($('call-add'), $('share-btn'), $('games-btn'));
  else {
    $('popout-btn').before($('call-add'), $('share-btn'));
    $('tv-btn').before($('games-btn'));
  }
}
wideBar.addEventListener('change', placeMainButtons);
placeMainButtons();
phoneBar.addEventListener('change', placeRoundButtons);
placeRoundButtons();
$('more-pop').addEventListener('click', (e) => {
  if ((e.target as Element).closest('button')) $<HTMLDetailsElement>('more-menu').open = false;
});
layoutSelect.addEventListener('change', () => {
  const layout = layoutSelect.value as Layout;
  if (gameUp()) {
    gameLayout = layout; // only while the game is on
    applyLayout();
    return;
  }
  if (!roomProOn && !FREE_LAYOUTS.includes(layout)) {
    layoutSelect.value = app.dataset.layout ?? 'big';
    openProSheet('This layout is part of Pro. Big screen and Cameras only are free.');
    return;
  }
  wantedLayout = layout;
  if (callFills(layout)) {
    localStorage.setItem('wp-layout', layout);
    applyLayout();
    syncLockToMe();
    toast(`${layout === 'split' ? 'Side by side' : 'Movie and side panel'} starts as soon as something plays. Until then the cameras fill the screen.`);
    return;
  }
  // Cameras only has no middle, so picking it moves the shared screen aside; the other layouts keep it where it is
  if (layout === 'meet' && shareKey()) shareWish = { key: shareKey(), middle: false };
  setLayout(layout);
  syncLockToMe();
});
/** The share the small bar speaks for: a hidden one first, else the one that is aside. */
const barShare = (): [string, MediaStream] | undefined => sharers().find((s) => hiddenShares.has(shareId(s))) ?? shownShares()[0];
$('share-aside-show').addEventListener('click', () => {
  const s = barShare();
  if (s && hiddenShares.has(shareId(s))) hideShare(s, false);
  else moveShare(true);
});
$('share-aside-hide').addEventListener('click', () => {
  const s = barShare();
  if (s) hideShare(s, true);
});
shareAsideMute.addEventListener('click', () => {
  const s = barShare();
  if (s) muteShare(s);
});
crewBtn.addEventListener('click', () => {
  const open = app.classList.toggle('crew-open');
  crewBtn.classList.toggle('on', open);
  $('chat-fab').classList.toggle('open', open);
  // The cameras panel and the People panel share the right side, so the People panel steps aside
  if (open) setPeopleOpen(false);
});

duckCheck.addEventListener('change', () => {
  if (!lockedSwitch(duckCheck, 'Lowering the movie when someone talks is part of Pro.')) return;
  localStorage.setItem('wp-duck', duckCheck.checked ? 'on' : 'off');
});
pauseTroubleCheck.addEventListener('change', () => {
  if (!party?.selfId || !party.isHost()) return;
  // Remembered on this device, so rooms this captain starts later keep the choice.
  localStorage.setItem(PAUSE_TROUBLE_KEY, pauseTroubleCheck.checked ? 'on' : 'off');
  party.pauseForTrouble.set(pauseTroubleCheck.checked).catch((e) => toast(errorText(e), 'error'));
});
everyoneAddsCheck.addEventListener('change', () => {
  if (!party?.selfId || !party.isHost()) return;
  party.everyoneAdds.set(everyoneAddsCheck.checked).catch((e) => toast(errorText(e), 'error'));
});
denoiseAllCheck.addEventListener('change', () => {
  if (!lockedSwitch(denoiseAllCheck, 'Noise removal for everyone is part of Pro.')) return;
  if (!party?.selfId || !party.isHost()) return;
  party.denoiseAll.set(denoiseAllCheck.checked).catch((e) => toast(errorText(e), 'error'));
});
denoiseCheck.addEventListener('change', () => {
  if (!lockedSwitch(denoiseCheck, 'AI noise removal is part of Pro.')) return;
  localStorage.setItem('opi-denoise', denoiseCheck.checked ? 'on' : 'off');
  void applyDenoise();
});

crispCheck.addEventListener('change', () => {
  localStorage.setItem('opi-crisp', crispCheck.checked ? 'on' : 'off');
  if (party?.selfId) toast(crispCheck.checked ? 'Crisp voice is on. The others hear you clearer.' : 'Crisp voice is off.', 'ok');
  void applyDenoise();
  fitCameras();
});

// ---------- AI noise removal (Pro) and Crisp voice: the treated mic replaces the raw one in the call ----------
/** What should be done to the mic now: noise, crisp, both or nothing. */
const micKind = (): string => (canDenoise() ? [roomProOn && denoiseCheck.checked ? 'noise' : '', crispCheck.checked ? 'crisp' : ''].filter(Boolean).join(' ') : '');
let micFailed = '';
async function applyDenoise(): Promise<void> {
  if (denoiseBusy || !localStream) return;
  const want = micKind();
  if (want === (denoised?.kind ?? '')) return;
  denoiseBusy = true;
  try {
    if (denoised) {
      const { raw, clean } = denoised;
      denoised = null;
      raw.enabled = clean.track.enabled;
      if (party) await party.room.replaceTrack(clean.track, raw).catch(() => undefined);
      localStream.removeTrack(clean.track);
      localStream.addTrack(raw);
      clean.stop();
    }
    if (want) {
      const raw = localStream.getAudioTracks().find((t) => t.readyState === 'live');
      if (!raw) return;
      const clean = await cleanTrack(raw, { noise: want.includes('noise'), crisp: want.includes('crisp') });
      // Something may have changed while it loaded (left the room, switched off).
      if (!localStream || !localStream.getAudioTracks().includes(raw) || micKind() !== want) {
        clean.stop();
        return;
      }
      clean.track.enabled = raw.enabled;
      raw.enabled = true; // the raw mic keeps feeding the cleaner; muting now mutes the cleaned one
      // Leaving the room stops every track in the stream: stopping the cleaned one stops the mic too.
      const stopClean = clean.track.stop.bind(clean.track);
      clean.track.stop = () => {
        stopClean();
        clean.stop();
        raw.stop();
        if (denoised?.clean === clean) denoised = null;
      };
      if (party) await party.room.replaceTrack(raw, clean.track).catch(() => undefined);
      localStream.removeTrack(raw);
      localStream.addTrack(clean.track);
      denoised = { raw, clean, kind: want };
    }
    micFailed = '';
  } catch {
    // The raw mic keeps working; only the treatment is missing.
    micFailed = want;
    toast(`${want.includes('noise') ? 'AI noise removal' : 'Crisp voice'} could not start in this browser. Your mic still works.`, 'info');
  } finally {
    denoiseBusy = false;
  }
  // Switched again while it was loading
  if (localStream && micKind() !== (denoised?.kind ?? '') && micKind() !== micFailed && localStream.getAudioTracks().some((t) => t.readyState === 'live')) void applyDenoise();
  renderTiles();
}

// For tests: the mic track the call is sending right now.
(window as unknown as { opiMicTrack: () => MediaStreamTrack | null }).opiMicTrack = () => localStream?.getAudioTracks()[0] ?? null;
// Debug readout for tests: which mic is in the call, and is the raw one still open?
(window as unknown as { opiMic: () => unknown }).opiMic = () => ({
  denoised: !!denoised?.kind.includes('noise'),
  kind: denoised?.kind ?? '',
  raw: denoised?.raw.readyState ?? null,
  tracks: localStream?.getAudioTracks().map((t) => `${t.readyState}:${t.enabled ? 'on' : 'off'}:${denoised?.clean.track === t ? 'clean' : 'raw'}`) ?? [],
});

hdCheck.addEventListener('change', () => {
  if (!lockedSwitch(hdCheck, 'The HD camera is part of Pro.')) return;
  localStorage.setItem('wp-hd-cam', hdCheck.checked ? 'on' : 'off');
  void applyCameraQuality();
});
autoDeleteCheck.checked = localStorage.getItem('wp-autodelete') !== 'off';
autoDeleteCheck.addEventListener('change', () => localStorage.setItem('wp-autodelete', autoDeleteCheck.checked ? 'on' : 'off'));
// Close the settings and More menus when clicking elsewhere.
document.addEventListener('click', (e) => {
  for (const id of ['settings', 'more-menu']) {
    const menu = $(id) as HTMLDetailsElement;
    if (menu.open && !menu.contains(e.target as Node)) menu.open = false;
  }
});

// ---------- Hand raise ----------
const handSoundCheck = $<HTMLInputElement>('hand-sound-check');
handSoundCheck.checked = localStorage.getItem('opi-hand-sound') !== 'off';
handSoundCheck.addEventListener('change', () => {
  localStorage.setItem('opi-hand-sound', handSoundCheck.checked ? 'on' : 'off');
  if (handSoundCheck.checked) playChime(HAND_UP); // so you know what it sounds like
});
let handChimeAt = 0;
/** Heard by everyone in the room, once when several hands go up together. */
function handChime(): void {
  if (!handSoundCheck.checked || Date.now() - handChimeAt < 1200) return;
  handChimeAt = Date.now();
  playChime(HAND_UP);
}
handBtn.addEventListener('click', () => {
  handUp = handUp ? null : Date.now();
  publishProfileNow();
  renderControls();
  renderTiles();
  renderStatus();
  if (handUp) {
    systemMessage('✋ You raised your hand');
    handChime();
  }
});

// ---------- Emoji reactions ----------
const REACTIONS = ['👍', '😂', '😮', '❤️', '👏', '🔥', '🎉', '😢'];
const FREE_REACTIONS = REACTIONS.slice(0, 4);
let lastReaction = 0;

for (const emoji of REACTIONS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'react-btn';
  b.textContent = emoji;
  b.setAttribute('aria-label', `React ${emoji}`);
  if (!FREE_REACTIONS.includes(emoji)) b.dataset.proReaction = '1';
  b.addEventListener('click', () => sendReaction(emoji));
  $('react-pop').append(b);
}

// ---------- Screenshot notices ----------
// A web page cannot see screenshots. It can see the keys for them on a computer: Print Screen, Windows' snip
// (Win+Shift+S) and Mac's Cmd+Shift+3, 4 or 5. Pressing one tells the room, like Snapchat does. Phone screenshots,
// screen recorders started another way and a camera pointed at the screen cannot be noticed.
const shotSeen = new Map<string, number>();
let lastShotSent = 0;
function tellRoomScreenshot(how: string): void {
  if (!party?.selfId || performance.now() - lastShotSent < 3000) return;
  lastShotSent = performance.now();
  toast('The room was told you may have taken a screenshot.');
  party.shot.send({ how }).catch(() => undefined);
}
addEventListener('keyup', (e) => {
  if (e.key === 'PrintScreen') tellRoomScreenshot('Print Screen');
});
addEventListener('keydown', (e) => {
  if (e.key === 'PrintScreen') tellRoomScreenshot('Print Screen');
  else if (e.metaKey && e.shiftKey && ['3', '4', '5'].includes(e.key)) tellRoomScreenshot('Mac screenshot keys');
  else if (e.metaKey && e.shiftKey && e.key.toLowerCase() === 's') tellRoomScreenshot('Windows snip');
});

function sendReaction(emoji: string): void {
  if (!roomProOn && !FREE_REACTIONS.includes(emoji)) {
    openProSheet(`All the reactions are part of Pro. ${FREE_REACTIONS.join(' ')} are free.`);
    return;
  }
  if (!party?.selfId || performance.now() - lastReaction < 300) return;
  lastReaction = performance.now();
  showReaction(party.selfId, emoji);
  party.react.send({ emoji }).catch(() => undefined);
}

/** Floats the emoji up over the movie (or over the page in the call layout) and flashes it on their tile. */
function showReaction(userId: string, emoji: string): void {
  noteReactionTime();
  const onStage = app.dataset.layout !== 'meet' || !!stage.ownerDocument.fullscreenElement || stage.ownerDocument !== document;
  const layer = onStage ? stageReactions : pageReactions;
  const el = document.createElement('div');
  el.className = 'float-emoji';
  el.style.left = `${8 + Math.random() * 78}%`;
  const face = document.createElement('span');
  face.className = 'face';
  face.textContent = emoji;
  const who = document.createElement('span');
  who.className = 'who';
  who.textContent = userId === party.selfId ? 'You' : nameOf(userId);
  el.append(face, who);
  layer.append(el);
  window.setTimeout(() => el.remove(), 3200);
  while (layer.children.length > 30) layer.firstElementChild?.remove();

  const tile = tiles.get(userId)?.el;
  if (tile) {
    tile.querySelector('.tile-react')?.remove();
    const badge = document.createElement('span');
    badge.className = 'tile-react';
    badge.textContent = emoji;
    tile.append(badge);
    window.setTimeout(() => badge.remove(), 2500);
  }
}

// Close the reaction picker after picking or clicking elsewhere.
document.addEventListener('click', (e) => {
  const menu = $('react-menu') as HTMLDetailsElement;
  if (menu.open && !menu.contains(e.target as Node)) menu.open = false;
});

// ---------- Camera effects: vanish and come back ----------
const fxFake = localStorage.getItem('opi-test') === 'fx';
let teleporter: Teleporter | null = null;
let teleLoad: Promise<Teleporter> | null = null;
let fxBusy = false;
let fxLoading = false;
/** Your own preview while an effect is on, so you see what everyone sees. */
let fxPreview: MediaStream | null = null;
const fxMenu = $<HTMLDetailsElement>('fx-menu');
const fxGo = $<HTMLButtonElement>('fx-go');
const FX_PRO_TEXT = 'The rest of the camera effects, Afterimage and the hand figure are part of Pro. Crows, Log swap, Teleport, Dust, Smoke puff and Flash are free.';

function fxChoice(): FxId {
  const v = localStorage.getItem('wp-fx');
  return isFxId(v) ? v : 'crows';
}

for (const fx of EFFECTS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'fx-btn';
  b.dataset.fx = fx.id;
  b.textContent = fx.name;
  if (!FREE_FX.includes(fx.id)) b.dataset.proFx = '1';
  b.addEventListener('click', () => {
    if (!roomProOn && !FREE_FX.includes(fx.id)) {
      openProSheet(FX_PRO_TEXT);
      return;
    }
    localStorage.setItem('wp-fx', fx.id);
    renderFx();
  });
  $('fx-grid').append(b);
}

function renderFx(): void {
  const choice = fxChoice();
  document.querySelectorAll<HTMLElement>('.fx-btn').forEach((b) => {
    b.classList.toggle('on', b.dataset.fx === choice);
    b.classList.toggle('locked', !!b.dataset.proFx && !roomProOn);
  });
  const gone = !!teleporter?.gone;
  const go = $<HTMLButtonElement>('fx-go');
  go.disabled = fxBusy;
  go.textContent = fxLoading ? 'Getting the effect ready...' : gone ? 'Come back' : 'Vanish';
  $('fx-menu').classList.toggle('gone', gone);
  $<HTMLInputElement>('fx-trail-check').checked = !!teleporter?.trail;
  $<HTMLInputElement>('fx-figure-check').checked = !!teleporter?.figure;
  $<HTMLInputElement>('fx-fog-check').checked = !!teleporter?.fog;
  document.body.classList.toggle('self-mirrored', !!teleporter?.fog && !!fxPreview);
  $('fx-pop').classList.toggle('fog-on', !!teleporter?.fog);
}

function setFxPreview(stream: MediaStream | null): void {
  fxPreview = stream;
  const selfId = party?.selfId;
  if (selfId) {
    const tile = tiles.get(selfId);
    if (tile) tile.stream = null;
    const mini = minis.get(selfId);
    if (mini) mini.stream = null;
  }
  renderTiles();
}

/** Loads the cut-out model for this camera once, and keeps a picture of the room behind you fresh. */
async function ensureTeleporter(cam: MediaStreamTrack, early = false): Promise<Teleporter> {
  if (teleporter?.source !== cam) await startTeleporter(cam);
  const t = teleporter!;
  if (!early) await t.ready;
  return t;
}
async function startTeleporter(cam: MediaStreamTrack): Promise<Teleporter> {
  teleporter?.stop();
  teleporter = null;
  teleLoad ??= Teleporter.create(cam, fxFake, true).finally(() => {
    teleLoad = null;
  });
  const t = await teleLoad;
  if (liveCamTrack() !== cam) {
    t.stop();
    throw new Error('the camera changed, try again');
  }
  teleporter = t;
  t.trailStyle = trailStyle;
  return t;
}

/** Something still needs the drawn picture instead of the plain camera. */
const fxHolds = (t: Teleporter): boolean => t.trail || !!t.figure || !!t.fog || t.backdrop !== 'none' || t.brighten;

// ---------- Cameras get smaller as the room fills ----------
function fitCameras(): void {
  if (!party?.selfId) return;
  const online = [...party.online()].filter((id) => id !== party.selfId && !isTvUser(id));
  const mine = new Set([liveCamTrack(), teleporter?.output, blankTrack]);
  const links = Object.values(party.room.getPeers()).map((p) => p.connection).filter((c): c is RTCPeerConnection => !!c);
  limitCameras(links, (t) => mine.has(t), camLimit(online.length, hdCamera()));
  const voices = new Set(localStream?.getAudioTracks());
  limitVoices(links, (t) => voices.has(t), crispCheck.checked);
}
window.setInterval(fitCameras, 2000);
/** For tests and measuring: what each camera going out is set to, and how much has been sent. */
(window as unknown as { opiCams: () => Promise<unknown> }).opiCams = async () => {
  const out: Array<{ height: number; fps: number; bytes: number; max: number | undefined }> = [];
  for (const p of Object.values(party.room.getPeers())) {
    for (const s of p.connection?.getSenders() ?? []) {
      if (s.track?.kind !== 'video') continue;
      const max = s.getParameters().encodings?.[0]?.maxBitrate;
      for (const r of (await s.getStats()).values()) {
        if (r.type === 'outbound-rtp') out.push({ height: r.frameHeight ?? 0, fps: r.framesPerSecond ?? 0, bytes: r.bytesSent ?? 0, max });
      }
    }
  }
  return out;
};

/** For tests and measuring: how my voice goes out. */
(window as unknown as { opiVoices: () => Promise<unknown> }).opiVoices = async () => {
  const out: Array<{ max: number | undefined; bytes: number }> = [];
  for (const p of Object.values(party.room.getPeers())) {
    for (const s of p.connection?.getSenders() ?? []) {
      if (s.track?.kind !== 'audio') continue;
      for (const r of (await s.getStats()).values()) if (r.type === 'outbound-rtp') out.push({ max: s.getParameters().encodings?.[0]?.maxBitrate, bytes: r.bytesSent ?? 0 });
    }
  }
  return out;
};

// ---------- What is behind you: a blur or a picture ----------
let backdrop = savedBackdrop();
let brighten = localStorage.getItem('opi-brighten') === 'on';
/** Your whole picture is blurred because you have not been cut out of it yet. */
const findingYou = (): boolean => !!fxPreview && !!teleporter && teleporter.backdrop !== 'none' && !teleporter.found;
/** Puts the chosen backdrop on the camera the room gets. The room behind you is not sent in between. */
async function applyBackdrop(): Promise<void> {
  while (fxBusy) await new Promise((r) => window.setTimeout(r, 100)); // an effect is playing: right after it
  const cam = liveCamTrack();
  if (!party || !cam || !camOn) return;
  if (backdrop.kind === 'none' && !brighten) {
    if (teleporter?.source !== cam) return;
    teleporter.setBackdrop('none');
    teleporter.brighten = false;
    if (!teleporter.gone && !fxHolds(teleporter)) await restoreCam();
    return;
  }
  const t = await ensureTeleporter(cam, true);
  t.brighten = brighten;
  await dress(t, backdrop);
  if (!fxPreview) {
    await party.room.replaceTrack(cam, t.output);
    setFxPreview(new MediaStream([t.output]));
  }
  if (findingYou()) {
    renderTiles();
    const look = window.setInterval(() => {
      if (findingYou()) return;
      window.clearInterval(look);
      renderTiles();
    }, 150);
  }
  t.ready.catch(() => {
    if (teleporter === t && t.backdrop !== 'none') toast("Couldn't cut you out on this device, so your whole camera is blurred. Choose My room under Effects to stop.", 'error', 9000);
  });
}
async function setBackdrop(id: string): Promise<void> {
  const next = BACKDROPS.find((b) => b.id === id) ?? BACKDROPS[0];
  if (next.id === 'own' && !ownPicture()) return $<HTMLInputElement>('bd-file').click();
  backdrop = next;
  keepBackdrop(next.id);
  renderBackdrops();
  if (next.kind !== 'none' && (!liveCamTrack() || !camOn)) toast('Saved. It shows when your camera is on.');
  try {
    await applyBackdrop();
  } catch (err) {
    toast(`Couldn't change your background: ${errorText(err)}`, 'error');
  }
}
function renderBackdrops(): void {
  $<HTMLInputElement>('blur-check').checked = backdrop.kind !== 'none';
  for (const id of ['bright-check', 'fx-bright-check']) $<HTMLInputElement>(id).checked = brighten;
  for (const b of $('bd-grid').querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-checked', String(b.dataset.id === backdrop.id));
  const own = $('bd-grid').querySelector<HTMLElement>('[data-id="own"] .bd-pic');
  const pic = ownPicture();
  if (own) own.style.backgroundImage = pic ? `url(${pic})` : '';
  $('bd-new').hidden = !pic;
}
for (const b of BACKDROPS) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'bd-btn';
  el.dataset.id = b.id;
  el.setAttribute('role', 'radio');
  const pic = document.createElement('span');
  pic.className = `bd-pic ${b.id}`;
  if (b.src) pic.dataset.pic = new URL(b.src.replace('.jpg', '-s.jpg'), document.baseURI).href; // fetched when the panel first opens
  const name = document.createElement('span');
  name.textContent = b.name;
  el.append(pic, name);
  el.addEventListener('click', () => void setBackdrop(b.id));
  $('bd-grid').append(el);
}
$('bd-new').addEventListener('click', () => $<HTMLInputElement>('bd-file').click());
$<HTMLInputElement>('bd-file').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    await keepOwnPicture(file);
    await setBackdrop('own');
  } catch (err) {
    toast(`Couldn't use that picture: ${errorText(err)}`, 'error');
  }
});
for (const id of ['bright-check', 'fx-bright-check']) {
  $<HTMLInputElement>(id).addEventListener('change', async (e) => {
    brighten = (e.target as HTMLInputElement).checked;
    localStorage.setItem('opi-brighten', brighten ? 'on' : 'off');
    renderBackdrops();
    try {
      await applyBackdrop();
    } catch (err) {
      toast(`Couldn't brighten your camera: ${errorText(err)}`, 'error');
    }
  });
}
$<HTMLInputElement>('blur-check').addEventListener('change', (e) => void setBackdrop((e.target as HTMLInputElement).checked ? 'blur' : 'none'));
renderBackdrops();
document.addEventListener('opi-backdrop', () => {
  backdrop = savedBackdrop(); // changed in the check before joining
  renderBackdrops();
});

/** Vanish with the chosen effect (or the one a hand sign asks for), or come back if gone. */
async function toggleFx(pick?: FxId): Promise<void> {
  if (fxBusy || !party?.selfId) return;
  if (teleporter?.gone) return comeBack();
  if (!vanishOn() || plainSays()) return;
  const effect = pick ?? fxChoice();
  if (!roomProOn && !FREE_FX.includes(effect)) {
    openProSheet(FX_PRO_TEXT);
    return;
  }
  const cam = liveCamTrack();
  if (!cam || !camOn) {
    toast('Turn your camera on first, then vanish.');
    return;
  }
  fxBusy = true;
  fxLoading = teleporter?.source !== cam;
  renderFx();
  try {
    const t = await ensureTeleporter(cam);
    fxLoading = false;
    renderFx();
    // Start drawing first (the plain picture for a moment), then switch the call over to it.
    const played = t.vanish(effect);
    if (!fxPreview) {
      await party.room.replaceTrack(cam, t.output);
      setFxPreview(new MediaStream([t.output]));
    }
    await played;
  } catch (err) {
    toast(`Couldn't play the effect: ${errorText(err)}`, 'error');
    await dropFx();
  } finally {
    fxBusy = false;
    fxLoading = false;
    renderFx();
  }
}

async function comeBack(): Promise<void> {
  const t = teleporter;
  if (!t || fxBusy) return;
  fxBusy = true;
  renderFx();
  try {
    await t.appear();
  } finally {
    // With the afterimage trail on, the call keeps getting the effect picture.
    if (!fxHolds(t)) await restoreCam();
    fxBusy = false;
    renderFx();
  }
}

/** Sends the plain camera again. */
async function restoreCam(): Promise<void> {
  if (!fxPreview) return;
  const t = teleporter;
  if (t && party) await party.room.replaceTrack(t.output, t.source).catch(() => undefined);
  setFxPreview(null);
}

/** Drops the effect at once, before the camera changes or turns off. */
async function endFx(): Promise<void> {
  await restoreCam();
  teleporter?.stop();
  teleporter = null;
  trailCheck.checked = false;
  $<HTMLInputElement>('fx-figure-check').checked = false;
  stopFog();
  renderFx();
}

/** After an effect failed: drop the effects, but keep a covered room covered. */
async function dropFx(): Promise<void> {
  const t = teleporter;
  if (!t || (t.backdrop === 'none' && !t.brighten) || !fxPreview) return endFx();
  t.trail = false;
  t.figure = null;
  trailCheck.checked = false;
  $<HTMLInputElement>('fx-figure-check').checked = false;
  stopFog();
  renderFx();
}

fxGo.addEventListener('click', () => void toggleFx());
/** Keeps the effects panel on screen: it is centred on its button, which is not always mid-screen. */
function placeFxPop(): void {
  const pop = $('fx-pop');
  pop.style.translate = '0px 0px';
  const r = pop.getBoundingClientRect();
  const shift = r.left < 10 ? 10 - r.left : r.right > innerWidth - 10 ? innerWidth - 10 - r.right : 0;
  pop.style.translate = `${Math.round(shift)}px 0px`;
}
addEventListener('resize', () => fxMenu.open && placeFxPop());
fxMenu.addEventListener('toggle', () => {
  if (!fxMenu.open) return;
  for (const pic of $('bd-grid').querySelectorAll<HTMLElement>('[data-pic]')) {
    pic.style.setProperty('--pic', `url(${pic.dataset.pic})`);
    delete pic.dataset.pic;
  }
  placeFxPop();
  renderFx();
  // Start the model and the room picture now, so the first vanish is instant.
  const cam = liveCamTrack();
  if (!cam || !camOn || teleporter?.source === cam || fxBusy) return;
  fxLoading = true;
  renderFx();
  ensureTeleporter(cam)
    .catch((err) => toast(`Couldn't load the camera effects: ${errorText(err)}`, 'error'))
    .finally(() => {
      fxLoading = false;
      renderFx();
    });
});
document.addEventListener('click', (e) => {
  if (fxMenu.open && !fxMenu.contains(e.target as Node)) fxMenu.open = false;
});
(window as unknown as { opiFx: () => unknown }).opiFx = () => ({
  ready: !!teleporter,
  gone: !!teleporter?.gone,
  busy: fxBusy,
  sending: fxPreview ? 'effect' : 'camera',
  hand: !!handWatch,
  effect: teleporter?.playing,
  tier: fxTier(),
  trail: !!teleporter?.trail,
  backdrop: teleporter?.backdrop ?? 'none',
  trailStyle: teleporter?.trailStyle ?? trailStyle,
  figure: teleporter?.figure?.state ?? null,
  fog: teleporter?.fog ? { level: teleporter.fog.level, average: teleporter.fog.field.average(), mic: teleporter.fog.breath?.last ?? null, mouth: teleporter.fog.mouth } : null,
  timing: teleporter?.timing,
});
renderFx();

// Effect quality: Auto picks from the computer and goes lighter by itself when frames run slow.
const qualitySelect = $<HTMLSelectElement>('fx-quality');
const TIER_NAMES: Record<FxTier, string> = { best: 'best', medium: 'balanced', light: 'light' };
function renderQuality(): void {
  const q = localStorage.getItem('wp-fx-quality');
  qualitySelect.value = isFxQuality(q) ? q : 'auto';
  $('fx-quality-note').textContent =
    qualitySelect.value === 'auto' ? `Now using ${TIER_NAMES[fxTier()]}.` : '';
}
{
  const q = localStorage.getItem('wp-fx-quality');
  if (isFxQuality(q)) setFxQuality(q);
}
qualitySelect.addEventListener('change', () => {
  const q = isFxQuality(qualitySelect.value) ? qualitySelect.value : 'auto';
  localStorage.setItem('wp-fx-quality', q);
  if (q === 'auto') localStorage.removeItem('wp-fx-tier-learned');
  setFxQuality(q);
  // The picture size is set when the effect starts: rebuild it if nothing is playing.
  if (teleporter && !fxPreview && !fxBusy) {
    teleporter.stop();
    teleporter = null;
  }
  renderQuality();
});
$('fx-menu').addEventListener('toggle', renderQuality);
renderQuality();

// Afterimage trail: while on, the call gets the effect picture all the time, and fast moves leave copies.
const trailCheck = $<HTMLInputElement>('fx-trail-check');
let trailBusy = false;
async function setTrail(on: boolean): Promise<void> {
  if (trailBusy || !party?.selfId) return;
  if (on && plainSays()) return renderFx();
  if (on && !roomProOn) {
    openProSheet(FX_PRO_TEXT);
    renderFx();
    return;
  }
  const cam = liveCamTrack();
  if (on && (!cam || !camOn)) {
    toast('Turn your camera on first, then switch on the trail.');
    renderFx();
    return;
  }
  trailBusy = true;
  try {
    if (on && cam) {
      fxLoading = teleporter?.source !== cam;
      renderFx();
      const t = await ensureTeleporter(cam);
      t.trail = true;
      if (!fxPreview) {
        await party.room.replaceTrack(cam, t.output);
        setFxPreview(new MediaStream([t.output]));
      }
    } else if (teleporter) {
      teleporter.trail = false;
      if (!teleporter.gone && !fxBusy && !fxHolds(teleporter)) await restoreCam();
    }
  } catch (err) {
    toast(`Couldn't start the trail: ${errorText(err)}`, 'error');
    await dropFx();
  } finally {
    trailBusy = false;
    fxLoading = false;
    renderFx();
  }
}
trailCheck.addEventListener('change', () => void setTrail(trailCheck.checked));

// Hand figure: a wire shape over your hand (Pro). While on, the call gets the effect picture all the time.
const figureHands = (hands: Array<Array<{ x: number; y: number; z?: number }>>, aspect: number): void => {
  teleporter?.figure?.hands(hands, aspect, performance.now());
  // The fog is drawn on the mirrored picture, so hands are mirrored too.
  teleporter?.fog?.hands(hands, true);
};
const wantsHands = (): boolean => !!teleporter?.figure || !!teleporter?.fog;
let figureBusy = false;
// Figure sounds: on unless switched off on this device. Made on first use, from the click or key that turned the
// figure on, since browsers only allow sound after one.
let figureSound: FigureSound | null = null;
let figureSoundOn = localStorage.getItem('wp-fx-figure-sound') !== 'off';
function figureSounds(): FigureSound | null {
  if (!figureSoundOn) return null;
  try {
    figureSound ??= new FigureSound(figureSoundStyle);
    figureSound.resume();
  } catch (err) {
    console.warn('Figure sounds could not start:', err);
    return null;
  }
  return figureSound;
}
let figureSoundStyle: FigureSoundStyle = ((): FigureSoundStyle => {
  const v = localStorage.getItem('wp-fx-figure-sound-style');
  return isFigureSoundStyle(v) ? v : 'swoosh';
})();
const figureStyleSelect = $<HTMLSelectElement>('fx-figure-sound-style');
for (const s of FIGURE_SOUND_STYLES) figureStyleSelect.add(new Option(s.name, s.id));
figureStyleSelect.value = figureSoundStyle;
figureStyleSelect.addEventListener('change', () => {
  figureSoundStyle = isFigureSoundStyle(figureStyleSelect.value) ? figureStyleSelect.value : 'swoosh';
  localStorage.setItem('wp-fx-figure-sound-style', figureSoundStyle);
  if (!figureSound) return;
  // Switching style mid-way: quiet the old one's hum, then play a sample of the new one.
  figureSound.leave();
  figureSound.style = figureSoundStyle;
  if (teleporter?.figure && figureSoundOn) figureSound.appear();
});
const figureSoundCheck = $<HTMLInputElement>('fx-figure-sound');
figureSoundCheck.checked = figureSoundOn;
figureSoundCheck.addEventListener('change', () => {
  figureSoundOn = figureSoundCheck.checked;
  localStorage.setItem('wp-fx-figure-sound', figureSoundOn ? 'on' : 'off');
  if (teleporter?.figure) teleporter.figure.sound = figureSounds();
  if (!figureSoundOn) figureSound?.leave();
});
async function setFigure(on: boolean): Promise<void> {
  if (figureBusy || !party?.selfId) return;
  if (on && plainSays()) return renderFx();
  if (on && !roomProOn) {
    openProSheet(FX_PRO_TEXT);
    renderFx();
    return;
  }
  const cam = liveCamTrack();
  if (on && (!cam || !camOn)) {
    toast('Turn your camera on first, then switch on the hand figure.');
    renderFx();
    return;
  }
  figureBusy = true;
  try {
    if (on && cam) {
      fxLoading = teleporter?.source !== cam;
      renderFx();
      const t = await ensureTeleporter(cam);
      t.figure = new HandFigure();
      t.figure.sound = figureSounds();
      if (!fxPreview) {
        await party.room.replaceTrack(cam, t.output);
        setFxPreview(new MediaStream([t.output]));
      }
    } else if (teleporter) {
      teleporter.figure = null;
      figureSound?.leave();
      if (!teleporter.gone && !fxBusy && !fxHolds(teleporter)) await restoreCam();
    }
    await syncHandWatch();
  } catch (err) {
    toast(`Couldn't start the hand figure: ${errorText(err)}`, 'error');
    await dropFx();
  } finally {
    figureBusy = false;
    fxLoading = false;
    renderFx();
  }
}
// Trail look: Afterimage (coloured copies) or Neon echo (outlines in a feedback loop). Remembered on this device.
let trailStyle: TrailStyle = (() => {
  const v = localStorage.getItem('wp-fx-trail-style');
  return isTrailStyle(v) ? v : 'ghost';
})();
const trailStyleSelect = $<HTMLSelectElement>('fx-trail-style');
trailStyleSelect.value = trailStyle;
trailStyleSelect.addEventListener('change', () => {
  trailStyle = isTrailStyle(trailStyleSelect.value) ? trailStyleSelect.value : 'ghost';
  localStorage.setItem('wp-fx-trail-style', trailStyle);
  if (teleporter) {
    teleporter.trailStyle = trailStyle;
    teleporter.resetTrail();
  }
});
$('fx-figure-check').addEventListener('change', (e) => void setFigure((e.target as HTMLInputElement).checked));

// Fog mirror: your camera steams up when you breathe on the mic; pinch to write in it. Everyone sees it.
let fogBusy = false;
function stopFog(): void {
  teleporter?.fog?.stop();
  if (teleporter) teleporter.fog = null;
}
async function setFog(on: boolean): Promise<void> {
  if (fogBusy || !party?.selfId) return;
  if (on && plainSays()) return renderFx();
  const cam = liveCamTrack();
  if (on && (!cam || !camOn)) {
    toast('Turn your camera on first.');
    renderFx();
    return;
  }
  fogBusy = true;
  try {
    if (on && cam) {
      fxLoading = teleporter?.source !== cam;
      renderFx();
      const t = await ensureTeleporter(cam);
      const s = cam.getSettings();
      const fog = new FogMirror((s.width ?? 16) / (s.height ?? 9));
      t.fog = fog;
      try {
        fog.breath = await BreathMeter.open();
      } catch {
        toast('No mic for the fog: it starts fogged, and you can still write in it.');
      }
      if (t.fog !== fog) fog.stop();
      else if (!fxPreview) {
        await party.room.replaceTrack(cam, t.output);
        setFxPreview(new MediaStream([t.output]));
      }
      renderFx();
    } else if (teleporter) {
      stopFog();
      if (!teleporter.gone && !fxBusy && !fxHolds(teleporter)) await restoreCam();
    }
    await syncHandWatch();
    await syncFaceWatch();
  } catch (err) {
    toast(`Couldn't start the fog: ${errorText(err)}`, 'error');
    await dropFx();
  } finally {
    fogBusy = false;
    fxLoading = false;
    renderFx();
  }
}
$('fx-fog-check').addEventListener('change', (e) => void setFog((e.target as HTMLInputElement).checked));
$('fx-fog-clear').addEventListener('click', () => teleporter?.fog?.field.clear());

// Hand signs: hold the chosen sign to the camera for half a second to vanish or come back. The model (8 MB, from
// Google) loads only when this is switched on, and looks at the camera on this device only.
let handWatch: HandWatch | null = null;
let handLoading = false;
const handCheck = $<HTMLInputElement>('fx-hand-check');
const handSelect = $<HTMLSelectElement>('fx-hand-sign');
for (const s of HAND_SIGNS) handSelect.add(new Option(s.name, s.id));

/** The Vanish switch at the top of the effects menu. Off: no vanishing from the button, G or a hand sign. */
function vanishOn(): boolean {
  return localStorage.getItem('opi-vanish') !== 'off';
}
const vanishCheck = $<HTMLInputElement>('fx-vanish-check');
function renderVanish(): void {
  vanishCheck.checked = vanishOn();
  ($('ai-vanish-check') as HTMLInputElement).checked = vanishOn();
  $('fx-pop').classList.toggle('vanish-off', !vanishOn());
}
vanishCheck.addEventListener('change', () => {
  localStorage.setItem('opi-vanish', vanishCheck.checked ? 'on' : 'off');
  renderVanish();
  // Turning it off while gone brings you back, so nobody is stuck invisible.
  if (!vanishCheck.checked && teleporter?.gone) void comeBack();
  void syncHandWatch();
});
renderVanish();

function handSign(): HandSign | null {
  if (!vanishOn()) return null;
  const v = localStorage.getItem('wp-fx-hand');
  return isHandSign(v) ? v : null;
}

function renderHand(note = ''): void {
  const sign = handSign();
  handCheck.checked = !!sign;
  handSelect.value = sign ?? localStorage.getItem('wp-fx-hand-last') ?? 'Combo';
  if (!handSelect.value) handSelect.value = 'Combo';
  handSelect.disabled = !sign;
  $('fx-hand-how').textContent = HAND_SIGNS.find((s) => s.id === handSelect.value)?.how ?? '';
  $('fx-hand-how').hidden = !sign;
  const el = $('fx-hand-note');
  el.textContent = note;
  el.hidden = !note;
}

/** A sign was held: in Combo each sign plays its own effect; any sign brings you back. */
function onHandSign(seen: string): void {
  if (teleporter?.gone) {
    void comeBack();
    return;
  }
  const pick = handSign() === 'Combo' ? COMBO[seen as keyof typeof COMBO] : undefined;
  void toggleFx(pick);
}

/** Starts or stops watching for the sign to match the switch and the camera. */
async function syncHandWatch(): Promise<void> {
  const sign = handSign();
  // The hand figure needs the hand points too, even with hand signs off.
  const figure = wantsHands();
  const want = (!!sign && (!plainOn() || !!teleporter?.gone)) || figure;
  const cam = want && camOn && party?.selfId ? liveCamTrack() : null;
  if (handWatch && (handWatch.source !== cam || !want)) {
    handWatch.stop();
    handWatch = null;
  }
  if (handWatch) {
    handWatch.sign = sign;
    handWatch.onHands = figure ? figureHands : null;
  }
  if (!cam || !want || handWatch || handLoading) return;
  handLoading = true;
  renderHand('Loading the hand sign reader...');
  try {
    const w = await HandWatch.create(cam, sign, onHandSign, fxFake);
    if (liveCamTrack() !== cam || handSign() !== sign) w.stop();
    else {
      handWatch = w;
      w.onHands = wantsHands() ? figureHands : null;
    }
    renderHand();
  } catch (err) {
    renderHand(`Couldn't load the hand sign reader: ${errorText(err)}`);
  } finally {
    handLoading = false;
  }
}

handCheck.addEventListener('change', () => {
  if (handCheck.checked) localStorage.setItem('wp-fx-hand', handSelect.value || 'Combo');
  else localStorage.removeItem('wp-fx-hand');
  renderHand();
  void syncHandWatch();
});
handSelect.addEventListener('change', () => {
  localStorage.setItem('wp-fx-hand-last', handSelect.value);
  if (handCheck.checked) localStorage.setItem('wp-fx-hand', handSelect.value);
  renderHand();
  void syncHandWatch();
});
window.setInterval(() => void syncHandWatch(), 2000);
renderHand();
if (fxFake) {
  const w = window as unknown as { opiFxSign: (s: string) => void; opiFxHands: (h: Array<Array<{ x: number; y: number }>>) => string[] };
  w.opiFxSign = (s) => handWatch?.feed(s);
  // Tests hand in the points a hand model would find; returns the seal read from them.
  w.opiFxHands = (hands) => handWatch?.feedHands(hands) ?? [];
}

// ---------- Auto leave ----------
let leaveTimer: number | null = null;
let countdown: { timer: number; el: HTMLElement } | null = null;

function scheduleAutoLeave(): void {
  if (leaveTimer !== null) clearTimeout(leaveTimer);
  leaveTimer = null;
  const minutes = Number(autoLeaveSelect.value);
  if (minutes > 0) leaveTimer = window.setTimeout(() => startLeaveCountdown(`${formatMinutes(minutes)} are up.`), minutes * 60000);
}

function formatMinutes(m: number): string {
  return m < 60 ? `${m} minutes` : m === 60 ? '1 hour' : `${m / 60} hours`;
}

/** A minute's warning with a Stay button, then leave (which also deletes the movie from this device). */
function startLeaveCountdown(reason: string, sleep = false): void {
  if (countdown || app.hidden) return;
  let left = 60;
  const el = document.createElement('div');
  el.className = 'toast leave-warning';
  const text = document.createElement('span');
  const stay = document.createElement('button');
  stay.type = 'button';
  stay.className = 'btn primary';
  stay.textContent = sleep ? "I'm awake" : 'Stay';
  el.append(text, stay);
  toastsEl.append(el);
  const update = () => (text.textContent = `${reason} Leaving the room in ${left} s.`);
  update();
  const timer = window.setInterval(() => {
    left--;
    update();
    if (left <= 0) {
      cancelCountdown();
      void leaveRoom();
    }
  }, 1000);
  countdown = { timer, el };
  countdownKind = sleep ? 'sleep' : 'timer';
  stay.addEventListener('click', () => {
    cancelCountdown();
    if (sleep) {
      sleepWatch?.reset();
      toast('Good. The sleep timer starts again.', 'ok');
      return;
    }
    scheduleAutoLeave(); // the same timer starts again from now
    toast('Staying. The timer started again.', 'ok');
  });
}

function cancelCountdown(): void {
  if (!countdown) return;
  clearInterval(countdown.timer);
  countdown.el.remove();
  countdown = null;
  countdownKind = null;
}

autoLeaveSelect.value = localStorage.getItem('wp-autoleave') ?? 'off';
if (!autoLeaveSelect.value) autoLeaveSelect.value = 'off';
autoLeaveSelect.addEventListener('change', () => {
  if (!roomProOn && autoLeaveSelect.value !== 'off') {
    autoLeaveSelect.value = 'off';
    openProSheet('Leaving the room automatically is part of Pro.');
    return;
  }
  localStorage.setItem('wp-autoleave', autoLeaveSelect.value);
  cancelCountdown();
  scheduleAutoLeave();
  if (autoLeaveSelect.value !== 'off') {
    toast(
      autoLeaveSelect.value === 'end'
        ? 'You will leave a minute after the movie ends.'
        : `You will leave in ${formatMinutes(Number(autoLeaveSelect.value))}.`,
      'ok',
    );
  }
});

// ---------- Pop out when switching tabs ----------
autoPipCheck.addEventListener('change', () => {
  if (!lockedSwitch(autoPipCheck, 'Popping out by itself when you switch tabs is part of Pro.')) return;
  localStorage.setItem('wp-autopip', autoPipCheck.checked ? 'on' : 'off');
});
let autoPipFired = false;
let hiddenAt = 0;
let autoPipTipShown = false;
let autoPipSupported = false;
try {
  // Chrome calls this when you switch tabs (automatic picture-in-picture): always while the
  // mic or camera is in use, and for plain video only on sites the person allowed or uses a lot.
  navigator.mediaSession?.setActionHandler('enterpictureinpicture' as MediaSessionAction, () => {
    autoPipFired = true;
    if (!autoPipCheck.checked || pipWindow || !roomProOn) return;
    togglePip(true).catch((err) => console.warn('auto pop-out failed', err));
  });
  autoPipSupported = !!navigator.mediaSession;
} catch {
  // This browser has no automatic picture-in-picture; the Pop out button still works.
}

/** Is the mic or camera actually open? Chrome only auto pops out calls while one is. */
function capturing(): boolean {
  return !!localStream?.getTracks().some((t) => t !== blankTrack && t.readyState === 'live');
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    autoPipFired = false;
    hiddenAt = performance.now();
    return;
  }
  if (pipWindow && pipWasAuto) pipWindow.close();
  // Tell people once why nothing popped out, so they can fix it.
  const worth = pipWorth() && (pipMode() === 'call' || !media.paused);
  if (!autoPipCheck.checked || autoPipFired || autoPipTipShown || !worth || performance.now() - hiddenAt < 1500) return;
  autoPipTipShown = true;
  if (!autoPipSupported || !('documentPictureInPicture' in window)) {
    toast("This browser can't pop out by itself when you switch tabs. Use the Pop out button, or use Chrome or Edge on a computer.", 'info', 10000);
  } else if (!capturing()) {
    toast(
      'Chrome only pops out by itself while your mic or camera is on. Turn one on, or allow it: click the icon left of the web address, Site settings, Automatic picture-in-picture, Allow.',
      'info',
      12000,
    );
  } else {
    toast('Chrome blocked the pop-out. Allow it: click the icon left of the web address, Site settings, Automatic picture-in-picture, Allow.', 'info', 12000);
  }
});

popoutBtn.addEventListener('click', () => {
  if (!pipWindow && !requirePro('Pop out is part of Pro.')) return;
  togglePip().catch((err) => toast(`Couldn't open the pop-out: ${errorText(err)}`, 'error'));
});

/** Shows the movie name in Chrome's media controls and keeps its play state right. */
function updateMediaSession(): void {
  const ms = navigator.mediaSession;
  if (!ms || typeof MediaMetadata === 'undefined') return;
  const m = party?.movie.get();
  ms.metadata = m ? new MediaMetadata({ title: m.name, artist: 'OnePieceIt' }) : null;
  ms.playbackState = m ? (media.paused ? 'paused' : 'playing') : 'none';
}

// ---------- Your sites (bookmarks as app icons) ----------
interface Site {
  name: string;
  url: string;
}
const BUILT_IN_SITES: Array<Site & { color: string; glyph: string; note: string }> = [
  { name: 'YouTube', url: 'https://www.youtube.com/', color: '#e62117', glyph: '▶', note: 'Find a video, copy its link, paste it here' },
  {
    name: 'Free movies',
    url: 'https://archive.org/details/feature_films',
    color: '#5a6b7d',
    glyph: '🎬',
    note: 'Internet Archive: free classic films. Right-click a download link (MP4), copy it, paste it here',
  },
];

function loadSites(): Site[] {
  try {
    const list = JSON.parse(localStorage.getItem('wp-sites') ?? '[]') as Site[];
    return Array.isArray(list) ? list.filter((s) => typeof s?.url === 'string' && /^https?:\/\//i.test(s.url)).slice(0, 24) : [];
  } catch {
    return [];
  }
}

function saveSites(list: Site[]): void {
  localStorage.setItem('wp-sites', JSON.stringify(list.slice(0, 24)));
}

/** A link that plays as it is, rather than a site to browse. */
function playableLink(url: string): boolean {
  if (youtubeId(url)) return true;
  try {
    const u = new URL(url);
    return isLocalAddress(u.hostname) || /\.(mp4|m4v|webm|mov|ogv|mkv)$/i.test(u.pathname);
  } catch {
    return false;
  }
}

function hueOf(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

function openSite(site: Site): void {
  // The two built-in sites open inside the room instead of a new tab.
  if (site.url === BUILT_IN_SITES[0].url) return openBrowse('youtube');
  if (site.url === BUILT_IN_SITES[1].url) return openBrowse('films');
  if (!requirePro('Your sites are part of Pro.')) return;
  if (playableLink(site.url)) {
    linkInput.value = site.url;
    const before = party?.movie.get()?.id ?? null;
    void addLink(site.url).then(() => autoStart(before));
    return;
  }
  showSiteOnScreen(site.url, site.name);
}

// ---------- Find a movie: search inside the room, pick, and it plays ----------
type BrowseSrc = 'films' | 'youtube' | 'site';
const browseSheet = $<HTMLDialogElement>('browse-sheet');
const browseInput = $<HTMLInputElement>('browse-input');
const browseGrid = $('browse-grid');
const browseNote = $('browse-note');
const browseTabs = document.querySelectorAll<HTMLButtonElement>('.browse-tabs [data-src]');
let browseSrc: BrowseSrc = 'films';
let browseAbort: AbortController | null = null;

function openBrowse(src: BrowseSrc): void {
  setBrowseSrc(src);
  if (!browseSheet.open) browseSheet.showModal();
  if (window.innerWidth > 760) (src === 'site' ? $<HTMLInputElement>('site-show-input') : browseInput).focus();
}

/** Shares one app window from this PC on the screen for everyone. */
function presentApp(): void {
  if (!requirePro('Presenting an app is part of Pro.')) return;
  if (!navigator.mediaDevices?.getDisplayMedia) {
    toast("This browser can't share an app window. Use Chrome or Edge on a computer.", 'error');
    return;
  }
  browseSheet.close();
  if (screenStream) stopShare();
  void startShare('window');
}

function setBrowseSrc(src: BrowseSrc): void {
  browseSrc = src;
  browseTabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.src === src)));
  browseInput.placeholder = src === 'films' ? 'Search free films' : 'Search YouTube';
  browseNote.hidden = true;
  browseGrid.replaceChildren();
  $('browse-form').hidden = src === 'site';
  $('site-show-form').hidden = src !== 'site';
  if (src === 'site') {
    browseMessage(
      'It opens in a new tab and you share that tab: everyone sees and hears it on the screen, and you use it there. Netflix, Prime and similar apps show black when shared; that is their copy protection. For a program on this PC (a player, a game, slides), present its window instead.',
      { label: 'Present an app on this PC', run: presentApp },
    );
    return;
  }
  // Free films show the most watched ones straight away; YouTube waits for words.
  if (src === 'films' || browseInput.value.trim()) void runBrowse();
}

$('browse-btn').addEventListener('click', () => {
  closeMovieMenu();
  openBrowse(browseSrc);
});
browseTabs.forEach((t) => t.addEventListener('click', () => setBrowseSrc(t.dataset.src === 'youtube' || t.dataset.src === 'site' ? t.dataset.src : 'films')));
$('browse-form').addEventListener('submit', (e) => {
  e.preventDefault();
  void runBrowse();
});

function browseMessage(text: string, action?: { label: string; run: () => void }): void {
  browseNote.replaceChildren(document.createTextNode(text));
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.textContent = action.label;
    b.addEventListener('click', action.run);
    browseNote.append(' ', b);
  }
  browseNote.hidden = false;
}

async function runBrowse(): Promise<void> {
  browseAbort?.abort();
  const ctrl = new AbortController();
  browseAbort = ctrl;
  const q = browseInput.value;
  browseNote.hidden = true;
  browseGrid.replaceChildren(...Array.from({ length: 8 }, () => Object.assign(document.createElement('div'), { className: 'browse-item skeleton' })));
  try {
    const found = browseSrc === 'films' ? await searchFilms(q, ctrl.signal) : await searchYouTube(q, ctrl.signal);
    if (ctrl.signal.aborted) return;
    browseGrid.replaceChildren(...found.map(browseItem));
    if (!found.length) browseMessage(browseSrc === 'youtube' && !q.trim() ? 'Type what you want to watch.' : 'Nothing found. Try other words.');
  } catch (err) {
    if (ctrl.signal.aborted) return;
    browseGrid.replaceChildren();
    if (err instanceof SearchOff) {
      browseMessage("YouTube search isn't switched on here yet. Show YouTube on the screen and use it there, or copy a video's link in YouTube and come back: it starts by itself.", {
        label: 'Show YouTube on the screen',
        run: () => showSiteOnScreen('https://www.youtube.com/', 'YouTube'),
      });
    } else browseMessage(errorText(err));
  }
}

function browseItem(f: Found): HTMLElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'browse-item';
  const img = document.createElement('img');
  img.alt = '';
  img.decoding = 'async';
  img.src = f.thumb;
  img.addEventListener('load', () => img.classList.add('in'));
  img.addEventListener('error', () => img.classList.add('in'));
  const t = document.createElement('span');
  t.className = 'browse-title';
  t.textContent = f.title;
  const s = document.createElement('span');
  s.className = 'browse-sub';
  s.textContent = f.sub;
  b.append(img, t, s);
  b.addEventListener('click', () => void pickFound(f, b));
  return b;
}

async function pickFound(f: Found, el: HTMLElement): Promise<void> {
  if (!requirePro('Finding and playing movies inside the room is part of Pro.')) return;
  if (party && !party.mayAddMovie()) {
    toast('Only the captain can add movies in this room. Ask them, or ask them to turn on Everyone can add movies.', 'error');
    return;
  }
  el.classList.add('loading');
  try {
    const link = f.link || (await filmLink(f.archiveId ?? ''));
    browseSheet.close();
    const before = party?.movie.get()?.id ?? null;
    await addLink(link, true);
    void autoStart(before);
  } catch (err) {
    toast(errorText(err), 'error');
  } finally {
    el.classList.remove('loading');
  }
}

/** Starts the movie you just picked once it can play, so nobody has to press play. */
/**
 * Starts the movie that was just picked, once it can play. A big film from the web can take a while to get
 * ready, so this waits up to two minutes. It follows the movie that is on when it first sees one, and stops
 * if someone changes the movie or starts it themselves.
 */
async function autoStart(before?: string | null): Promise<void> {
  const until = Date.now() + 120000;
  let following: string | null = null;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 400));
    const m = party?.movie.get();
    if (!m) continue;
    if (m.id === before) return; // the new movie never came (adding it failed)
    if (following === null) following = m.id;
    if (m.id !== following) return;
    if (party.playback.get()?.playing) return; // someone already started it
    if (Number.isFinite(media.duration) && media.duration > 0 && media.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      if (media.paused && mayControl()) {
        media.play().catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'NotAllowedError') tapOverlay.hidden = false;
        });
      }
      return;
    }
  }
}

// ---------- Show any site on the screen: open it in a tab, then share that tab with everyone ----------
// Websites can't show YouTube, Netflix and most other sites inside themselves (those sites forbid it),
// so the site opens in its own tab and the captain shares that tab: everyone sees and hears it on the screen.
const shareOffer = $('share-offer');
function showSiteOnScreen(url: string, name: string): void {
  if (!requirePro('Showing a site on the screen is part of Pro.')) return;
  if (!navigator.mediaDevices?.getDisplayMedia) {
    toast("This browser can't share a tab. Use Chrome or Edge on a computer.", 'error');
    return;
  }
  if (browseSheet.open) browseSheet.close();
  $('share-offer-text').textContent = `Opened ${name} in a new tab. Press the button, pick that tab, and everyone sees it here with sound.`;
  shareOffer.hidden = false;
  openOutside(url);
}
$('share-offer-btn').addEventListener('click', () => {
  shareOffer.hidden = true;
  if (screenStream) stopShare();
  void startShare('tab');
});
$('share-offer-x').addEventListener('click', () => (shareOffer.hidden = true));
$('site-show-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const raw = $<HTMLInputElement>('site-show-input').value.trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    toast('That is not a web address.', 'error');
    return;
  }
  showSiteOnScreen(url.href, url.hostname.replace(/^www\./, ''));
});

// ---------- Other sites: copy a video link there, come back, and it plays ----------
let clipWatchUntil = 0;
let lastClip = '';
async function readClip(): Promise<string> {
  try {
    return (await navigator.clipboard.readText()).trim();
  } catch {
    return '';
  }
}
function openOutside(url: string): void {
  // Read once now (a click, so the browser may ask for permission here) so an old copied link is not replayed.
  void readClip().then((t) => (lastClip = t));
  clipWatchUntil = Date.now() + 30 * 60 * 1000;
  window.open(url, '_blank', 'noopener');
}
window.addEventListener('focus', async () => {
  if (Date.now() > clipWatchUntil) return;
  const text = await readClip();
  if (!text || text === lastClip || !playableLink(text)) return;
  lastClip = text;
  clipWatchUntil = 0;
  if (browseSheet.open) browseSheet.close();
  toast('Playing the link you copied.', 'info');
  linkInput.value = text;
  const before = party?.movie.get()?.id ?? null;
  await addLink(text);
  void autoStart(before);
});

function siteIcon(site: Site, opts: { color: string; glyph: string; note?: string; removable: boolean; index?: number }): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'site';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'site-btn';
  b.title = `${site.name}\n${site.url}`;
  const icon = document.createElement('span');
  icon.className = 'site-icon';
  icon.style.background = opts.color;
  icon.textContent = opts.glyph;
  const name = document.createElement('span');
  name.className = 'site-name';
  name.textContent = site.name;
  b.append(icon, name);
  b.addEventListener('click', () => openSite(site));
  wrap.append(b);
  if (playableLink(site.url)) {
    const tag = document.createElement('span');
    tag.className = 'site-play';
    tag.textContent = '▶';
    tag.title = 'Plays straight away';
    wrap.append(tag);
  }
  if (opts.removable) {
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'site-x';
    x.textContent = '×';
    x.setAttribute('aria-label', `Remove ${site.name}`);
    x.addEventListener('click', () => {
      const list = loadSites();
      list.splice(opts.index ?? -1, 1);
      saveSites(list);
      renderSites();
    });
    wrap.append(x);
  }
  return wrap;
}

function renderSites(): void {
  sitesEl.replaceChildren();
  for (const s of BUILT_IN_SITES) sitesEl.append(siteIcon(s, { color: s.color, glyph: s.glyph, note: s.note, removable: false }));
  loadSites().forEach((s, index) => {
    sitesEl.append(siteIcon(s, { color: `hsl(${hueOf(s.name)} 55% 38%)`, glyph: s.name.slice(0, 1).toUpperCase(), removable: true, index }));
  });
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'site-btn add';
  const plus = document.createElement('span');
  plus.className = 'site-icon';
  plus.textContent = '+';
  const label = document.createElement('span');
  label.className = 'site-name';
  label.textContent = 'Add';
  add.append(plus, label);
  add.addEventListener('click', () => {
    if (!requirePro('Your sites are part of Pro.')) return;
    siteForm.hidden = false;
    const url = $<HTMLInputElement>('site-url');
    if (!url.value && /^https?:\/\//i.test(linkInput.value)) url.value = linkInput.value;
    (url.value ? $<HTMLInputElement>('site-name') : url).focus();
  });
  const wrap = document.createElement('div');
  wrap.className = 'site';
  wrap.append(add);
  sitesEl.append(wrap);
}

siteForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const urlInput = $<HTMLInputElement>('site-url');
  const nameInput2 = $<HTMLInputElement>('site-name');
  let url: URL;
  try {
    url = new URL(urlInput.value.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('bad');
  } catch {
    toast('That link needs to start with http:// or https://', 'error');
    return;
  }
  const yt = youtubeId(url.href);
  const name = nameInput2.value.trim().slice(0, 30) || (yt ? 'YouTube video' : url.hostname.replace(/^www\./, ''));
  const list = loadSites().filter((s) => s.url !== url.href);
  list.push({ name, url: url.href });
  saveSites(list);
  urlInput.value = '';
  nameInput2.value = '';
  siteForm.hidden = true;
  renderSites();
  toast(`Saved ${name}.`, 'ok');
});
$('site-cancel').addEventListener('click', () => (siteForm.hidden = true));
renderSites();

hookFilePicker(fileInput);
// ---------- Pro ----------
/** Whoever's Pro covers this room (you first), or null. */
function proHolder(): string | null {
  if (myProActive) return party?.selfId ?? 'self';
  if (!party?.selfId) return null;
  for (const id of party.online()) {
    if (id !== party.selfId && party.profiles.get(id)?.pro) return id;
  }
  return null;
}

/**
 * Pro is on while anyone in the room has it. When the last person with Pro drops out it stays on
 * for half a minute, so a moment of bad internet doesn't flip everything off and on again.
 */
function updateRoomPro(now = false): void {
  const holder = proHolder();
  if (holder) {
    if (proLostTimer !== null) {
      clearTimeout(proLostTimer);
      proLostTimer = null;
    }
    if (!roomProOn) setRoomPro(true, holder);
    return;
  }
  if (!roomProOn) return;
  if (now) {
    setRoomPro(false, null);
    return;
  }
  if (proLostTimer !== null) return;
  proLostTimer = window.setTimeout(() => {
    proLostTimer = null;
    if (!proHolder()) setRoomPro(false, null);
  }, 30000);
}

function setRoomPro(on: boolean, holder: string | null): void {
  roomProOn = on;
  renderProUi();
  if (!party?.selfId || kicked) return;
  if (on && holder && holder !== party.selfId) toast(`Pro is on in this room, thanks to ${nameOf(holder)}.`, 'ok');
  if (!on) toast('Pro is off: nobody in the room has a Pro code now.', 'info', 8000);
  renderStatus();
  renderTiles();
}

/** True when the room has Pro; otherwise shows the Pro sheet saying why. */
function requirePro(why: string): boolean {
  if (roomProOn) return true;
  openProSheet(why);
  return false;
}

/** A Pro switch turned on without Pro flips back off and shows the Pro sheet. */
function lockedSwitch(input: HTMLInputElement, why: string): boolean {
  if (roomProOn || !input.checked) return true;
  input.checked = false;
  openProSheet(why);
  return false;
}

/** Shows what Pro unlocks right now. Pro switches read off while nobody has Pro; your choice comes back with it. */
function renderProUi(): void {
  document.body.classList.toggle('has-pro', roomProOn);
  const holder = proHolder();
  proBtn.classList.toggle('on', roomProOn);
  proBtn.classList.toggle('mine', myProActive); // your own Pro glows
  $('pro-btn-label').textContent = myProActive ? "You're Pro" : roomProOn ? 'Pro' : 'Get Pro';
  proBtn.title = !roomProOn
    ? 'Unlock Pro with a code'
    : holder && !myProActive && party?.selfId && holder !== party.selfId
      ? `Pro is on, thanks to ${nameOf(holder)}`
      : 'Pro is on';
  $('lobby-pro-btn').textContent = myProActive ? 'Pro is on' : 'Pro code';

  duckCheck.checked = roomProOn && localStorage.getItem('wp-duck') !== 'off';
  autoPipCheck.checked = roomProOn && localStorage.getItem('wp-autopip') !== 'off';
  const allClean = roomProOn && !!party?.selfId && party.denoiseAll.get() === true;
  denoiseCheck.checked = roomProOn && (allClean || localStorage.getItem('opi-denoise') !== 'off');
  denoiseCheck.disabled = allClean;
  $('denoise-all-note').hidden = !allClean;
  denoiseAllCheck.checked = allClean;
  void applyDenoise();
  const hdWas = hdCheck.checked;
  hdCheck.checked = roomProOn && localStorage.getItem('wp-hd-cam') === 'on';
  if (hdWas !== hdCheck.checked) void applyCameraQuality();
  const leave = roomProOn ? localStorage.getItem('wp-autoleave') || 'off' : 'off';
  if (autoLeaveSelect.value !== leave) {
    autoLeaveSelect.value = leave;
    if (!autoLeaveSelect.value) autoLeaveSelect.value = 'off';
    if (party?.selfId) {
      cancelCountdown();
      scheduleAutoLeave();
    }
  }
  for (const opt of Array.from(layoutSelect.options)) {
    opt.dataset.label ??= opt.textContent ?? '';
    const locked = !roomProOn && !FREE_LAYOUTS.includes(opt.value as Layout);
    opt.textContent = locked ? `${opt.dataset.label} · Pro` : opt.dataset.label;
  }
  applyLayout();
  document
    .querySelectorAll<HTMLElement>('.react-btn[data-pro-reaction]')
    .forEach((b) => b.classList.toggle('locked', !roomProOn));
  try {
    renderFx();
  } catch {
    // The Pro check ran before the camera effects part of this file: it draws itself when it loads.
  }
  guardCheck.checked = roomProOn && localStorage.getItem('opi-guard') === 'on';
  $<HTMLInputElement>('ambient-check').checked = roomProOn && localStorage.getItem('opi-ambient') !== 'off';
  const sleep = roomProOn ? localStorage.getItem('opi-sleep') || 'off' : 'off';
  if (sleepSelect.value !== sleep) sleepSelect.value = sleep;
  if (!sleepSelect.value) sleepSelect.value = 'off';
  // By default the layout stays as you left it when the movie starts; switching to Big screen is free, the others are Pro.
  const savedOnPlay = localStorage.getItem('opi-onplay') || 'off';
  const onPlay = savedOnPlay === 'big' || savedOnPlay === 'off' || roomProOn ? savedOnPlay : 'off';
  if (onPlaySelect.value !== onPlay) onPlaySelect.value = onPlay;
  if (!onPlaySelect.value) onPlaySelect.value = 'off';
  if (party?.selfId) onLayoutLock();
  void syncFaceWatch();
}

async function applyCameraQuality(): Promise<void> {
  const cam = liveCamTrack();
  if (!cam) return;
  try {
    await cam.applyConstraints(cameraConstraints(hdCamera()));
  } catch (err) {
    toast(`Couldn't change the camera quality: ${errorText(err)}`, 'error');
  }
}

// ---------- Buying Pro: plans open an email to JasMehr ----------
/** Put together when needed, so the address is not plain text in the page for spam scrapers. */
function proEmail(): string {
  return ['jasmehr2005', 'gmail.com'].join('@');
}
const PLANS = {
  month: { label: '1 month', price: '₹100' },
  year: { label: '1 year', price: '₹500' },
} as const;
for (const el of document.querySelectorAll<HTMLAnchorElement>('.pro-plan')) {
  const plan = PLANS[el.dataset.plan as keyof typeof PLANS];
  if (!plan) continue;
  const subject = `OnePieceIt Pro, ${plan.label} (${plan.price})`;
  const body = `Hi JasMehr,\n\nI'd like OnePieceIt Pro for ${plan.label} (${plan.price}).\nPlease send me the payment details and my code.\n\nThanks`;
  el.href = `mailto:${proEmail()}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  // With Razorpay switched on, a plan opens checkout; otherwise the email link above stays.
  el.addEventListener('click', (e) => {
    e.preventDefault();
    void paymentsLive().then((on) => (on ? payFor(el.dataset.plan as Plan) : void (location.href = el.href)));
  });
}
let paying = false;

// ---------- Install as an app ----------
interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}
let installPrompt: InstallPrompt | null = null;
const asApp = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
// iPhones and iPads have no install window: the button says where to tap instead
const appleTouch = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
function showInstall(): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>('.install-app')) b.hidden = asApp || !(installPrompt || appleTouch);
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e as InstallPrompt;
  showInstall();
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  showInstall();
});
for (const b of document.querySelectorAll<HTMLButtonElement>('.install-app')) {
  b.addEventListener('click', () => {
    if (!installPrompt) {
      toast('Tap Share, then Add to Home Screen.', 'info', 9000);
      return;
    }
    const p = installPrompt;
    installPrompt = null; // each one works once
    p.prompt().catch(() => undefined).finally(showInstall);
  });
}
showInstall();
/** A payment whose tab closed before it was confirmed switches Pro on here, once signed in. */
async function pickUpPayment(): Promise<void> {
  const until = await recoverPayment();
  if (until) toast(`Your payment went through. You're Pro until ${new Date(until).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}.`, 'ok');
}
onAccountChange(() => void pickUpPayment());
// Asked when the Pro window opens, not by everyone who only looks at the front page
const askPayments = (): void => void paymentsLive().then((on) => {
  if (on) $('pro-pay-line').textContent = 'Pay with UPI, card or netbanking through Razorpay. Pro is saved to your Google account, on every device. It does not renew by itself.';
});
async function payFor(plan: Plan): Promise<void> {
  if (paying) return;
  paying = true;
  proError.hidden = true;
  try {
    const until = await buy(plan);
    if (until) toast(`Thank you. You're Pro until ${new Date(until).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}.`, 'ok');
  } catch (err) {
    proError.textContent = (err as Error).message;
    proError.hidden = false;
  } finally {
    paying = false;
    renderProSheet();
  }
}
$('pro-mail-line').textContent = `Or write to ${proEmail()}.`;

function openProSheet(why?: string): void {
  document.querySelectorAll<HTMLDetailsElement>('details[open]').forEach((d) => (d.open = false));
  const whyEl = $('pro-why');
  whyEl.textContent = why ?? '';
  whyEl.hidden = !why;
  proError.hidden = true;
  renderProSheet();
  askPayments();
  if (!proSheet.open) proSheet.showModal();
  if (!proForm.hidden) proInput.focus();
}

function renderProSheet(): void {
  const mine = proState();
  const holder = proHolder();
  const box = $('pro-status');
  const text = $('pro-status-text');
  if (mine.active && mine.from === 'paid') {
    const until = new Date(mine.until ?? 0).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    text.textContent = `You are Pro until ${until}: paid, on this Google account on every device. Buying again adds on.`;
    box.hidden = false;
    proRemoveBtn.hidden = true;
    proForm.hidden = true;
  } else if (mine.active && (mine.from === 'owner' || mine.from === 'gift')) {
    const until = mine.until
      ? `until ${new Date(mine.until).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`
      : 'for good';
    text.textContent = mine.from === 'owner' ? 'You are Pro, always: this is the owner account.' : `You are Pro ${until}: a gift, on this Google account on every device.`;
    box.hidden = false;
    proRemoveBtn.hidden = mine.from === 'owner';
    proForm.hidden = true;
  } else if (mine.active && mine.from === 'trial') {
    const left = Math.max(1, Math.ceil(((mine.until ?? Date.now()) - Date.now()) / 3_600_000));
    text.textContent = left > 24 ? `Free trial: ${Math.ceil(left / 24)} days of Pro left. Add a code to keep it.` : `Free trial: ${left} hours of Pro left. Add a code to keep it.`;
    box.hidden = false;
    proRemoveBtn.hidden = true;
    proForm.hidden = false;
  } else if (mine.active && mine.code) {
    const until = mine.until
      ? `until ${new Date(mine.until).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`
      : 'for good';
    text.textContent = `Pro is on for this device, ${until}. Your code: ${formatCode(mine.code)}`;
    box.hidden = false;
    proRemoveBtn.hidden = false;
    proForm.hidden = true;
  } else if (holder && party?.selfId && holder !== party.selfId) {
    text.textContent = `Pro is on in this room, thanks to ${nameOf(holder)}. Add your own code to have it in every room.`;
    box.hidden = false;
    proRemoveBtn.hidden = true;
    proForm.hidden = false;
  } else {
    box.hidden = true;
    proForm.hidden = false;
  }
  if (mine.expired) {
    proError.textContent = 'Your code has run out. Enter a new one.';
    proError.hidden = false;
  }
  renderAccount();
  renderOwner();
  disarmRemove();
}

// ---------- Giving Pro (the owner account only) ----------
// The buttons show for the owner; firestore.rules are what actually stop anyone else from making gifts.
const ownerBox = $('pro-owner');
const giftDays = $<HTMLSelectElement>('gift-days');
const giftNote = $<HTMLInputElement>('gift-note');
const giftOut = $('gift-out');
const giftListEl = $('gift-list');
giftDays.value = localStorage.getItem('opi-gift-days') ?? '30';
giftDays.addEventListener('change', () => localStorage.setItem('opi-gift-days', giftDays.value));

function daysText(days: number): string {
  return days === 0 ? 'for good' : days === 365 ? '1 year' : `${days} days`;
}

function renderOwner(): void {
  ownerBox.hidden = !isOwner();
}

async function makeGift(note: string): Promise<string> {
  const days = Number(giftDays.value) || 0;
  return createGift(days, note);
}

function showGift(body: string, note: string): void {
  giftOut.replaceChildren();
  const link = giftLink(body);
  const line = (label: string, value: string): HTMLElement => {
    const row = document.createElement('div');
    row.className = 'gift-row';
    const v = document.createElement('code');
    v.textContent = value;
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'btn ghost small';
    copy.textContent = `Copy ${label}`;
    copy.addEventListener('click', () => {
      void navigator.clipboard.writeText(value).then(() => toast(`${label[0].toUpperCase()}${label.slice(1)} copied.`, 'ok'), () => toast('Copy it by hand: your browser blocked copying.', 'error'));
    });
    row.append(v, copy);
    return row;
  };
  const head = document.createElement('p');
  head.textContent = `Pro ${daysText(Number(giftDays.value) || 0)}${note ? ` for ${note}` : ''}. Send either one; the first Google account to open it gets it.`;
  giftOut.append(head, line('link', link), line('code', formatGift(body)));
  giftOut.hidden = false;
}

/** Firebase's own words for this say nothing about what to do. Only the owner ever sees it. */
const giftTrouble = (err: unknown): string =>
  /insufficient permissions|permission.denied/i.test(errorText(err)) ? 'Firebase refused it. The rules in firestore.rules are not published there yet.' : errorText(err);
async function renderGiftList(): Promise<void> {
  giftListEl.replaceChildren();
  let gifts;
  try {
    gifts = await listGifts();
  } catch (err) {
    giftListEl.textContent = `Couldn't load your gifts: ${giftTrouble(err)}`;
    return;
  }
  if (!gifts.length) {
    giftListEl.textContent = 'No gifts yet.';
    return;
  }
  for (const g of gifts.slice(0, 30)) {
    const row = document.createElement('div');
    row.className = 'gift-item';
    const what = document.createElement('span');
    const when = new Date(g.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    what.textContent = `${g.note || 'Gift'} · ${daysText(g.days)} · ${g.email ? `claimed by ${g.email}` : 'not opened yet'} · ${when}`;
    const take = document.createElement('button');
    take.type = 'button';
    take.className = 'btn ghost small';
    take.textContent = 'Take back';
    take.addEventListener('click', () => {
      if (!confirm(`Take back this gift${g.email ? ` from ${g.email}` : ''}? Their Pro stops at their next check.`)) return;
      revokeGift(g.id).then(() => {
        toast('Gift taken back.', 'ok');
        void renderGiftList();
      }, (err) => toast(`Couldn't take it back: ${errorText(err)}`, 'error'));
    });
    row.append(what, take);
    giftListEl.append(row);
  }
}

$('gift-make-btn').addEventListener('click', () => {
  const note = giftNote.value.trim();
  const btn = $<HTMLButtonElement>('gift-make-btn');
  btn.disabled = true;
  makeGift(note).then(
    (body) => {
      showGift(body, note);
      giftNote.value = '';
      void renderGiftList();
    },
    (err) => toast(`Couldn't make the gift: ${giftTrouble(err)}`, 'error', 9000),
  ).finally(() => (btn.disabled = false));
});
$('gift-list-btn').addEventListener('click', () => {
  giftListEl.hidden = !giftListEl.hidden;
  if (!giftListEl.hidden) void renderGiftList();
});

// Who the owner switched Pro on for, from this device: userId -> the gift's id, so it can be taken back.
const GIVEN_KEY = 'opi-given-pro';
function givenPro(): Record<string, { id: string; name: string }> {
  try {
    const v = JSON.parse(localStorage.getItem(GIVEN_KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
function setGiven(userId: string, v: { id: string; name: string } | null): void {
  const all = givenPro();
  if (v) all[userId] = v;
  else delete all[userId];
  localStorage.setItem(GIVEN_KEY, JSON.stringify(all));
  renderPeople();
}

/** The owner gives Pro to someone in the call: a gift made for them and sent straight to their browser. */
function giveProTo(userId: string): void {
  const name = nameOf(userId);
  makeGift(name).then(
    async (body) => {
      const peers = party.peerIdsOf(userId);
      if (!peers.length) throw new Error(`${name} is not connected right now`);
      setGiven(userId, { id: await giftId(body), name });
      return party.gift.send({ code: formatGift(body) }, { target: peers }).then(() => toast(`Pro ${daysText(Number(giftDays.value) || 0)} sent to ${name}. It turns on when they sign in with Google.`, 'ok', 8000));
    },
  ).catch((err) => toast(`Couldn't give Pro: ${giftTrouble(err)}`, 'error', 9000));
}

/** Switching Pro off: the gift is cancelled on the server, and their browser is told to check again now. */
function takeProFrom(userId: string): void {
  const given = givenPro()[userId];
  if (!given) return;
  const name = nameOf(userId);
  if (!confirm(`Take Pro back from ${name}? It switches off for them straight away.`)) return;
  revokeGift(given.id)
    .then(() => {
      setGiven(userId, null);
      const peers = party.peerIdsOf(userId);
      if (peers.length) void party.gift.send({ code: '', revoke: true }, { target: peers }).catch(() => undefined);
      toast(`Pro is off for ${name}.`, 'ok');
    })
    .catch((err) => toast(`Couldn't take Pro back: ${errorText(err)}`, 'error', 9000));
}

/** A gift sent to you in the call. Fake ones simply fail the check. */
function wireGifts(): void {
  const giftTurns = new Turnstile(5);
  party.gift.onMessage((msg, { userId }) => {
    if (!giftTurns.pass(userId)) return;
    // Taken back: check the gift again (the server says whether it still exists; a fake message changes nothing).
    if (msg?.revoke === true && userId !== party.selfId) {
      sessionStorage.removeItem(PENDING_GIFT_KEY);
      void recheckGift().then((r) => r === 'revoked' && toast(`${nameOf(userId)} switched your Pro gift off.`, 'info', 9000));
      return;
    }
    const body = typeof msg?.code === 'string' ? giftBody(msg.code) : null;
    if (!body || userId === party.selfId) return;
    // Nothing is said until the gift checks out, so a fake one from a peer just fails quietly.
    if (!accountNow()) {
      sessionStorage.setItem(PENDING_GIFT_KEY, body);
      toast(`${nameOf(userId)} sent you Pro. Sign in with Google (top right, your profile) to turn it on.`, 'ok', 12000);
      return;
    }
    void redeemGift(formatGift(body)).then((problem) => {
      if (!problem) toast(`${nameOf(userId)} gave you Pro. It's on for this Google account on every device.`, 'ok', 9000);
    });
  });
}

function setProfileOpen(open: boolean): void {
  $('profile-pop').hidden = !open;
  $('profile-btn').setAttribute('aria-expanded', String(open));
  if (open) renderProfile();
}

/** The lobby's sign-in card and the profile button in the room, kept in step with the Pro sheet. */
function renderProfile(): void {
  const on = accountsOn();
  $('lobby-account').hidden = !on;
  $('profile-wrap').hidden = !on;
  if (!on) return;
  const me = accountNow();
  const label = me ? (me.name ?? me.email ?? 'You') : 'Not signed in';
  const initial = me ? label.trim().slice(0, 1).toUpperCase() : '?';
  const pro = proState();
  const proLine = pro.active
    ? pro.from === 'trial'
      ? `Free Pro trial until ${new Date(pro.until ?? 0).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.`
      : pro.until
      ? `Pro is on until ${new Date(pro.until).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}.`
      : 'Pro is on.'
    : pro.pending
      ? 'Sign in with the account your Pro code belongs to.'
      : roomProOn
        ? 'Pro is on in this room, thanks to someone in it.'
        : 'No Pro yet.';
  // Lobby
  $('lobby-signin-btn').hidden = !!me;
  $('lobby-account-card').hidden = !me;
  $('lobby-account-avatar').textContent = initial;
  $('lobby-account-name').textContent = label;
  $('lobby-account-sub').textContent = me?.email && me.name ? `${me.email} · ${pro.active ? 'Pro' : 'Free'}` : pro.active ? 'Pro' : 'Free';
  // Room
  // Signed out shows a person icon, not a "?".
  $('profile-initial').textContent = me ? initial : '';
  if (me) delete $('profile-btn').dataset.icon;
  else $('profile-btn').dataset.icon = 'user';
  $('profile-btn').classList.toggle('signed-in', !!me);
  $('profile-btn').title = me ? `${label}: your profile` : 'Sign in or see your profile';
  $('profile-avatar').textContent = initial;
  $('profile-name').textContent = label;
  $('profile-email').textContent = me?.email && me.name ? me.email : '';
  $('profile-pro').textContent = proLine;
  const byAccount = !!party?.selfId && party.accountNames.get() === true && !!accountName();
  if (document.activeElement !== profileNameInput) profileNameInput.value = byAccount ? myName : typedName;
  profileNameInput.disabled = byAccount;
  $('profile-name-hint').hidden = !byAccount;
  const use = $('profile-use-account');
  use.hidden = byAccount || !accountName() || accountName() === typedName;
  use.textContent = `Use ${accountName()}`;
  $('profile-signin-btn').hidden = !!me;
  $('profile-signout-btn').hidden = !me;
}

/** The Google account line in the Pro sheet. Hidden until sign-in is set up. */
function renderAccount(): void {
  const box = $('pro-account');
  box.hidden = !accountsOn();
  if (box.hidden) return;
  const me = accountNow();
  const mine = proState();
  $('pro-account-text').textContent = me
    ? `Signed in as ${me.email ?? me.name ?? 'your Google account'}. Codes you unlock belong to this account.`
    : mine.pending
      ? 'Sign in with the Google account this code belongs to, and Pro turns on.'
      : 'A code works for one Google account. Sign in to use yours on any of your devices.';
  $('pro-signin-btn').hidden = !!me;
  $('pro-signout-btn').hidden = !me;
  proUnlockBtn.disabled = !me;
  proUnlockBtn.title = me ? '' : 'Sign in with Google first';
}

async function recheckForAccount(): Promise<void> {
  const r = await recheckCode();
  if (r === 'revoked') toast('Your Pro code was taken back, so Pro is off on this device.', 'error', 9000);
  else if (r === 'taken') toast('That Pro code belongs to another Google account, so it is removed from this device.', 'error', 9000);
}

let removeArmed: number | null = null;
function disarmRemove(): void {
  if (removeArmed !== null) clearTimeout(removeArmed);
  removeArmed = null;
  proRemoveBtn.textContent = 'Remove my code from this device';
}

const PENDING_GIFT_KEY = 'opi-pending-gift';
async function tryCode(raw: string): Promise<void> {
  const gift = giftBody(raw);
  if (gift && !accountNow()) {
    // Kept for this tab until they sign in, then it turns on by itself.
    sessionStorage.setItem(PENDING_GIFT_KEY, gift);
    proInput.value = formatGift(gift);
    proError.textContent = 'You have a Pro gift. Sign in with Google and it turns on for that account.';
    proError.hidden = false;
    return;
  }
  if (proUnlockBtn.disabled && !gift) return;
  proUnlockBtn.disabled = true;
  proUnlockBtn.textContent = 'Checking…';
  proError.hidden = true;
  let problem: string | null;
  try {
    problem = gift ? await redeemGift(raw) : await redeemCode(raw);
    if (gift) sessionStorage.removeItem(PENDING_GIFT_KEY);
  } catch (err) {
    problem = `Couldn't check the code: ${errorText(err)}`;
  }
  proUnlockBtn.disabled = false;
  proUnlockBtn.textContent = 'Unlock Pro';
  if (problem) {
    proError.textContent = problem;
    proError.hidden = false;
    proInput.focus();
    return;
  }
  proInput.value = '';
  if (gift) toast('Your Pro gift is on, for this Google account on every device.', 'ok', 8000);
  else toast(party?.selfId && !kicked ? 'Pro is on. Everyone in this room gets it too.' : 'Pro is on for this device.', 'ok');
  if (turnedAwayNow) {
    toast('Getting you back in…', 'ok');
    window.setTimeout(() => location.reload(), 1200);
  }
}

function initPro(): void {
  myProActive = proState().active;
  proBtn.addEventListener('click', () => openProSheet());
  $('lobby-pro-btn').addEventListener('click', () => openProSheet());
  proSheet.addEventListener('click', (e) => {
    if (e.target === proSheet) proSheet.close();
  });
  proForm.addEventListener('submit', (e) => {
    e.preventDefault();
    void tryCode(proInput.value);
  });
  proRemoveBtn.addEventListener('click', () => {
    if (removeArmed === null) {
      proRemoveBtn.textContent = 'Tap again to remove it';
      removeArmed = window.setTimeout(disarmRemove, 4000);
      return;
    }
    disarmRemove();
    removeCode();
    toast('Your code is removed from this device.');
  });
  $('retry-btn').addEventListener('click', () => location.reload());
  $('pro-signin-btn').addEventListener('click', () => {
    sessionStorage.setItem(FRESH_KEY, '1');
    void signIn().then(
      (me) => {
        if (me) toast(`Signed in as ${me.email ?? me.name ?? 'you'}.`, 'ok');
      },
      (err) => toast(`Couldn't sign in: ${errorText(err)}`, 'error'),
    );
  });
  $('pro-signout-btn').addEventListener('click', () => {
    void signOut().then(() => toast('Signed out. Pro is off on this device until you sign in again.'));
  });
  onAccountChange(() => {
    if (proState().code) void recheckForAccount();
    void recheckGift().then((r) => {
      if (r === 'revoked') toast('Your Pro gift was taken back, so Pro is off.', 'error', 9000);
    });
    const waiting = sessionStorage.getItem(PENDING_GIFT_KEY);
    if (waiting && accountNow()) void tryCode(formatGift(waiting));
    nameFromAccount();
    applyName();
    renderOwner();
    if (proSheet.open) renderAccount();
    renderProfile();
  });
  const doSignIn = (): void => {
    sessionStorage.setItem(FRESH_KEY, '1');
    void signIn().then(
      (me) => {
        if (me) toast(`Signed in as ${me.email ?? me.name ?? 'you'}.`, 'ok');
      },
      (err) => toast(`Couldn't sign in: ${errorText(err)}`, 'error'),
    );
  };
  const doSignOut = (): void => {
    void signOut().then(() => toast(proState().code ? 'Signed out. Pro is off on this device until you sign in again.' : 'Signed out.'));
  };
  $('lobby-signin-btn').addEventListener('click', doSignIn);
  $('lobby-signout-btn').addEventListener('click', doSignOut);
  $('profile-signin-btn').addEventListener('click', doSignIn);
  $('profile-signout-btn').addEventListener('click', () => {
    setProfileOpen(false);
    doSignOut();
  });
  $('profile-pro-btn').addEventListener('click', () => {
    setProfileOpen(false);
    openProSheet();
  });
  $('profile-btn').addEventListener('click', () => setProfileOpen($<HTMLElement>('profile-pop').hidden === true));
  document.addEventListener('pointerdown', (e) => {
    if ($('profile-pop').hidden) return;
    if ((e.target as Element | null)?.closest('.profile-wrap')) return;
    setProfileOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('profile-pop').hidden) setProfileOpen(false);
  });
  renderProfile();
  if (accountsOn()) {
    const wake = (): void => void account().catch(() => proState().code && toast("Couldn't reach Google sign-in. Pro codes wait until you are back online.", 'error'));
    // Someone reading the front page who never signed in here does not need Google's sign-in code yet
    const page = document.documentElement;
    const known = async (): Promise<boolean> => (indexedDB.databases ? (await indexedDB.databases()).some((d) => d.name === 'firebaseLocalStorageDb') : true);
    if (!page.classList.contains('landing-on')) wake();
    else
      void known().catch(() => true).then((was) => {
        if (was || !page.classList.contains('landing-on')) return wake();
        const left = new MutationObserver(() => {
          if (page.classList.contains('landing-on')) return;
          left.disconnect();
          wake();
        });
        left.observe(page, { attributes: true, attributeFilter: ['class'] });
      });
  }
  onProChange(() => {
    myProActive = proState().active;
    publishProfileNow();
    updateRoomPro(true);
    renderProUi();
    renderProfile();
    if (proSheet.open) renderProSheet();
  });
  // A code with a number of days runs out on its own.
  window.setInterval(() => {
    if (proState().active === myProActive) return;
    myProActive = !myProActive;
    publishProfileNow();
    updateRoomPro(true);
    renderProUi();
    if (!myProActive) toast('Your Pro code has run out.', 'info', 9000);
  }, 60000);
  updateRoomPro(true);
  renderProUi();

  // A #pro=CODE link fills the code in and checks it. The code leaves the address bar right away.
  const params = new URLSearchParams(location.hash.slice(1));
  const linkCode = params.get('pro');
  if (linkCode) {
    params.delete('pro');
    const rest = params.toString();
    history.replaceState(null, '', rest ? `#${rest}` : location.pathname + location.search);
    openProSheet();
    const body = normalizeCode(linkCode);
    proInput.value = body ? formatCode(body) : linkCode.slice(0, 30);
    void tryCode(linkCode);
  } else if (proState().code && !accountsOn()) {
    // With sign-in on, the account check above rechecks the code once the session is restored.
    void recheckForAccount();
  }
}

// ---------- Seats ----------
let seatKey = '';
function loadSeat(roomId: string): { joined: number; seated: boolean } {
  seatKey = `opi-seat-${roomId}`;
  try {
    const s = JSON.parse(sessionStorage.getItem(seatKey) ?? 'null') as { joined?: unknown; seated?: unknown } | null;
    if (s && typeof s.joined === 'number' && typeof s.seated === 'boolean') return { joined: s.joined, seated: s.seated };
  } catch {
    // A fresh seat below.
  }
  // Whoever made the room has the first seat.
  const fresh = { joined: Date.now(), seated: !!sessionStorage.getItem(`wp-created-${roomId}`) };
  saveSeat(fresh);
  return fresh;
}

function saveSeat(s = seat): void {
  try {
    sessionStorage.setItem(seatKey, JSON.stringify(s));
  } catch {
    // Not saved; a reload asks for a seat again.
  }
}

/** Someone new showed up while this device waits for a seat: look again a little later. */
function nudgeSeatCheck(): void {
  if (seat.seated || !seatStarted) return;
  const now = Date.now();
  const at = Math.min(seatStarted + SEAT_MAX_MS, Math.max(seatStarted + SEAT_WAIT_MS, now + 3000));
  if (seatTimer !== null) clearTimeout(seatTimer);
  seatTimer = window.setTimeout(checkSeat, Math.max(0, at - now));
}

/**
 * A newcomer takes a seat if the room has space, or is turned away. People who already have a
 * seat never lose it, even when the person with Pro leaves. Everyone sees the same join times,
 * so two people arriving together agree on who came first.
 */
function checkSeat(): void {
  seatTimer = null;
  if (!party?.selfId || seat.seated || kicked) return;
  const others = [...party.online()].filter((id) => id !== party.selfId && party.profiles.get(id));
  if (!others.length && Date.now() - seatStarted < SEAT_MAX_MS) {
    // Invited, but nobody showed up yet: wait a little longer before taking a seat.
    seatTimer = window.setTimeout(checkSeat, 2000);
    return;
  }
  const limit = roomProOn ? PRO_SEATS : FREE_SEATS;
  let ahead = 0;
  for (const id of others) {
    const p = party.profiles.get(id);
    if (!p || p.away) continue;
    const joined = p.joined ?? 0;
    if (p.seated !== false || joined < seat.joined || (joined === seat.joined && id < party.selfId)) ahead++;
  }
  if (ahead >= limit) {
    void turnedAway();
    return;
  }
  seat.seated = true;
  saveSeat();
  publishProfileNow();
}

async function turnedAway(): Promise<void> {
  if (kicked) return;
  kicked = true;
  scribe?.end();
  faceWatch?.stop();
  faceWatch = null;
  turnedAwayNow = true;
  const free = !roomProOn;
  publishProfileNow(); // tells the others why this person leaves
  await new Promise((resolve) => window.setTimeout(resolve, 700));
  stopShare();
  localStream?.getTracks().forEach((t) => t.stop());
  await stopRecording().catch(() => undefined);
  await party?.leave().catch(() => undefined);
  await stopDownload().catch(() => undefined);
  if (!keepMovies()) await deleteSavedMovies().catch(() => undefined);
  useVideo();
  clearPlayer();
  try {
    sessionStorage.removeItem(seatKey);
  } catch {
    // Nothing saved.
  }
  app.hidden = true;
  lobby.hidden = false;
  lobbyForm.hidden = true;
  $('lobby-title').textContent = 'This room is full';
  $('lobby-lead').textContent = free
    ? `Free rooms fit ${FREE_SEATS} people. If anyone in the room has Pro, or you do, it fits ${PRO_SEATS}.`
    : `It already has ${PRO_SEATS} people, the most a room fits.`;
  $('retry-btn').hidden = false;
  $('new-room-link').hidden = false;
}

// ---------- Sleep timer and privacy guard ----------
function sleepMinutes(): number {
  const m = Number(sleepSelect.value);
  return Number.isFinite(m) && m > 0 ? m : 0;
}

function faceWanted(): boolean {
  if (teleporter?.fog && party?.selfId && !kicked) return true; // Fog mirror: breath fogs out from your mouth
  return roomProOn && !!party?.selfId && !kicked && !shieldUp && (sleepMinutes() > 0 || guardCheck.checked);
}

/** Starts or stops looking at the camera to match the settings, the camera and Pro. */
async function syncFaceWatch(): Promise<void> {
  // The sleep timer follows the setting; a new limit starts the count again.
  const minutes = roomProOn ? sleepMinutes() : 0;
  if (!minutes) sleepWatch = null;
  else if (!sleepWatch || sleepWatch.limitMs !== minutes * 60000) sleepWatch = new SleepWatch(minutes * 60000);
  const track = faceWanted() ? liveCamTrack() : null;
  if (faceWatch && faceWatch.track !== track) {
    faceWatch.stop();
    faceWatch = null;
  }
  if (!track || fakeFaces) {
    faceState = fakeFaces && faceWanted() ? 'watching' : 'off';
    renderFaceHint();
    return;
  }
  if (faceWatch) return;
  faceWatch = new FaceWatcher(track, onFaceReading, onFaceState);
  await faceWatch.start();
}

function onFaceState(state: WatchState, why?: string): void {
  faceState = state;
  faceProblem = why ?? '';
  if (state === 'failed') {
    faceWatch = null;
    toast(`The sleep timer and privacy guard couldn't start: ${faceProblem}`, 'error', 9000);
  }
  renderFaceHint();
}

let hintAt = 0;
function onFaceReading(r: FaceReading): void {
  lastReading = r;
  const fog = teleporter?.fog;
  if (fog) fog.mouth = r.mouth ? { x: 1 - r.mouth.x, y: r.mouth.y } : null;
  if (!roomProOn || shieldUp || kicked) return;
  if (guardCheck.checked && guardWatch.update(r)) {
    if (guardMode.value === 'warn') {
      // Warn only: nothing turns off, a note says someone is in view.
      toast('Someone walked into your camera view. Your camera is still on.', 'info', 6000);
      return;
    }
    raiseShield();
    return;
  }
  const event = sleepWatch?.update(r) ?? null;
  if (event === 'asleep') startLeaveCountdown('You seem to be asleep.', true);
  else if (event === 'awake' && countdownKind === 'sleep') {
    cancelCountdown();
    toast('Welcome back. The sleep timer starts again.', 'ok');
  }
  if (Date.now() - hintAt > 1000) renderFaceHint();
}

function renderFaceHint(): void {
  hintAt = Date.now();
  let text = 'Runs on this device only. Nothing is recorded.';
  if (roomProOn && (sleepMinutes() > 0 || guardCheck.checked)) {
    if (!camOn && !fakeFaces) text = 'Turn your camera on for these to work.';
    else if (faceState === 'loading') text = 'Loading the face model. The first time takes a moment…';
    else if (faceState === 'failed') text = `Couldn't start: ${faceProblem}`;
    else if (faceState === 'watching') {
      const r = lastReading;
      if (!r || r.faces === 0) text = 'Watching. No face in view right now.';
      else if (sleepWatch && r.eyesClosed)
        text = `Watching. Eyes closed for ${formatDuration(sleepWatch.closedFor / 1000)} of ${sleepMinutes()} min.`;
      else text = 'Watching. Eyes open.';
    }
  }
  faceHint.textContent = text;
}

/** Someone walked in: camera and mic off, sound off, the screen blurred under a card. */
function raiseShield(): void {
  if (shieldUp) return;
  shieldUp = true;
  if (pipWindow) pipWindow.close();
  document.body.classList.add('shielded');
  $('shield').hidden = false;
  applyVolume();
  refreshCallAudio();
  if (micOn) {
    micOn = false;
    setTrackEnabled(localStream, 'audio', false);
    renderControls();
    renderTiles();
    publishProfileNow();
  }
  shieldCameraOff();
  $('shield-btn').focus();
}

/** Turns the camera off for the guard, waiting out a camera switch already under way. */
function shieldCameraOff(): void {
  if (!shieldUp) return;
  if (camBusy) window.setTimeout(shieldCameraOff, 300);
  else if (camOn) void setCamera(false);
}

function lowerShield(): void {
  if (!shieldUp) return;
  shieldUp = false;
  guardWatch.reset();
  document.body.classList.remove('shielded');
  $('shield').hidden = true;
  applyVolume();
  refreshCallAudio();
  toast('Your camera and mic stay off until you turn them on.', 'info', 7000);
  void syncFaceWatch();
}

/** Call sound: everyone but you plays, except people you muted for yourself and while the privacy guard hides the screen. */
function refreshCallAudio(): void {
  for (const [id, t] of tiles) t.video.muted = id === party?.selfId || shieldUp || mutedForMe.has(id);
  for (const [id, s] of screenTiles) {
    const stream = s.video.srcObject as MediaStream | null;
    s.video.muted = id === party?.selfId || shieldUp || mutedForMe.has(id) || (!!stream && mutedShares.has(shareId([id, stream])));
  }
}

$('shield-btn').addEventListener('click', lowerShield);
guardCheck.addEventListener('change', () => {
  if (!lockedSwitch(guardCheck, 'The privacy guard is part of Pro.')) return;
  localStorage.setItem('opi-guard', guardCheck.checked ? 'on' : 'off');
  guardWatch.reset();
  void syncFaceWatch();
  if (guardCheck.checked && !camOn) toast('The privacy guard works while your camera is on.');
});
sleepSelect.addEventListener('change', () => {
  if (!roomProOn && sleepSelect.value !== 'off') {
    sleepSelect.value = 'off';
    openProSheet('The sleep timer is part of Pro.');
    return;
  }
  localStorage.setItem('opi-sleep', sleepSelect.value);
  void syncFaceWatch();
  const m = sleepMinutes();
  if (m) toast(camOn ? `You'll leave if your eyes stay closed for ${m} minutes.` : 'The sleep timer works while your camera is on.', camOn ? 'ok' : 'info');
});
if (fakeFaces) {
  // Only on a device where localStorage opi-test is "faces". It acts on this device alone.
  (window as unknown as { opiFaceReading?: (r: FaceReading) => void }).opiFaceReading = onFaceReading;
}

// ---------- Captain layout lock, layout when the movie starts, mute for me, mute everyone ----------
function validLayout(value: unknown): Layout | null {
  return typeof value === 'string' && (LAYOUTS as readonly string[]).includes(value) ? (value as Layout) : null;
}

function layoutName(layout: Layout): string {
  const opt = layoutSelect.querySelector<HTMLOptionElement>(`option[value="${layout}"]`);
  return opt?.dataset.label ?? opt?.textContent ?? layout;
}

/** The captain's locked layout while it applies to you: Pro is on, you aren't the captain, and the captain is here. */
function lockedLayout(): Layout | null {
  if (!party?.selfId || !roomProOn || party.isHost()) return null;
  const hostId = party.host.get();
  if (!hostId || !party.online().has(hostId)) return null;
  return validLayout(party.layoutLock.get());
}

/** While the captain has the layout locked, the lock follows the captain's own layout. */
function syncLockToMe(): void {
  if (!party?.selfId || !roomProOn || !party.isHost()) return;
  const lock = validLayout(party.layoutLock.get());
  const mine = validLayout(layoutPick());
  if (lock && mine && lock !== mine) party.layoutLock.set(mine).catch((e) => toast(errorText(e), 'error'));
}

let lockSeen: Layout | null = null;
function onLayoutLock(): void {
  const lock = validLayout(party.layoutLock.get());
  lockCheck.checked = roomProOn && !!lock;
  const applies = lockedLayout();
  if (applies && applies !== lockSeen)
    toast(lockSeen ? `The captain switched everyone to ${layoutName(applies)}.` : `The captain set everyone's layout to ${layoutName(applies)}.`);
  else if (!applies && lockSeen) toast('You can pick your own layout again.');
  lockSeen = applies;
  applyLayout();
}

/** Your "When the movie starts" choice, once per movie, the first time it plays on this device. */
let switchedFor: string | null = null;
function switchOnPlay(): void {
  const m = party?.selfId ? party.movie.get() : null;
  if (!m || switchedFor === m.id) return;
  switchedFor = m.id;
  const target = validLayout(onPlaySelect.value);
  if (!target || (!roomProOn && target !== 'big') || app.dataset.layout === target) return;
  wantedLayout = target;
  applyLayout();
  syncLockToMe();
  if (app.dataset.layout === target) toast(`The movie started, so you're on ${layoutName(target)}. Change it in the layout menu.`);
}

function renderCaptainTools(host: boolean): void {
  captainSettings.hidden = !host;
  everyoneAddsCheck.checked = party.everyoneAdds.get() !== false;
  pauseTroubleCheck.checked = party.pauseForTrouble.get() !== false;
  renderMuteAll();
  if (lockSeen !== lockedLayout()) onLayoutLock();
  else applyLayout();
}

/** Mute everyone shows for the captain while anyone else has their mic on. */
function renderMuteAll(): void {
  const host = !!party?.selfId && party.isHost();
  muteAllBtn.hidden = !host || ![...party.online()].some((id) => id !== party.selfId && party.profiles.get(id)?.mic);
}

/** How loud each person is for you alone, 0 to 1. Kept on this device. */
const voices: Record<string, number> = (() => {
  try {
    return (JSON.parse(localStorage.getItem('opi-voices') ?? '{}') as Record<string, number>) ?? {};
  } catch {
    return {};
  }
})();
const voiceOf = (id: string): number => (typeof voices[id] === 'number' ? Math.max(0, Math.min(1, voices[id])) : 1);
/** iPhones and iPads ignore a page's volume, so they get no slider. */
const canSetVoice = (() => {
  const v = document.createElement('video');
  v.volume = 0.5;
  return v.volume === 0.5;
})();
function voiceLine(userId: string): HTMLElement {
  const line = document.createElement('label');
  line.className = 'voice-line';
  const text = document.createElement('span');
  const range = document.createElement('input');
  range.type = 'range';
  range.min = '0';
  range.max = '100';
  range.step = '5';
  range.value = String(Math.round(voiceOf(userId) * 100));
  range.setAttribute('aria-label', `How loud ${nameOf(userId)} is for you`);
  const show = () => {
    text.textContent = `Their volume ${range.value}%`;
    range.style.setProperty('--at', `${range.value}%`);
  };
  show();
  range.addEventListener('input', () => {
    show();
    const level = Number(range.value) / 100;
    delete voices[userId]; // the newest go last, so the oldest are dropped first
    if (level < 1) voices[userId] = level;
    const t = tiles.get(userId);
    if (t) t.video.volume = level;
  });
  range.addEventListener('change', () => {
    const keep = Object.entries(voices).slice(-40);
    localStorage.setItem('opi-voices', JSON.stringify(Object.fromEntries(keep)));
  });
  line.append(text, range);
  return line;
}

/** "Mute for me": only you stop hearing them, and they aren't told. */
function addHushButton(userId: string, sub: HTMLElement): void {
  let actions = sub.querySelector<HTMLElement>('.tile-actions');
  if (!actions) {
    actions = document.createElement('div');
    actions.className = 'tile-actions';
    sub.append(actions);
  }
  const quiet = mutedForMe.has(userId);
  const who = nameOf(userId);
  const b = document.createElement('button');
  b.className = `make-host hush${quiet ? ' on' : ''}`;
  b.type = 'button';
  b.textContent = quiet ? 'Unmute for me' : 'Mute for me';
  b.dataset.icon = quiet ? 'speakerOff' : 'speaker';
  b.title = quiet ? `Hear ${who} again` : `Stop hearing ${who}. Only for you, and they aren't told.`;
  b.setAttribute('aria-pressed', String(quiet));
  b.addEventListener('click', () => {
    if (quiet) mutedForMe.delete(userId);
    else mutedForMe.add(userId);
    renderTiles();
    toast(quiet ? `You can hear ${who} again.` : `You won't hear ${who}. Only for you.`);
  });
  actions.prepend(b);
}

lockCheck.addEventListener('change', () => {
  if (!lockedSwitch(lockCheck, 'Locking the layout for everyone is part of Pro.')) return;
  if (!party?.selfId || !party.isHost()) return;
  const next = lockCheck.checked ? validLayout(layoutPick()) : null;
  party.layoutLock
    .set(next)
    .then(() =>
      toast(next ? `Everyone sees ${layoutName(next)} now and follows you when you change it.` : 'Everyone can pick their own layout again.', 'ok'),
    )
    .catch((e) => toast(errorText(e), 'error'));
});
onPlaySelect.addEventListener('change', () => {
  if (!roomProOn && onPlaySelect.value !== 'off' && onPlaySelect.value !== 'big') {
    onPlaySelect.value = 'off';
    openProSheet('Switching the layout when the movie starts is part of Pro.');
    return;
  }
  localStorage.setItem('opi-onplay', onPlaySelect.value);
});
muteAllBtn.addEventListener('click', () => {
  if (!party?.selfId || !party.isHost()) return;
  const peers = [...party.online()]
    .filter((id) => id !== party.selfId && party.profiles.get(id)?.mic)
    .flatMap((id) => party.peerIdsOf(id));
  if (!peers.length) return toast('Nobody has their mic on.');
  party.hostCmd
    .send({ type: 'mute' }, { target: peers })
    .then(() => toast("Muted everyone's mic. They can turn it back on.", 'ok'))
    .catch((e) => toast(errorText(e), 'error'));
});

// ---------- Invite with a QR code ----------
const inviteSheet = $<HTMLDialogElement>('invite-sheet');
const inviteLink = $<HTMLInputElement>('invite-link');
const inviteStatus = $('invite-status');

/** The room link as a QR code: dark squares on white, which every phone camera reads. Only numbers go into the SVG. */
function qrSvg(text: string): string {
  const { data } = encode(text, { ecc: 'M', border: 2 });
  const size = data.length;
  let path = '';
  data.forEach((row, y) =>
    row.forEach((on, x) => {
      if (on) path += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="QR code of the room link" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#02040a"/></svg>`;
}

async function copyInvite(): Promise<void> {
  try {
    await navigator.clipboard.writeText(inviteLink.value);
    inviteStatus.textContent = 'Copied. Paste it in a chat with your friends.';
  } catch {
    inviteLink.focus();
    inviteLink.select();
    inviteStatus.textContent = 'Selected. Press Ctrl+C (Cmd+C on a Mac) to copy it.';
  }
}

function openInvite(): void {
  inviteLink.value = location.href;
  $('invite-qr').innerHTML = qrSvg(location.href);
  $('invite-share').hidden = typeof navigator.share !== 'function';
  inviteStatus.textContent = '';
  if (!inviteWhen.value) inviteWhen.value = nextHourLocal();
  refreshInviteLinks();
  inviteSheet.showModal();
  void copyInvite();
}

// ---------- Send the invite: chat apps, email and a calendar event ----------
const INVITE_TEXT = 'Join my watch party on OnePieceIt';
const inviteWhen = $<HTMLInputElement>('invite-when');

/** The watch party as planned in the invite sheet: two hours long. */
function invitePlan(): PartyPlan {
  const start = new Date(inviteWhen.value || nextHourLocal()).getTime();
  return { id: roomFromHash() ?? '', title: inviteTitle(), at: Number.isNaN(start) ? new Date(nextHourLocal()).getTime() : start, mins: 120 };
}

function inviteTitle(): string {
  const room = roomTitle(roomFromHash() ?? '');
  return room ? `Watch party: ${room}` : 'Watch party on OnePieceIt';
}

function refreshInviteLinks(): void {
  const link = inviteLink.value;
  $<HTMLAnchorElement>('invite-whatsapp').href = `https://wa.me/?text=${encodeURIComponent(`${INVITE_TEXT}: ${link}`)}`;
  $<HTMLAnchorElement>('invite-email').href =
    `mailto:?subject=${encodeURIComponent(inviteTitle())}&body=${encodeURIComponent(`${INVITE_TEXT}.\n\n${link}`)}`;
  $<HTMLAnchorElement>('invite-gcal').href = googleCalendar(invitePlan(), link, INVITE_TEXT);
}

inviteWhen.addEventListener('input', refreshInviteLinks);
$('invite-ics').addEventListener('click', () => downloadIcs(invitePlan(), inviteLink.value, INVITE_TEXT));

$('invite-btn').addEventListener('click', openInvite);
$('people-invite-btn').addEventListener('click', openInvite);
$('invite-copy').addEventListener('click', () => void copyInvite());
$('invite-share').addEventListener('click', () => {
  navigator.share({ title: 'OnePieceIt', text: 'Join my watch party on OnePieceIt', url: inviteLink.value }).catch(() => undefined);
});
inviteLink.addEventListener('focus', () => inviteLink.select());

const plans = startSchedule({
  isRoomId,
  inviteText: INVITE_TEXT,
  newRoom: (name) => {
    const id = (name && namedRoomId(name)) || newRoomId();
    localStorage.setItem(`wp-made-${id}`, '1'); // whoever plans it is captain when they open it
    return id;
  },
});

// ---------- Recent rooms on the start page ----------
interface RecentRoom {
  id: string;
  at: number;
  movie?: string;
  people?: string[];
  /** The room's name when last seen. */
  name?: string;
  /** Pinned rooms stay at the top and never expire. */
  pinned?: boolean;
}
const RECENT_KEY = 'opi-recent';
const RECENT_KEEP = 6;
const RECENT_DAYS = 14;

function loadRecent(): RecentRoom[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    if (!Array.isArray(list)) return [];
    const since = Date.now() - RECENT_DAYS * 86_400_000;
    return list
      .filter(
        (r): r is RecentRoom =>
          !!r && typeof r.id === 'string' && isRoomId(r.id) && typeof r.at === 'number' && (r.pinned === true || r.at > since),
      )
      .sort((a, b) => Number(b.pinned === true) - Number(a.pinned === true));
  } catch {
    return [];
  }
}

function saveRecent(list: RecentRoom[]): void {
  try {
    const pinned = list.filter((r) => r.pinned);
    const rest = list.filter((r) => !r.pinned).slice(0, RECENT_KEEP);
    localStorage.setItem(RECENT_KEY, JSON.stringify([...pinned, ...rest]));
  } catch {
    // Storage full or blocked: the list is only a shortcut, so the room works without it.
  }
}

let recentAt = 0;
/** Remembers this room for the start page: who was here and the movie. At most every 5 seconds unless forced. */
function rememberRoom(force = false): void {
  if (!party?.selfId || kicked) return;
  if (!force && Date.now() - recentAt < 5000) return;
  recentAt = Date.now();
  const list = loadRecent();
  const before = list.find((r) => r.id === party.roomId);
  const here = [...party.online()]
    .filter((id) => id !== party.selfId)
    .map((id) => party.profiles.get(id)?.name ?? nameCache.get(id) ?? '')
    .filter(Boolean);
  const people = [...new Set([...here, ...(before?.people ?? [])])].slice(0, 4);
  const movie = party.movie.get()?.name ?? before?.movie;
  const pinned = before?.pinned === true ? { pinned: true } : {};
  saveRecent([{ id: party.roomId, at: Date.now(), movie, people, name: nameOfRoom(party.roomId, party.roomName.get()), ...pinned }, ...list.filter((r) => r.id !== party.roomId)]);
}

function toggleRoomPin(id: string): void {
  saveRecent(loadRecent().map((r) => (r.id === id ? { ...r, pinned: !r.pinned } : r)));
}

function forgetRoom(id: string): void {
  saveRecent(loadRecent().filter((r) => r.id !== id));
}

function timeAgo(at: number): string {
  const min = Math.round((Date.now() - at) / 60000);
  if (min < 2) return 'just now';
  if (min < 60) return `${min} minutes ago`;
  const hours = Math.round(min / 60);
  if (hours < 24) return hours === 1 ? 'an hour ago' : `${hours} hours ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

function listNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}

function renderRecent(): void {
  plans.renderPlans(!roomFromHash());
  const all = roomFromHash() ? [] : loadRecent();
  const pinnedRooms = all.filter((r) => r.pinned);
  const recentRooms = all.filter((r) => !r.pinned).slice(0, 4);
  $('recent').hidden = pinnedRooms.length + recentRooms.length === 0;
  $('pinned-head').hidden = pinnedRooms.length === 0;
  $('recent-head').hidden = recentRooms.length === 0;
  $('pinned-list').replaceChildren(...pinnedRooms.map(recentItem));
  $('recent-list').replaceChildren(...recentRooms.map(recentItem));
}
/** One room in the start page list: its name, then the movie, who was there and when. */
function recentItem(r: RecentRoom): HTMLLIElement {
      const people = Array.isArray(r.people) ? r.people.filter((p): p is string => typeof p === 'string') : [];
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.className = 'recent-room';
      a.href = `#room=${r.id}`;
      const title = document.createElement('span');
      title.className = 'recent-title';
      title.textContent = nameOfRoom(r.id, typeof r.name === 'string' ? r.name : null);
      const sub = document.createElement('span');
      sub.className = 'recent-sub';
      sub.textContent = [typeof r.movie === 'string' ? r.movie : '', people.length ? `last with ${listNames(people)}` : '', timeAgo(r.at)].filter(Boolean).join(' · ');
      a.append(title, sub);
      a.addEventListener('click', (e) => {
        e.preventDefault();
        location.hash = `room=${r.id}`;
        location.reload();
      });
      const forget = document.createElement('button');
      forget.type = 'button';
      forget.className = 'recent-forget';
      forget.dataset.icon = 'x';
      forget.title = 'Forget this room';
      forget.setAttribute('aria-label', `Forget: ${title.textContent}`);
      forget.addEventListener('click', () => {
        forgetRoom(r.id);
        renderRecent();
      });
      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'recent-pin' + (r.pinned ? ' on' : '');
      pin.dataset.icon = 'bookmark';
      pin.title = r.pinned ? 'Unpin' : 'Pin to the top';
      pin.setAttribute('aria-pressed', String(!!r.pinned));
      pin.setAttribute('aria-label', `${r.pinned ? 'Unpin' : 'Pin'}: ${title.textContent}`);
      pin.addEventListener('click', () => {
        toggleRoomPin(r.id);
        renderRecent();
      });
      li.classList.toggle('pinned', !!r.pinned);
      li.append(a, pin, forget);
      return li;
}
window.addEventListener('pagehide', () => rememberRoom(true));

// ---------- Keyboard shortcuts and push to talk ----------
const KEYS: ReadonlyArray<readonly [string, string]> = [
  ['K or Space', 'Play or pause'],
  ['← and →', 'Back or ahead 10 seconds'],
  ['M', 'Mic on or off'],
  ['Hold T', 'Talk while your mic is off'],
  ['V', 'Camera on or off'],
  ['H', 'Raise or lower your hand'],
  ['1 to 8', 'Send a reaction'],
  ['F', 'Full screen'],
  ['P', 'Pop out'],
  ['L', 'Next layout'],
  ['B', 'Mark a moment'],
  ['N', 'Notes'],
  ['Enter', 'Chat over the movie'],
  ['?', 'This list'],
];
$('keys-list').replaceChildren(
  ...KEYS.flatMap(([keys, what]) => {
    const dt = document.createElement('dt');
    dt.textContent = keys;
    const dd = document.createElement('dd');
    dd.textContent = what;
    return [dt, dd];
  }),
);

function openKeys(): void {
  $<HTMLDetailsElement>('settings').open = false;
  $<HTMLDialogElement>('keys-sheet').showModal();
}
$('keys-btn').addEventListener('click', openKeys);

/**
 * Browsers can't play some movie formats: AC3, E-AC3 and DTS sound (common in .mkv files) play as silence,
 * and some HEVC (x265) video shows no picture. Say so once per movie instead of failing silently.
 */
let formatsCheckedFor: string | null = null;

// ---------- When the movie is not playing for someone ----------
// Each person reports their own trouble in their profile. Everyone gets a note when it starts and when it
// clears, and the captain's browser pauses the room until it clears (unless the captain turned that off).
let myTrouble: { movie: string; why: Trouble } | null = null;
const PAUSE_TROUBLE_KEY = 'opi-pause-trouble';
let stuckSince = 0;
const STUCK_MS = 5000;

function setMyTrouble(why: Trouble | null): void {
  const id = player.dataset.movie ?? '';
  const next = why && id ? { movie: id, why } : null;
  if (next?.movie === myTrouble?.movie && next?.why === myTrouble?.why) return;
  myTrouble = next;
  publishProfileNow();
}

/** Stuck: the movie is loaded but this part has not arrived for a while, whether the room plays or waits. */
function watchMyPlayback(): void {
  const id = player.dataset.movie;
  if (!id || media !== player) {
    stuckSince = 0;
    if (myTrouble?.why === 'stuck') setMyTrouble(null);
    return;
  }
  if (myTrouble && myTrouble.movie !== id) myTrouble = null; // a new movie starts clean
  if (myTrouble && myTrouble.why !== 'stuck') return; // can't play at all: that stays until the movie changes
  const pb = party?.playback.get();
  const starved = player.readyState < HTMLMediaElement.HAVE_FUTURE_DATA || (!!pb?.playing && waiting);
  if (!starved) {
    stuckSince = 0;
    if (myTrouble) setMyTrouble(null);
    return;
  }
  if (!stuckSince) stuckSince = Date.now();
  if (Date.now() - stuckSince > STUCK_MS) setMyTrouble('stuck');
}

const TROUBLE_TEXT: Record<Trouble, string> = {
  format: "their browser can't play this movie's file",
  picture: "their browser can't show this movie's picture (often an HEVC file; MP4 with H.264 works everywhere)",
  sound: "no sound reaches them (the movie's sound format doesn't play in their browser)",
  stuck: "they're still getting this part of the movie",
};
/** When each person was last told about as still getting the movie, so a slow connection is not a stream of notes. */
const stuckToldAt = new Map<string, number>();
const troubleSeen = new Map<string, Trouble>();
/** The pause this browser made for someone's trouble, so it can play again once everyone is fine. */
let troublePause: { seq: number; clearSince: number } | null = null;

function roomTrouble(m: { id: string }): string[] {
  return [...party.online()]
    .filter((id) => id !== party.selfId && !party.isWaiting(id))
    .filter((id) => party.profiles.get(id)?.trouble?.movie === m.id);
}

function watchRoomTrouble(): void {
  if (!party?.selfId) return;
  const m = party.movie.get();
  // Notes for everyone, once when it starts and once when it clears.
  const now = new Map<string, Trouble>();
  if (m) for (const id of roomTrouble(m)) now.set(id, party.profiles.get(id)!.trouble!.why);
  for (const [id, why] of now) {
    if (troubleSeen.get(id) === why) continue;
    troubleSeen.set(id, why);
    if (why === 'stuck') {
      if (Date.now() - (stuckToldAt.get(id) ?? 0) < 60_000) continue;
      stuckToldAt.set(id, Date.now());
    }
    toast(`The movie isn't playing for ${nameOf(id)}: ${TROUBLE_TEXT[why]}.`, why === 'stuck' ? 'info' : 'error', why === 'stuck' ? 6000 : 12000);
  }
  for (const id of [...troubleSeen.keys()]) {
    if (now.has(id)) continue;
    const was = troubleSeen.get(id);
    troubleSeen.delete(id);
    if (was !== 'stuck' && party.online().has(id)) toast(`The movie is playing for ${nameOf(id)} again.`, 'ok');
  }

  // A captain who turned pausing off before keeps it off in this room too.
  if (party.isHost() && localStorage.getItem(PAUSE_TROUBLE_KEY) === 'off' && party.pauseForTrouble.get() !== false) {
    party.pauseForTrouble.set(false).catch(() => undefined);
  }
  // The captain's browser pauses for them, and plays again once everyone is fine for a moment.
  if (!party.isHost() || !m || !player.dataset.movie || media !== player) return;
  const pb = party.playback.get();
  const blocking = [...now.values()].some((why) => why !== 'sound');
  if (party.pauseForTrouble.get() !== false && blocking && pb?.playing && !media.paused) {
    expectOwn('pause', 1500);
    media.pause();
    publishPlayback();
    troublePause = { seq: party.playback.get()?.seq ?? 0, clearSince: 0 };
    const who = [...now.keys()].map(nameOf).join(', ');
    toast(`Paused until the movie plays for ${who}. Turn this off in the captain's settings.`, 'info', 8000);
    return;
  }
  if (!troublePause) return;
  // Someone pressed play or pause since: their choice wins.
  if (pb && pb.seq !== troublePause.seq) {
    troublePause = null;
    return;
  }
  if (blocking || party.pauseForTrouble.get() === false) {
    troublePause.clearSince = 0;
    return;
  }
  if (!troublePause.clearSince) troublePause.clearSince = Date.now();
  if (Date.now() - troublePause.clearSince < 2500) return;
  troublePause = null;
  expectOwn('play', 3000);
  media.play().then(() => publishPlayback(), () => undefined);
}
function checkFormats(): void {
  const id = player.dataset.movie ?? '';
  if (!id || formatsCheckedFor === id) return;
  formatsCheckedFor = id;
  const startedAt = player.currentTime;
  window.setTimeout(() => {
    if (player.dataset.movie !== id || player.paused || player.currentTime < startedAt + 1.5) {
      formatsCheckedFor = null; // not enough played yet; check again next time it plays
      return;
    }
    const noPicture = player.videoWidth === 0 && !isSong(party?.movie.get() ?? null); // a song has none to show
    const decoded = (player as HTMLVideoElement & { webkitAudioDecodedByteCount?: number }).webkitAudioDecodedByteCount;
    const noSound = typeof decoded === 'number' && decoded === 0;
    if (noPicture || noSound) setMyTrouble(noPicture ? 'picture' : 'sound');
    if (noPicture && noSound) toast("This browser can't play this movie's picture or sound format. Convert it to MP4 (H.264 video, AAC sound), or pick another copy.", 'error', 15000);
    else if (noPicture) toast("This browser can't show this movie's picture format (often HEVC or x265). Convert it to MP4 with H.264 video, or pick another copy.", 'error', 15000);
    else if (noSound) toast("No sound is coming out of this movie. If it should have sound, its sound format (often AC3 or DTS in .mkv files) doesn't play in browsers. Convert the sound to AAC, or pick another copy.", 'error', 15000);
  }, 3500);
}

/** Whether you may play, pause and seek right now (no message, unlike canSteer). */
function mayControl(): boolean {
  return !!party?.selfId && !!party.movie.get() && party.canControl();
}

// ---------- The bar on the movie: play, time, seek, sound, full screen ----------
const mc = $('movie-controls');
const mcPlay = $<HTMLButtonElement>('mc-play');
const mcSeek = $<HTMLInputElement>('mc-seek');
const mcTime = $('mc-time');
const mcDur = $('mc-dur');
const mcPre = $('mc-pre');
const mcMute = $<HTMLButtonElement>('mc-mute');
const mcVol = $<HTMLInputElement>('mc-vol');
let mcSeeking = false;
let mcHideAt = 0;

function clockText(s: number): string {
  if (!Number.isFinite(s) || s < 0) return '0:00';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(Math.floor(s % 60)).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/**
 * The chip on the movie bar: how much of the movie is on this device ("45% here") for movies sent ahead,
 * or how much the web has loaded ("30% loaded") for YouTube and web links, which play straight from the web.
 * Hidden once it's all there.
 */
function renderPreload(dur: number): void {
  const m = party.movie.get();
  let text = '';
  let title = '';
  if (m && (!m.kind || m.kind === 'file')) {
    const sending = !!localSource && localSourceId === m.id;
    if (!sending && store && store.meta.id === m.id && !store.complete) {
      text = `${Math.floor(store.fraction * 100)}% here`;
      title = 'How much of the movie is saved on this device. It keeps filling while you watch.';
    }
  } else if (m && Number.isFinite(dur) && dur > 0) {
    let loaded = 0;
    if (yt && media === yt) loaded = yt.loadedFraction;
    else if (player.buffered.length) loaded = player.buffered.end(player.buffered.length - 1) / dur;
    if (loaded < 0.995) {
      text = `${Math.floor(loaded * 100)}% loaded`;
      title = m.kind === 'youtube' ? "YouTube loads as you watch. It can't be saved ahead: YouTube doesn't allow it." : 'Loaded from the web so far. Web links load as you watch.';
    }
  }
  mcPre.textContent = text;
  mcPre.title = title;
  mcPre.hidden = !text;
}

function renderMovieControls(): void {
  const has = !!party?.selfId && !!party.movie.get() && (!!player.dataset.movie || !!yt);
  mc.hidden = !has;
  if (!has) return;
  const control = mayControl();
  const dur = media.duration;
  mcPlay.dataset.icon = media.paused ? 'play' : 'pause';
  mcPlay.setAttribute('aria-label', media.paused ? 'Play' : 'Pause');
  mcPlay.disabled = !control;
  mcPlay.title = control ? (media.paused ? 'Play (Space)' : 'Pause (Space)') : 'The captain controls play and pause';
  mcSeek.disabled = !control || !Number.isFinite(dur);
  if (Number.isFinite(dur) && dur > 0) {
    mcSeek.max = String(dur);
    if (!mcSeeking) mcSeek.value = String(media.currentTime);
    // How much of the movie is ready on this device, drawn behind the seek bar.
    let ready = 0;
    if (yt && media === yt) ready = yt.loadedFraction * dur;
    else if (media === player && player.buffered.length) {
      for (let i = 0; i < player.buffered.length; i++) {
        if (player.buffered.start(i) <= media.currentTime + 1) ready = Math.max(ready, player.buffered.end(i));
      }
    }
    mc.style.setProperty('--mc-played', `${(Number(mcSeek.value) / dur) * 100}%`);
    mc.style.setProperty('--mc-ready', `${(ready / dur) * 100}%`);
  }
  renderPreload(dur);
  mcTime.textContent = clockText(mcSeeking ? Number(mcSeek.value) : media.currentTime);
  mcDur.textContent = clockText(dur);
  const silent = media.muted || userVolume === 0;
  mcMute.dataset.icon = silent ? 'speakerOff' : 'speaker';
  mcMute.setAttribute('aria-label', silent ? 'Turn the sound on' : 'Mute the movie');
  if (document.activeElement !== mcVol) mcVol.value = String(media.muted ? 0 : userVolume);
  const show = media.paused || Date.now() < mcHideAt || mc.matches(':hover, :focus-within');
  mc.classList.toggle('show', show);
  stage.classList.toggle('mc-idle', !show);
  // While Spotify plays, the bar of the song file waiting behind it would only confuse
  stage.classList.toggle('on-spotify', vizShown() && onSpotify() && !!spotifyNow()?.playing);
}

function pokeMovieControls(): void {
  mcHideAt = Date.now() + 2600;
  renderMovieControls();
}
stage.addEventListener('pointermove', pokeMovieControls, { passive: true });
stage.addEventListener('pointerdown', pokeMovieControls, { passive: true });
mcPlay.addEventListener('click', () => {
  togglePlay();
  pokeMovieControls();
});
mcSeek.addEventListener('input', () => {
  mcSeeking = true;
  pokeMovieControls();
});
mcSeek.addEventListener('change', () => {
  mcSeeking = false;
  if (mayControl()) media.currentTime = Number(mcSeek.value);
  pokeMovieControls();
});
mcMute.addEventListener('click', () => {
  if (media.muted || userVolume === 0) {
    media.muted = false;
    if (userVolume === 0) {
      userVolume = 1;
      volume.value = '1';
      applyVolume();
    }
  } else media.muted = true;
  renderControls();
  pokeMovieControls();
});
mcVol.addEventListener('input', () => {
  userVolume = Number(mcVol.value);
  volume.value = mcVol.value;
  applyVolume();
  if (userVolume > 0 && media.muted) media.muted = false;
  renderControls();
  pokeMovieControls();
});
$('mc-full').addEventListener('click', () => toggleFullscreen());
window.setInterval(renderMovieControls, 250);

function canSteer(): boolean {
  if (!party?.selfId || !party.movie.get()) return false;
  if (party.canControl()) return true;
  toast('The captain controls play and pause right now.');
  return false;
}

function togglePlay(): void {
  if (!canSteer()) return;
  if (media.paused) media.play().catch(() => undefined);
  else media.pause();
}

function seekBy(seconds: number): void {
  if (!canSteer()) return;
  const end = Number.isFinite(media.duration) ? Math.max(0, media.duration - 0.5) : Infinity;
  media.currentTime = Math.min(end, Math.max(0, media.currentTime + seconds));
}

function nextLayout(): void {
  if (layoutSelect.disabled) {
    toast('The captain picked the layout for everyone.');
    return;
  }
  const allowed = LAYOUTS.filter((l) => roomProOn || FREE_LAYOUTS.includes(l));
  const next = allowed[(allowed.indexOf(layoutPick()) + 1) % allowed.length] ?? 'big';
  layoutSelect.value = next;
  layoutSelect.dispatchEvent(new Event('change'));
  toast(`Layout: ${layoutName(next)}`);
}

/** Hold T: the mic is on only while the key is down. */
function startTalk(): void {
  if (pttActive || micOn || !localStream?.getAudioTracks().length) return;
  pttActive = true;
  micOn = true;
  setTrackEnabled(localStream, 'audio', true);
  renderControls();
  renderTiles();
  publishProfileNow();
  micBtn.classList.add('ptt');
}

function stopTalk(): void {
  if (!pttActive) return;
  pttActive = false;
  micBtn.classList.remove('ptt');
  micOn = false;
  setTrackEnabled(localStream, 'audio', false);
  renderControls();
  renderTiles();
  publishProfileNow();
}

document.addEventListener('keydown', (e) => {
  if (app.hidden || kicked || shieldUp || e.ctrlKey || e.metaKey || e.altKey) return;
  if (document.querySelector('dialog[open]')) return;
  const target = e.target as HTMLElement | null;
  if (target?.closest?.('input, textarea, select, video, [contenteditable]:not([contenteditable="false"]), [role="separator"]')) return;
  const onControl = !!target?.closest?.('button, summary, a');
  let used = true;
  switch (e.key) {
    case ' ':
      if (onControl) used = false; // Space presses the focused button
      else togglePlay();
      break;
    case 'k':
    case 'K':
      togglePlay();
      break;
    case 'ArrowLeft':
      seekBy(-10);
      break;
    case 'ArrowRight':
      seekBy(10);
      break;
    case 'm':
    case 'M':
      if (!micBtn.disabled) micBtn.click();
      break;
    case 'v':
    case 'V':
      if (!camBtn.disabled) camBtn.click();
      break;
    case 'h':
    case 'H':
      handBtn.click();
      break;
    case 'f':
    case 'F':
      toggleFullscreen();
      break;
    case 'p':
    case 'P':
      popoutBtn.click();
      break;
    case 'l':
    case 'L':
      nextLayout();
      break;
    case 'b':
    case 'B':
      markMoment();
      break;
    case 'n':
    case 'N':
      if (!e.repeat) notes?.open(!notes.isOpen);
      break;
    case 't':
    case 'T':
      if (!e.repeat) startTalk();
      break;
    case 'g':
    case 'G':
      if (!e.repeat) void toggleFx();
      break;
    case '2':
      // Afterimage on or off; switching starts the loop over.
      if (!e.repeat) void setTrail(!teleporter?.trail);
      break;
    case '3':
      if (!e.repeat) void setFigure(!teleporter?.figure);
      break;
    case '?':
      openKeys();
      break;
    default: {
      const emoji = /^[1-8]$/.test(e.key) ? REACTIONS[Number(e.key) - 1] : undefined;
      if (emoji) sendReaction(emoji);
      else used = false;
    }
  }
  if (used) e.preventDefault();
});
document.addEventListener('keyup', (e) => {
  if (e.key === 't' || e.key === 'T') stopTalk();
});
window.addEventListener('blur', stopTalk);

// ---------- Ready check and the 3 2 1 countdown (Pro) ----------
// ---------- A vote on what to watch ----------
const voteCard = $('vote-card');
const voteSheet = $<HTMLDialogElement>('vote-sheet');
let voteTold = '';
let voteHidden = '';
let voteDrawn = '';
let voteLast: { vote: Vote; counts: number[] } | null = null;
/** Only a vote that looks right counts: it comes from someone else's browser. */
function openVote(): Vote | null {
  const v = party?.selfId ? party.vote.get() : null;
  if (!v || typeof v.id !== 'string' || typeof v.q !== 'string' || !Array.isArray(v.options)) return null;
  const options = v.options.filter((o): o is string => typeof o === 'string' && !!o.trim()).slice(0, 5).map((o) => o.slice(0, 80));
  return options.length >= 2 ? { id: v.id, by: String(v.by), q: v.q.slice(0, 100), options } : null;
}
function votesFor(v: Vote): string[][] {
  const picks: string[][] = v.options.map(() => []);
  for (const id of aboard()) {
    const said = id === party.selfId ? myVote : party.profiles.get(id)?.vote;
    if (typeof said !== 'string' || !said.startsWith(`${v.id}:`)) continue;
    const names = picks[Number(said.slice(v.id.length + 1))];
    if (id === party.selfId) names?.unshift('You');
    else names?.push(nameOf(id));
  }
  return picks;
}
function renderVote(): void {
  if (!party?.selfId) return;
  const v = openVote();
  if (!v) {
    // It was ended: say what won, from what this device last saw
    if (voteLast) {
      const top = Math.max(...voteLast.counts);
      const won = voteLast.vote.options.filter((_, i) => voteLast!.counts[i] === top);
      const total = voteLast.counts.reduce((a, b) => a + b, 0);
      systemMessage(!total ? `${voteLast.vote.q} Nobody voted.` : won.length > 1 ? `${voteLast.vote.q} A tie: ${won.join(' and ')}.` : `${voteLast.vote.q} ${won[0]} won with ${top} of ${total}.`);
      if (total) toast(won.length > 1 ? `A tie: ${won.join(' and ')}` : `${won[0]} won`, 'ok');
    }
    voteLast = null;
    voteDrawn = '';
    voteCard.hidden = true;
    return;
  }
  const picks = votesFor(v);
  voteLast = { vote: v, counts: picks.map((p) => p.length) };
  if (voteTold !== v.id) {
    voteTold = v.id;
    if (v.by !== party.selfId) systemMessage(`${nameOf(v.by)} started a vote: ${v.q}`);
  }
  voteCard.hidden = voteHidden === v.id;
  // Only when something in it changed: a button swapped out under a finger loses the tap
  const drawn = JSON.stringify([v, picks, myVote, aboard().size, party.isHost()]);
  if (drawn === voteDrawn) return;
  voteDrawn = drawn;
  $('vote-q').textContent = v.q;
  const total = picks.reduce((n, p) => n + p.length, 0);
  const held = voteCard.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.pick : undefined;
  $('vote-options').replaceChildren(
    ...v.options.map((o, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'vote-option';
      b.dataset.pick = String(i);
      b.style.setProperty('--share', `${total ? Math.round((picks[i].length / total) * 100) : 0}%`);
      b.setAttribute('aria-pressed', String(myVote === `${v.id}:${i}`));
      const name = document.createElement('span');
      name.textContent = o;
      const who = document.createElement('small');
      who.textContent = picks[i].length ? listNames(picks[i]) : '';
      const n = document.createElement('b');
      n.textContent = String(picks[i].length);
      b.append(name, n, who);
      b.addEventListener('click', () => {
        myVote = `${v.id}:${i}`;
        publishProfileNow();
        renderVote();
      });
      return b;
    }),
  );
  if (held !== undefined) voteCard.querySelector<HTMLElement>(`[data-pick="${held}"]`)?.focus();
  $('vote-left').textContent = `${total} of ${aboard().size} voted`;
  $('vote-end').hidden = v.by !== party.selfId && !party.isHost();
}
$('vote-btn').addEventListener('click', () => {
  const v = openVote();
  if (v) {
    voteHidden = ''; // one is open already: back on screen
    renderVote();
    return;
  }
  voteSheet.showModal();
  voteSheet.querySelector<HTMLInputElement>('[name=option]')?.focus();
});
$('vote-close').addEventListener('click', () => voteSheet.close());
$('vote-hide').addEventListener('click', () => {
  voteHidden = openVote()?.id ?? '';
  renderVote();
  toast('Hidden for you. It is under More, Vote.');
});
$('vote-end').addEventListener('click', () => party.vote.set(null).catch((e) => toast(errorText(e), 'error')));
$<HTMLFormElement>('vote-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target as HTMLFormElement;
  const data = new FormData(form);
  const options = [...new Set(data.getAll('option').map((o) => String(o).trim()).filter(Boolean))];
  const problem = $('vote-problem');
  problem.hidden = options.length >= 2;
  if (options.length < 2) return;
  const id = crypto.randomUUID().slice(0, 8);
  party.vote
    .set({ id, by: party.selfId, q: String(data.get('q')).trim() || 'What shall we watch?', options })
    .then(() => {
      voteSheet.close();
      form.reset();
    })
    .catch((err) => toast(errorText(err), 'error'));
});

const readyCard = $('ready-card');
const readyTitle = $('ready-title');
const readyCount = $('ready-count');
const readyBtn = $<HTMLButtonElement>('ready-btn');
const readyGoBtn = $<HTMLButtonElement>('ready-go-btn');
const readyCancelBtn = $<HTMLButtonElement>('ready-cancel-btn');
const readyCheckBtn = $<HTMLButtonElement>('ready-check-btn');
const countBig = $('count-big');
let countingFor: string | null = null;

/** The ready check in progress, while it applies: Pro is on and the captain who runs it is here. */
function activeCheck(): ReadyCheck | null {
  const check = party?.selfId ? party.readyCheck.get() : null;
  const hostId = party?.host.get();
  if (!check || typeof check.id !== 'string' || check.id.length > 40 || typeof check.go !== 'boolean') return null;
  if (!roomProOn || !hostId || !party.online().has(hostId)) return null;
  return check;
}

function renderReady(): void {
  if (!party?.selfId) return;
  const check = activeCheck();
  const host = party.isHost();
  readyCheckBtn.hidden = !host || !party.movie.get() || !media.paused || !!check;
  if (check?.go) runCountdown(check.id);
  readyCard.hidden = !check || check.go;
  if (!check || check.go) return;
  const people = [...party.online()];
  const isReady = (id: string) => (id === party.selfId ? readyFor : party.profiles.get(id)?.ready) === check.id;
  const waiting = people.filter((id) => !isReady(id));
  const meReady = readyFor === check.id;
  readyTitle.textContent = meReady ? "You're ready" : 'Ready to start?';
  readyCount.textContent = waiting.length
    ? `${people.length - waiting.length} of ${people.length} ready · waiting for ${listNames(waiting.map(nameOf))}`
    : 'Everyone is ready';
  readyBtn.hidden = meReady;
  readyGoBtn.hidden = !host;
  readyCancelBtn.hidden = !host;
  if (host && !waiting.length) startCountdown();
}

function startCountdown(): void {
  const check = activeCheck();
  if (!check || check.go || !party.isHost()) return;
  party.readyCheck.set({ id: check.id, go: true }).catch((e) => toast(errorText(e), 'error'));
}

/** 3, 2, 1 on every screen; when it ends the captain presses play for everyone. */
function runCountdown(id: string): void {
  if (countingFor === id) return;
  countingFor = id;
  let n = 3;
  const show = () => {
    countBig.textContent = String(n);
    countBig.hidden = false;
    countBig.classList.remove('tick');
    void countBig.offsetWidth; // restarts the pop for each number
    countBig.classList.add('tick');
  };
  show();
  const timer = window.setInterval(() => {
    n--;
    if (n > 0) {
      show();
      return;
    }
    window.clearInterval(timer);
    countBig.hidden = true;
    if (party.isHost()) {
      media.play().catch(() => undefined);
      party.readyCheck.set(null).catch(() => undefined);
    }
  }, 1000);
}

readyCheckBtn.addEventListener('click', () => {
  if (!requirePro('The ready check and the 3 2 1 countdown are part of Pro.')) return;
  if (!party.isHost() || !party.movie.get()) return;
  const id = Math.random().toString(36).slice(2, 10);
  readyFor = id; // the captain is ready by starting it
  publishProfileNow();
  party.readyCheck.set({ id, go: false }).catch((e) => toast(errorText(e), 'error'));
});
readyBtn.addEventListener('click', () => {
  const check = activeCheck();
  if (!check) return;
  readyFor = check.id;
  publishProfileNow();
  renderReady();
});
readyGoBtn.addEventListener('click', startCountdown);
readyCancelBtn.addEventListener('click', () => {
  if (party.isHost()) party.readyCheck.set(null).catch((e) => toast(errorText(e), 'error'));
});

// ---------- Moments and the reaction timeline ----------
const timeline = $('timeline');
const timelineHeat = $('timeline-heat');
const timelineTrack = $('timeline-track');
const timelineNow = $('timeline-now');
const MAX_MARKS = 20;
const HEAT_BARS = 60;
let marksKey = '';
let heat: number[] = [];
let heatFor: string | null = null;
let heatKey = '';
const seenMarks = new Set<string>();
const primedMarks = new Set<string>();

function cleanMarks(list: unknown): number[] {
  return Array.isArray(list) ? list.filter((t): t is number => typeof t === 'number' && Number.isFinite(t) && t >= 0).slice(-MAX_MARKS) : [];
}

/** Everyone's moments for the movie on now, in time order. */
function allMarks(): Array<{ t: number; who: string; self: boolean }> {
  const m = party.movie.get();
  if (!m) return [];
  const out: Array<{ t: number; who: string; self: boolean }> = [];
  for (const id of party.online()) {
    const self = id === party.selfId;
    const p = self ? null : party.profiles.get(id);
    const marks = self ? (myMarksFor === m.id ? myMarks : []) : p?.marksFor === m.id ? cleanMarks(p.marks) : [];
    for (const t of marks) out.push({ t, who: self ? 'You' : nameOf(id), self });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Says in the chat when someone marks a moment. Marks made before you saw them arrive quietly. */
function announceMarks(): void {
  const m = party?.selfId ? party.movie.get() : null;
  if (!m) return;
  for (const id of party.online()) {
    if (id === party.selfId) continue;
    const p = party.profiles.get(id);
    if (!p) continue;
    const first = !primedMarks.has(`${id}:${m.id}`);
    primedMarks.add(`${id}:${m.id}`);
    if (p.marksFor !== m.id) continue;
    for (const t of cleanMarks(p.marks)) {
      const key = `${id}:${m.id}:${t}`;
      if (seenMarks.has(key)) continue;
      seenMarks.add(key);
      if (!first) systemMessage(`★ ${nameOf(id)} marked a moment at ${formatDuration(t)}`);
    }
  }
}

function markMoment(): void {
  const m = party?.selfId ? party.movie.get() : null;
  const t = media.currentTime;
  if (!m || !Number.isFinite(t) || t <= 0) {
    toast('Start the movie, then mark a moment.');
    return;
  }
  if (myMarksFor !== m.id) {
    myMarks = [];
    myMarksFor = m.id;
  }
  const at = Math.round(t * 10) / 10;
  if (myMarks.some((x) => Math.abs(x - at) < 2)) {
    toast('You marked this moment already.');
    return;
  }
  myMarks = [...myMarks, at].slice(-MAX_MARKS);
  publishProfileNow();
  systemMessage(`★ You marked a moment at ${formatDuration(at)}`);
  renderMoments();
}

function jumpTo(t: number): void {
  if (!canSteer()) return;
  media.currentTime = Math.max(0, t - 3); // a few seconds early, to see it coming
}

/** Counts reactions against the movie time, on this device, for the timeline. */
function noteReactionTime(): void {
  const m = party?.selfId ? party.movie.get() : null;
  const t = media.currentTime;
  if (!m || !Number.isFinite(t) || t <= 0) return;
  if (heatFor !== m.id) {
    heat = [];
    heatFor = m.id;
  }
  heat.push(t);
  if (heat.length > 3000) heat = heat.slice(-3000);
  renderMoments();
}

function renderMoments(): void {
  if (!party?.selfId) return;
  const m = party.movie.get();
  const d = media.duration;
  const show = !!m && Number.isFinite(d) && d > 0;
  timeline.hidden = !show;
  if (!show) return;
  const marks = allMarks();
  const key = `${d}|${marks.map((x) => `${x.t}:${x.who}`).join(',')}`;
  if (key !== marksKey) {
    marksKey = key;
    timelineTrack.querySelectorAll('.timeline-mark').forEach((n) => n.remove());
    for (const x of marks) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `timeline-mark${x.self ? ' mine' : ''}`;
      b.style.left = `${Math.min(100, (x.t / d) * 100)}%`;
      b.title = `${x.who} · ${formatDuration(x.t)}`;
      b.setAttribute('aria-label', `Moment marked by ${x.who} at ${formatDuration(x.t)}. Jump there.`);
      b.addEventListener('click', () => jumpTo(x.t));
      timelineTrack.append(b);
    }
  }
  const heatOn = roomProOn && heatFor === m.id && heat.length > 0;
  const hk = heatOn ? `${d}|${heat.length}` : 'off';
  if (hk !== heatKey) {
    heatKey = hk;
    timelineHeat.hidden = !heatOn;
    if (heatOn) {
      const counts = new Array<number>(HEAT_BARS).fill(0);
      for (const t of heat) counts[Math.min(HEAT_BARS - 1, Math.floor((t / d) * HEAT_BARS))]++;
      const top = Math.max(...counts);
      timelineHeat.replaceChildren(
        ...counts.map((n) => {
          const bar = document.createElement('span');
          bar.style.height = n ? `${Math.max(14, (n / top) * 100)}%` : '0';
          return bar;
        }),
      );
    }
  }
  timelineNow.style.left = `${Math.min(100, (media.currentTime / d) * 100)}%`;
}

timelineTrack.addEventListener('click', (e) => {
  if (e.target !== timelineTrack) return; // the moment dots jump by themselves
  const d = media.duration;
  if (!Number.isFinite(d) || d <= 0 || !canSteer()) return;
  const r = timelineTrack.getBoundingClientRect();
  media.currentTime = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * d;
});
window.setInterval(() => {
  renderReady();
  renderMoments();
}, 1000);

{
  const mark = document.createElement('button');
  mark.className = 'btn mark-btn';
  mark.id = 'mark-btn';
  mark.type = 'button';
  mark.dataset.icon = 'star';
  mark.textContent = 'Mark moment';
  mark.title = 'Mark this moment (B)';
  mark.addEventListener('click', () => {
    $<HTMLDetailsElement>('react-menu').open = false;
    markMoment();
  });
  $('react-pop').append(mark);
}
// ---------- Caption timing (free): anyone who can control moves the captions for everyone ----------
const ccShift = $<HTMLSelectElement>('cc-shift');

/** The shared caption timing in seconds (later is positive). Only the steps the menu offers count. */
function captionShift(): number {
  const s = party?.captions.get()?.shift;
  return typeof s === 'number' && [-10, -5, -3, -2, -1, -0.5, 0.5, 1, 2, 3, 5, 10].includes(s) ? s : 0;
}

function vttStamp(t: number): string {
  const ms = Math.round(Math.max(0, t) * 1000);
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${two(Math.floor(ms / 3_600_000))}:${two(Math.floor(ms / 60_000) % 60)}:${two(Math.floor(ms / 1000) % 60)}.${String(ms % 1000).padStart(3, '0')}`;
}

/** Moves the start and end of every cue by the given seconds. Cues pushed before 0 stick at 0. */
function shiftVtt(vtt: string, by: number): string {
  if (!by) return vtt;
  return vtt.replace(/^.*-->.*$/gm, (line) =>
    line.replace(/(?:(\d+):)?(\d{1,2}):(\d{2})\.(\d{1,3})/g, (_all: string, h: string | undefined, m: string, s: string, frac: string) =>
      vttStamp(Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s) + Number(`0.${frac}`) + by),
    ),
  );
}

ccShift.addEventListener('change', () => {
  const cur = party?.captions.get();
  if (!party || !cur) return;
  const shift = Number(ccShift.value);
  party.captions
    .set({ id: cur.id, name: cur.name, shift: shift || undefined })
    .then(() => {
      if (captionCache?.id === cur.id) applyCaptions(captionCache);
    })
    .catch((e) => toast(errorText(e), 'error'));
});

// ---------- Up next (Pro): links wait in line and start one after another ----------
const upNextBtn = $<HTMLButtonElement>('upnext-btn');
const upNextSheet = $<HTMLDialogElement>('upnext-sheet');
const upNextList = $('upnext-list');
const upNextForm = $<HTMLFormElement>('upnext-form');
const upNextInput = $<HTMLInputElement>('upnext-input');
const upNextLead = $('upnext-lead');
let upNextTimer = 0;
let upNextAfter: string | null = null; // the movie whose end started the countdown
let upNextSig = ''; // what the list shows now, so renders that change nothing keep focus and clicks

/** The shared list, cleaned: anything malformed from a peer is dropped. */
function upNextItems(): UpNextItem[] {
  const list: unknown = party?.upNext.get();
  if (!Array.isArray(list)) return [];
  const out: UpNextItem[] = [];
  for (const i of list.slice(0, 20)) {
    if (i && typeof i.id === 'string' && typeof i.url === 'string' && typeof i.name === 'string' && i.url.length <= 2000) {
      out.push({ id: i.id.slice(0, 40), url: i.url, name: i.name.slice(0, 120) });
    }
  }
  return out;
}

/**
 * Up next only takes links that play straight from the web: YouTube, or a video link that is not on this
 * computer or network. Those are sent from the captain's device, so they wait for Change movie instead.
 */
function upNextLink(raw: string): { href: string; ytId: string | null; url: URL | null } | string {
  const text = raw.trim();
  const ytId = youtubeId(text);
  if (ytId) return { href: `https://www.youtube.com/watch?v=${ytId}`, ytId, url: null };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return 'That is not a link. Paste one that starts with http:// or https://';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'That is not a link. Paste one that starts with http:// or https://';
  if (isLocalAddress(url.hostname)) return "Links from this computer or your network can't wait in Up next. Open them with Change movie when it's their turn.";
  if (url.href.length > 2000) return 'That link is too long to share.';
  return { href: url.href, ytId: null, url };
}

async function addUpNext(raw: string): Promise<void> {
  if (!party) return;
  if (!party.isHost()) {
    toast('Only the captain can add to Up next.', 'error');
    return;
  }
  if (!requirePro('Up next is part of Pro.')) return;
  const link = upNextLink(raw);
  if (typeof link === 'string') {
    toast(link, 'error');
    return;
  }
  if (upNextItems().length >= 20) {
    toast('Up next holds 20 links. Remove one first.', 'error');
    return;
  }
  const name = link.ytId ? ((await youtubeTitle(link.ytId)) ?? 'YouTube video').slice(0, 120) : nameFromUrl(link.url as URL);
  await party.upNext.set([...upNextItems(), { id: newRoomId(), url: link.href, name }]);
  upNextInput.value = '';
  renderUpNext();
}

async function removeUpNext(id: string): Promise<void> {
  if (!party?.isHost()) return;
  await party.upNext.set(upNextItems().filter((i) => i.id !== id));
  renderUpNext();
}

/** On the captain's device: the link leaves the list and starts for everyone. */
async function playUpNext(id: string, auto = false): Promise<void> {
  if (!party?.isHost() && (auto || !vizDrives() || !party?.mayAddMovie())) return; // friends can skip songs on the visualizer
  // During the countdown someone changed the movie or played it again: keep the list as it is.
  if (auto && (party.movie.get()?.id !== upNextAfter || !media.paused)) return;
  const items = upNextItems();
  const item = items.find((i) => i.id === id);
  if (!item) return;
  await party.upNext.set(items.filter((i) => i.id !== id));
  renderUpNext();
  const link = upNextLink(item.url);
  if (typeof link === 'string') {
    toast(link, 'error');
    return;
  }
  upNextSheet.close();
  systemMessage(`Up next: ${item.name}`);
  const song = songIdOf(link.href);
  if (song) await playFree(song, false);
  else await addLink(link.href);
}

/** When the movie ends, the captain's device starts the next link after a short pause. */
function onUpNextEnd(): void {
  if (!party?.isHost()) return;
  const next = upNextItems()[0];
  if (!next) return;
  upNextAfter = party.movie.get()?.id ?? null;
  window.clearTimeout(upNextTimer);
  const songs = isSong(party.movie.get()) && !!songIdOf(next.url); // music just goes on
  if (!songs) toast(`Up next in 5 seconds: ${next.name}`, 'info', 5000);
  upNextTimer = window.setTimeout(() => {
    playUpNext(next.id, true).catch((e) => toast(errorText(e), 'error'));
  }, songs ? 600 : 5000);
}

function renderUpNext(): void {
  if (!party) return;
  const items = upNextItems();
  const host = party.isHost();
  upNextBtn.hidden = !party.movie.get() || (!host && !items.length);
  const label = items.length ? `Up next (${items.length})` : 'Up next';
  if (upNextBtn.textContent !== label) upNextBtn.textContent = label;
  upNextForm.hidden = !host;
  upNextLead.textContent = host
    ? 'Paste YouTube or video links. Next one plays when this ends.'
    : 'The captain lines these up.';
  const sig = JSON.stringify([host, items]);
  if (sig === upNextSig) return;
  upNextSig = sig;
  const rows = items.map((item, i) => {
    const li = document.createElement('li');
    const num = document.createElement('span');
    num.className = 'upnext-num';
    num.textContent = String(i + 1);
    const name = document.createElement('span');
    name.className = 'upnext-name';
    name.textContent = item.name;
    name.title = item.url;
    li.append(num, name);
    if (host) {
      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'btn';
      play.dataset.icon = 'play';
      play.dataset.play = item.id;
      play.textContent = 'Play now';
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'btn icon ghost';
      x.dataset.icon = 'x';
      x.dataset.remove = item.id;
      x.setAttribute('aria-label', `Remove ${item.name}`);
      li.append(play, x);
    }
    return li;
  });
  if (!rows.length) {
    const li = document.createElement('li');
    li.className = 'upnext-empty';
    li.textContent = 'Nothing lined up yet.';
    rows.push(li);
  }
  upNextList.replaceChildren(...rows);
}

upNextBtn.addEventListener('click', () => {
  renderUpNext();
  upNextSheet.showModal();
  if (party?.isHost()) upNextInput.focus();
});
upNextForm.addEventListener('submit', (e) => {
  e.preventDefault();
  addUpNext(upNextInput.value).catch((err) => toast(errorText(err), 'error'));
});
upNextList.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b) return;
  if (b.dataset.play) playUpNext(b.dataset.play).catch((err) => toast(errorText(err), 'error'));
  else if (b.dataset.remove) removeUpNext(b.dataset.remove).catch((err) => toast(errorText(err), 'error'));
});

// ---------- Ambient light (Pro): the movie's colors glow softly around it ----------
const ambientCheck = $<HTMLInputElement>('ambient-check');
const ambientCanvas = $<HTMLCanvasElement>('ambient');
const ambientCtx = ambientCanvas.getContext('2d', { alpha: false });
let ambientWanted = localStorage.getItem('opi-ambient') !== 'off';

/** Paints a tiny copy of the frame behind the movie; the page blurs it. YouTube frames can't be read, so no glow there. */
let ambientBox = '';
function drawAmbient(): void {
  // The stage element itself (not looked up by id): while popped out it lives in the other window.
  const on =
    ambientWanted &&
    !plainOn() &&
    roomProOn &&
    !!ambientCtx &&
    !document.hidden &&
    media === player &&
    !!player.dataset.movie &&
    player.readyState >= 2 &&
    stage.offsetWidth > 0 &&
    stage.contains(player) &&
    !document.body.classList.contains('shielded');
  ambientCanvas.hidden = !on;
  if (!on || !ambientCtx) return;
  const pad = 24;
  // Only touch the size when it changed: rewriting it every tick makes the browser redo the big blur.
  const box = `${stage.offsetLeft - pad},${stage.offsetTop - pad},${stage.offsetWidth + pad * 2},${stage.offsetHeight + pad * 2}`;
  if (box !== ambientBox) {
    ambientBox = box;
    const [l, t, w, h] = box.split(',');
    Object.assign(ambientCanvas.style, { left: `${l}px`, top: `${t}px`, width: `${w}px`, height: `${h}px` });
  }
  try {
    ambientCtx.drawImage(player, 0, 0, ambientCanvas.width, ambientCanvas.height);
  } catch {
    ambientCanvas.hidden = true;
  }
}
window.setInterval(drawAmbient, 250);
ambientCheck.addEventListener('change', () => {
  if (!lockedSwitch(ambientCheck, 'Ambient light is part of Pro.')) return;
  ambientWanted = ambientCheck.checked;
  localStorage.setItem('opi-ambient', ambientWanted ? 'on' : 'off');
  drawAmbient();
});

// ---------- Resize freely (setting) ----------
const resizeCheck = $<HTMLInputElement>('resize-check');
resizeCheck.checked = localStorage.getItem('opi-resize') !== 'off';
document.body.classList.toggle('fixed-size', !resizeCheck.checked);
resizeCheck.addEventListener('change', () => {
  localStorage.setItem('opi-resize', resizeCheck.checked ? 'on' : 'off');
  document.body.classList.toggle('fixed-size', !resizeCheck.checked);
});

// ---------- Screensaver: ASCII creatures cross the page after a few idle minutes ----------
// They stay away while a movie plays, while anyone else is in the call, and while a sheet or dialog is open.
const saverCheck = $<HTMLInputElement>('saver-check');
const saver = new Screensaver(
  () =>
    (!!party?.movie.get() && !media.paused) ||
    (!!party && party.online().size > 1) ||
    !!document.querySelector('dialog[open]'),
  Number(localStorage.getItem('opi-test-saver-ms')) || undefined,
);
saverCheck.checked = localStorage.getItem('opi-saver') !== 'off';
saver.enabled = saverCheck.checked && !plainOn();
saverCheck.addEventListener('change', () => {
  localStorage.setItem('opi-saver', saverCheck.checked ? 'on' : 'off');
  saver.enabled = saverCheck.checked && !plainOn();
});
(window as unknown as { opiSaver: Screensaver }).opiSaver = saver;
$('creatures-btn').addEventListener('click', () => {
  $('more-pop').closest('details')?.removeAttribute('open');
  void saver.play();
});
$('lobby-creatures-btn').addEventListener('click', () => void saver.play());

// ---------- Send to TV ----------
const tvSheet = $<HTMLDialogElement>('tv-sheet');
const tvCode = $<HTMLInputElement>('tv-code');
const tvNote = $('tv-note');
const tvSend = $<HTMLButtonElement>('tv-send');
$('tv-btn').addEventListener('click', () => {
  $('more-pop').closest('details')?.removeAttribute('open');
  tvNote.textContent = '';
  tvCode.value = '';
  tvSheet.showModal();
  tvCode.focus();
});
$('tv-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = cleanCode(tvCode.value);
  if (!code) {
    tvNote.textContent = 'The code is 6 numbers, like 123 456.';
    return;
  }
  if (!party?.roomId) return;
  tvSend.disabled = true;
  tvNote.textContent = 'Looking for the TV…';
  sendToTv(code, party.roomId)
    .then((ok) => {
      tvNote.textContent = ok ? 'Sent. The TV is joining your room.' : 'No TV answered. Check the code on the TV and try again.';
      if (ok) window.setTimeout(() => tvSheet.open && tvSheet.close(), 2500);
    })
    .catch((err) => (tvNote.textContent = `Could not send: ${errorText(err)}`))
    .finally(() => (tvSend.disabled = false));
});

// ---------- Cinema: the controls slide away while the movie plays ----------
const autohideCheck = $<HTMLInputElement>('autohide-check');
autohideCheck.checked = localStorage.getItem('opi-autohide') !== 'off';
autohideCheck.addEventListener('change', () => {
  localStorage.setItem('opi-autohide', autohideCheck.checked ? 'on' : 'off');
  wakeControls();
});

/**
 * Each bar hides 3 seconds after the pointer leaves it, and stays hidden until the pointer goes back to
 * its own edge: the call bar (with the chat button) at the bottom, the top bar at the top. Moving over the
 * movie or the cameras opens nothing. The chat never opens by itself: only its button opens it, and it
 * folds away with the call bar unless the pointer is on it or a message is half typed.
 * Keyboard focus in a bar opens it, a tap opens everything (touch has no hover), and so does a pause.
 */
type Edge = 'bottom' | 'top';
const EDGES: readonly Edge[] = ['bottom', 'top'];
const REST_CLASS: Record<Edge, string> = { bottom: 'dock-rest', top: 'top-rest' };
const EDGE_EL: Record<Edge, string> = {
  bottom: ".dock, .room-full .gaming .stage-game-bar, .chat-fab, .chat-overlay .mini-chat-form, .app.chat-open .chat-panel, .app[data-layout='big'].crew-open .side",
  top: '.topbar',
};
const lastIn: Record<Edge, number> = { bottom: Date.now(), top: Date.now() };
const chatFab = $<HTMLButtonElement>('chat-fab');
const chatFabBadge = $('chat-fab-badge');

/** Which edges the pointer is at: the strips where a hidden bar comes back. */
function edgesAt(y: number): Edge[] {
  const at: Edge[] = [];
  if (y >= window.innerHeight - 110) at.push('bottom');
  // Beside a movie or a game the bar has its own row, and the game's own buttons sit under it: only the very edge opens it
  if (y <= (app.dataset.layout === 'big' || app.dataset.layout === 'meet' || !document.body.classList.contains('top-rest') ? 80 : 14)) at.push('top');
  return at;
}

function cinemaPlaying(): boolean {
  return app.dataset.layout === 'big' && window.innerWidth > 760 && !!party?.movie.get() && !media.paused;
}

function canRest(edge: Edge): boolean {
  if ((!autohideCheck.checked && !gameFull()) || app.hidden || tourOpen()) return false;
  // Only a menu or sheet that is actually on screen holds the bars: an expanded section on the hidden
  // start page, or inside a closed sheet, must not keep them up for the whole call.
  const openMenu = [...document.querySelectorAll<HTMLElement>('dialog[open], details[open], #moviebar.open')].some(
    (el) => el.getClientRects().length > 0,
  );
  if (openMenu) return false;
  if (edge === 'bottom') return !chatInput.value.trim();
  return cinemaPlaying() || app.dataset.layout === 'meet' || somethingOn();
}
/** People, a playing movie, a game, a shared screen or music: then the top bar may go too. Alone in an empty room it stays. */
function somethingOn(): boolean {
  if (!party?.selfId) return false;
  if (party.movie.get() && media.paused && !gameUp()) return false; // a pause brings everything back
  return !!party.movie.get() || !!gameUp() || shareTakesStage() || party.online().size > 1;
}

/** Whether something in this edge's bars is in use: the pointer on it, or keyboard focus in it. */
function edgeInUse(edge: Edge): boolean {
  return [...document.querySelectorAll<HTMLElement>(EDGE_EL[edge])].some(
    // Focus in the chat box alone does not hold it open, or it would stay forever after a message.
    (el) => el.matches(':hover') || (el.contains(document.activeElement) && document.activeElement !== chatInput),
  );
}

let wasPaused = true;
function applyRest(): void {
  const now = Date.now();
  // Pausing brings everything back.
  if (media.paused && !wasPaused) EDGES.forEach((e) => (lastIn[e] = now));
  wasPaused = media.paused;
  for (const edge of EDGES) {
    if (edgeInUse(edge)) lastIn[edge] = now;
    document.body.classList.toggle(REST_CLASS[edge], canRest(edge) && now - lastIn[edge] >= 3000);
  }
  const b = document.body.classList;
  if (b.contains('dock-rest') && app.classList.contains('chat-open')) setChatOpen(false);
  b.toggle('side-rest', b.contains('dock-rest') && cinemaPlaying() && app.classList.contains('crew-open'));
  // The cursor hides only over a playing movie, not over a call.
  b.toggle('idle', b.contains('dock-rest') && b.contains('top-rest') && app.dataset.layout === 'big');
  b.toggle('no-cursor', b.contains('idle') && cinemaPlaying());
}

// The bars' real heights, so their grid rows can slide shut and open smoothly as they hide and return.
function measureBars(): void {
  const top = document.querySelector<HTMLElement>('.topbar');
  const dock = document.querySelector<HTMLElement>('.dock');
  if (top?.offsetHeight) app.style.setProperty('--top-h', `${top.offsetHeight}px`);
  if (dock?.offsetHeight) app.style.setProperty('--dock-h', `${dock.offsetHeight}px`);
}
if ('ResizeObserver' in window) {
  const barWatch = new ResizeObserver(measureBars);
  document.querySelectorAll('.topbar, .dock').forEach((el) => barWatch.observe(el));
}

/** Brings every bar back, as a tap or a pause does. */
function wakeControls(): void {
  EDGES.forEach((e) => (lastIn[e] = Date.now()));
  applyRest();
}
window.addEventListener(
  'pointermove',
  (e) => {
    const at = edgesAt(e.clientY);
    if (!at.length) return;
    at.forEach((edge) => (lastIn[edge] = Date.now()));
    applyRest();
  },
  { passive: true },
);
/** A tap or click on the picture itself (the movie or a camera), not on any button or panel. */
function onPicture(target: EventTarget | null): boolean {
  const t = target instanceof Element ? target : null;
  if (!t) return false;
  if (t.closest('button, a, input, select, textarea, summary, label, dialog, .dock, .topbar, .chat-fab, .people-sheet, .movie-controls, .chat-panel, .chat-overlay, #empty, .call-small, .tile-quick, .tile-actions, .cam-float-head')) return false;
  return !!t.closest('.stage, .tiles, .screens, .cam-float');
}

window.addEventListener('pointerdown', (e) => {
  // Tapping the picture flips the bars: away if they show, back if they were hidden.
  if (onPicture(e.target) && autohideCheck.checked) {
    const b = document.body.classList;
    const showing = !b.contains('dock-rest') || (canRest('top') && !b.contains('top-rest'));
    if (showing && canRest('bottom')) {
      EDGES.forEach((edge) => (lastIn[edge] = Date.now() - 3000));
      applyRest();
    } else wakeControls();
    return;
  }
  if (e.pointerType !== 'mouse') wakeControls();
  else if (edgesAt(e.clientY).length) wakeControls();
});
window.addEventListener('focusin', () => applyRest());

// ---------- Chat button: bottom corner, rides with the call bar ----------
let unread = 0;
/** Cameras only folds the chat into the button; the big screen opens the crew panel, which holds the chat. */
function chatIsOpen(): boolean {
  return app.dataset.layout === 'meet' ? app.classList.contains('chat-open') : app.classList.contains('crew-open');
}
function setChatOpen(open: boolean): void {
  if (app.dataset.layout === 'meet') app.classList.toggle('chat-open', open);
  else {
    app.classList.toggle('crew-open', open);
    crewBtn.classList.toggle('on', open);
  }
  if (open && app.dataset.layout === 'meet' && app.classList.contains('people-open')) {
    app.classList.remove('people-open');
    $('people-fab').classList.remove('open');
  }
  chatFab.classList.toggle('open', open);
  chatFab.setAttribute('aria-expanded', String(open));
  chatFab.setAttribute('aria-label', open ? 'Close chat' : 'Open chat');
  if (open) {
    clearUnread();
    lastIn.bottom = Date.now();
    if (window.innerWidth > 760) window.setTimeout(() => chatInput.focus({ preventScroll: true }), 60);
  } else if (document.activeElement === chatInput) chatInput.blur();
}
chatFab.addEventListener('click', () => {
  setChatOpen(!chatIsOpen());
  // Replay the press burst each click.
  chatFab.classList.remove('burst');
  void chatFab.offsetWidth;
  chatFab.classList.add('burst');
});
chatFab.addEventListener('animationend', (e) => {
  if (e.animationName === 'fab-burst') chatFab.classList.remove('burst');
  if (e.animationName === 'fab-jelly') chatFab.classList.remove('jelly');
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && app.dataset.layout === 'meet' && app.classList.contains('chat-open')) setChatOpen(false);
});
document.addEventListener('pointerdown', (e) => {
  if (app.dataset.layout !== 'meet' || !app.classList.contains('chat-open')) return;
  const t = e.target as Element | null;
  if (t?.closest('.chat-panel, .chat-fab')) return;
  if (!chatInput.value.trim()) setChatOpen(false);
});
function clearUnread(): void {
  unread = 0;
  chatFabBadge.textContent = '';
  chatFab.classList.remove('has-unread');
}
function noteUnread(): void {
  if (chatIsOpen() || (app.dataset.layout !== 'meet' && app.dataset.layout !== 'big')) return;
  unread++;
  chatFabBadge.textContent = unread > 9 ? '9+' : String(unread);
  chatFab.classList.add('has-unread');
  chatFab.classList.remove('jelly');
  void chatFab.offsetWidth;
  chatFab.classList.add('jelly');
}
window.setInterval(applyRest, 400);

// ---------- Movie options: a panel that opens from the call bar ----------
const movieMenuBtn = $('movie-menu-btn');
function closeMovieMenu(): void {
  moviebar.classList.remove('open');
  movieMenuBtn.setAttribute('aria-expanded', 'false');
  movieMenuBtn.classList.remove('on');
}
movieMenuBtn.addEventListener('click', () => {
  const open = !moviebar.classList.contains('open');
  moviebar.classList.toggle('open', open);
  movieMenuBtn.setAttribute('aria-expanded', String(open));
  movieMenuBtn.classList.toggle('on', open);
});
// An action closes the panel; volume, mute and caption choices keep it open.
moviebar.addEventListener('click', (e) => {
  const hit = (e.target as Element).closest('button');
  if (hit && hit.id !== 'mute-movie-btn' && hit.id !== 'cc-btn') closeMovieMenu();
});
document.addEventListener('pointerdown', (e) => {
  if (moviebar.classList.contains('open') && !$('dock').contains(e.target as Node)) closeMovieMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && moviebar.classList.contains('open')) closeMovieMenu();
});

// ---------- Theme: which moving scene sits behind everything (scenery.ts) ----------
const THEME_NAMES: Record<SceneId, string> = {
  voyage: 'Grand voyage',
  isles: 'Sky isles',
  deep: 'Deep below',
  night: 'Northern lights',
  storm: 'Storm watch',
  straw: 'Straw hat',
  map: 'Treasure map',
};
const themeGrid = $('theme-grid');
for (const id of Object.keys(THEME_NAMES) as SceneId[]) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.themePick = id;
  const art = document.createElement('canvas');
  art.width = 240;
  art.height = 150;
  const name = document.createElement('span');
  name.textContent = THEME_NAMES[id];
  b.append(art, name);
  themeGrid.append(b);
}
// The little pictures are only painted once someone opens that page
new IntersectionObserver((seen, watch) => {
  if (!seen.some((s) => s.isIntersecting)) return;
  watch.disconnect();
  for (const b of themeGrid.querySelectorAll('button')) paintThumb(b.querySelector('canvas')!, b.dataset.themePick as SceneId);
}).observe(themeGrid);
const themePicks = document.querySelectorAll<HTMLButtonElement>('[data-theme-pick]');
const scenery = new Scenery($<HTMLCanvasElement>('scenery'), {
  busy: () => Boolean(gameUp() || shareTakesStage() || (!player.paused && !player.ended && player.readyState > 1)),
  calm: calmMotion,
  inRoom: () => !app.hidden,
});
Object.assign(window, { opiScenery: scenery });
function applyTheme(): void {
  const saved = localStorage.getItem('opi-theme') ?? (localStorage.getItem('opi-backdrop') === 'night' ? 'night' : '');
  const pick = isScene(saved) ? saved : 'voyage';
  document.body.dataset.theme = pick;
  scenery.set(pick);
  themePicks.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themePick === pick)));
}
function chooseTheme(pick: string): void {
  if (!isScene(pick)) return;
  localStorage.setItem('opi-theme', pick);
  applyTheme();
}
applyTheme();
let lensOn = false;

// ---------- All graphics off (plain.ts) ----------
const plainCheck = $<HTMLInputElement>('plain-check');
const lobbyPlain = $('lobby-plain-btn');
function applyPlain(): void {
  const off = plainOn();
  plainCheck.checked = off;
  $('plain-hint').hidden = !off;
  lobbyPlain.textContent = off ? 'Turn graphics on' : 'Turn off all graphics';
  applyCalm();
  const out = (window as unknown as { documentPictureInPicture?: { window: Window | null } }).documentPictureInPicture?.window;
  out?.document.documentElement.classList.toggle('plain', off);
  saver.enabled = saverCheck.checked && !off;
  drawAmbient();
  if (!off && !lensOn) {
    lensOn = true;
    startLens(); // the bend in the glass: not even built until it is wanted
  }
}
applyPlain();
if (plainByItself() && !localStorage.getItem('opi-plain-told')) {
  localStorage.setItem('opi-plain-told', '1');
  toast('Graphics are off to keep this computer fast. Turn them on at the bottom of the start page, or in Settings, Look.', 'info', 12000);
}
onPlain(() => {
  applyPlain();
  if (!party?.selfId) return;
  if (plainOn()) {
    // Whatever is being drawn on your camera stops. A blur or picture behind you stays: without it people see your room.
    if (teleporter?.trail) void setTrail(false);
    if (teleporter?.figure) void setFigure(false);
    if (teleporter?.fog) void setFog(false);
    if (teleporter?.gone) void comeBack();
  }
  void syncHandWatch();
  renderViz();
  renderCall();
});
const flipPlain = (off: boolean): void => {
  setPlain(off);
  toast(off ? 'All graphics are off on this device.' : 'Graphics are back on.', 'ok');
};
plainCheck.addEventListener('change', () => flipPlain(plainCheck.checked));
lobbyPlain.addEventListener('click', () => flipPlain(!plainOn()));
themePicks.forEach((b) => b.addEventListener('click', () => chooseTheme(b.dataset.themePick ?? '')));

hookFilePicker(fileInput2);

initFloat();
initSplitter();
initPro();
initLobby();

// ---------- Settings: tabs, and one switch for every AI feature ----------
const settingsTabs = document.querySelectorAll<HTMLButtonElement>('.settings-tab');
function showSettingsSection(key: string): void {
  for (const t of settingsTabs) {
    const on = t.dataset.sec === key;
    t.classList.toggle('on', on);
    t.setAttribute('aria-selected', String(on));
  }
  for (const sec of document.querySelectorAll<HTMLElement>('.settings-sec')) sec.hidden = sec.dataset.sec !== key;
}
for (const t of settingsTabs) t.addEventListener('click', () => showSettingsSection(t.dataset.sec ?? 'layout'));

// The settings-menu Vanish switch is the same setting as the one in the effects menu.
const aiVanishCheck = $<HTMLInputElement>('ai-vanish-check');
aiVanishCheck.checked = vanishOn();
aiVanishCheck.addEventListener('change', () => {
  vanishCheck.checked = aiVanishCheck.checked;
  vanishCheck.dispatchEvent(new Event('change'));
});

/**
 * AI features off: privacy guard (walk-in), falling-asleep timer, AI noise removal and the Vanish hand sign all go
 * off together. What each was is kept (opi-ai-prev), so switching AI back on restores it.
 */
const aiCheck = $<HTMLInputElement>('ai-check');
type AiControl = { el: HTMLInputElement | HTMLSelectElement; off: string };
const aiControls = (): AiControl[] => [
  { el: $<HTMLInputElement>('guard-check'), off: 'false' },
  { el: $<HTMLSelectElement>('sleep-select'), off: 'off' },
  { el: $<HTMLInputElement>('denoise-check'), off: 'false' },
  { el: aiVanishCheck, off: 'false' },
];
const readCtl = (el: HTMLInputElement | HTMLSelectElement) => (el instanceof HTMLInputElement && el.type === 'checkbox' ? String(el.checked) : el.value);
function writeCtl(el: HTMLInputElement | HTMLSelectElement, v: string): void {
  if (readCtl(el) === v) return;
  if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = v === 'true';
  else el.value = v;
  el.dispatchEvent(new Event('change'));
}
function renderAi(): void {
  const on = localStorage.getItem('opi-ai') !== 'off';
  aiCheck.checked = on;
  document.querySelector('.settings-sec[data-sec="ai"]')?.classList.toggle('ai-off', !on);
}
aiCheck.addEventListener('change', () => {
  const ctls = aiControls();
  if (!aiCheck.checked) {
    localStorage.setItem('opi-ai-prev', JSON.stringify(ctls.map((c) => readCtl(c.el))));
    for (const c of ctls) writeCtl(c.el, c.off);
    localStorage.setItem('opi-ai', 'off');
    toast('All AI features are off. Nothing looks at your camera or mic.');
  } else {
    localStorage.removeItem('opi-ai');
    let prev: string[] = [];
    try {
      prev = JSON.parse(localStorage.getItem('opi-ai-prev') || '[]');
    } catch {
      prev = [];
    }
    ctls.forEach((c, i) => typeof prev[i] === 'string' && writeCtl(c.el, prev[i]));
  }
  renderAi();
});
renderAi();

initPreview();
