// The room: who is here, who is host, what movie, where playback is, chat,
// and the piece requests. Connections are browser to browser; free public
// Nostr relays are only used so browsers can find each other.

import { steadyConnection } from './steadylink';
import { joinRoom, scale, type TurnServerConfig, type Room, type SharedState, type UserState, type MessageAction, type RequestAction, type JsonValue } from 'trystero';
import type { DjAnswer, DjAsk } from './music';
import type { NoteMsg } from './notes';
import type { ScribeMsg } from './scribe';
import type { MovieMeta } from './sources';
import type { Range } from './transfer';

const APP_ID = 'p2p-watch-party-v1';
/**
 * The public servers two browsers find each other through (they never see the movie, the call or the chat).
 * The library's own pick for this app included a dead one. Seven of these are the old pick, so an open tab from
 * before still meets new ones. Checked 2026-12-29: each passes messages on, without a limit a room would hit.
 */
export const MEET_AT = [
  'wss://relay.ditto.pub',
  'wss://relay.fundstr.me',
  'wss://nostr.hifish.org',
  'wss://yabu.me',
  'wss://nostrelay.circum.space',
  'wss://fanfares.nostr1.com',
  'wss://relay.nostr.net',
  'wss://relay.snort.social',
  'wss://nostr.overmind.lol',
  'wss://relay.guggero.org',
];

export interface Profile {
  name: string;
  movieId: string | null;
  full: boolean;
  ranges: Range[];
  cam: boolean;
  mic: boolean;
  screen?: boolean;
  hand?: number | null; // when they raised their hand (ms), or null
  pro?: boolean; // has an active Pro code, which covers the whole room
  joined?: number; // when they first joined this room (their clock, ms), for seat order
  seated?: boolean; // false while a newcomer waits to see if the room has space
  away?: 'full'; // set just before leaving because the room was full
  ready?: string; // the ready check they said they are ready for
  vote?: string; // what they picked in the open vote: its id, a colon and the option's number
  marks?: number[]; // moments they marked, in seconds into the movie
  marksFor?: string; // the movie those moments belong to
  rec?: boolean; // recording the room on their device
  acct?: boolean; // the name shown is the one on their Google account
  alone?: number; // they took the wheel because nobody seemed to be here, and when (ms)
  tv?: boolean; // a TV showing the movie (joined with Send to TV), run with a remote
  /** The movie is not playing for them: it won't load, has no picture or sound, or is stuck getting data. */
  trouble?: { movie: string; why: Trouble };
  /** How good their connection is (measured on their side, see netwatch.ts). */
  net?: { rtt: number; up: number; relay: boolean; grade: 'good' | 'ok' | 'weak' };
}

export type Trouble = 'format' | 'picture' | 'sound' | 'stuck';

export interface Playback {
  playing: boolean;
  pos: number;
  at: number; // clock of the person who set it (`by`), ms
  seq: number;
  by: string; // userId of whoever pressed play, pause or seek
}

export interface Control {
  everyone: boolean;
  users: string[];
}

/** The captain's ready check: everyone says ready, then a 3 2 1 countdown starts the movie. */
export interface ReadyCheck {
  id: string;
  go: boolean;
}

/** A question to the room, like what to watch. Each person's choice travels in their profile. */
export interface Vote {
  id: string;
  by: string;
  q: string;
  options: string[];
}

/** A link waiting in Up next. */
export interface UpNextItem {
  id: string;
  url: string;
  name: string;
}

/** Small pointer kept in shared state; the caption text itself is fetched from whoever has it. */
export interface CaptionsRef {
  id: string;
  name: string;
  shift?: number; // seconds the captions move for everyone, later is positive
}

export interface ChatMessage {
  text: string;
  ts: number;
}

export interface PieceRequest {
  movieId: string;
  index: number;
}

/**
 * Relay servers for people whose networks block direct connections.
 * VITE_TURN_CREDENTIALS_URL: a Metered Open Relay credentials URL (returns a list of servers).
 * Or VITE_TURN_URLS / VITE_TURN_USERNAME / VITE_TURN_CREDENTIAL for a fixed server.
 */
/** The site's own relay list on Vercel (api/turn.js), from either home of the site. */
function defaultRelayUrl(): string | undefined {
  const host = location.hostname;
  if (host === 'onepieceit.vercel.app') return '/api/turn';
  if (host === 'jasmehrr.github.io') return 'https://onepieceit.vercel.app/api/turn';
  return undefined;
}

/** The last relay list that worked, kept on this device so a slow answer never leaves someone without the relay. */
const RELAY_KEY = 'opi-relays';
/** Logins from some providers run out after 4 hours: a kept list is used for 3. */
const RELAY_KEEP_MS = 3 * 60 * 60 * 1000;
function keptRelays(): TurnServerConfig[] | undefined {
  try {
    const kept = JSON.parse(localStorage.getItem(RELAY_KEY) ?? 'null') as { at?: number; list?: TurnServerConfig[] } | null;
    if (!kept || typeof kept.at !== 'number' || Date.now() - kept.at > RELAY_KEEP_MS || !Array.isArray(kept.list) || !kept.list.length) return undefined;
    return kept.list;
  } catch {
    return undefined;
  }
}
function keepRelays(list: TurnServerConfig[]): void {
  try {
    localStorage.setItem(RELAY_KEY, JSON.stringify({ at: Date.now(), list }));
  } catch {
    // Storage full or off: the list is fetched again next time
  }
}

/**
 * The relay list for a new connection. A list kept from an earlier visit is used if the answer takes longer than
 * 2.5 seconds (slow mobile data, a cold server); without one the wait is up to 8 seconds, because joining without
 * the relay means anyone behind a strict network cannot connect at all.
 */
export async function fetchTurnServers(): Promise<TurnServerConfig[] | undefined> {
  const url = (import.meta.env.VITE_TURN_CREDENTIALS_URL as string | undefined) || defaultRelayUrl();
  if (!url) return turnConfig();
  const kept = keptRelays();
  const ctrl = new AbortController();
  const fresh = (async (): Promise<TurnServerConfig[] | undefined> => {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`relay list answered ${res.status}`);
    const list = (await res.json()) as Array<{ urls?: string | string[]; username?: string; credential?: string }>;
    const relays = (Array.isArray(list) ? list : []).filter((s) => s.urls && [s.urls].flat().some((u) => typeof u === 'string' && u.startsWith('turn'))) as TurnServerConfig[];
    if (relays.length) keepRelays(relays);
    return relays.length ? relays : undefined;
  })();
  const timer = setTimeout(() => ctrl.abort(), kept ? 2500 : 8000);
  try {
    return (await fresh) ?? kept ?? turnConfig();
  } catch (err) {
    console.warn(kept ? 'Relay list slow or unavailable, using the one kept from last time:' : 'Relay servers unavailable, using direct connections only:', err);
    return kept ?? turnConfig();
  } finally {
    clearTimeout(timer);
  }
}

function turnConfig(): TurnServerConfig[] | undefined {
  const urls = import.meta.env.VITE_TURN_URLS as string | undefined;
  if (!urls) return undefined;
  return [
    {
      urls: urls.split(',').map((u) => u.trim()).filter(Boolean),
      username: import.meta.env.VITE_TURN_USERNAME as string | undefined,
      credential: import.meta.env.VITE_TURN_CREDENTIAL as string | undefined,
    },
  ];
}

export interface StageGame {
  [k: string]: JsonValue;
  g: string; // the game's page
  by: string; // who opened it
  at: number;
}
export type NowPlaying = {
  id: string;
  title: string;
  artist: string;
  album: string;
  cover: string;
  /** Milliseconds; pos is where the song was at `at`, in the clock of `by`. */
  duration: number;
  pos: number;
  at: number;
  playing: boolean;
  by: string;
  /** What Spotify plays after this one. */
  next?: { title: string; artist: string; cover: string }[];
};

/** Who runs the music visualizer (they turned it on), and what they let the others do. */
export type VizDj = {
  by: string;
  /** Everyone can control it, search, and use this person's music library. */
  open: boolean;
  /** They connected Spotify, and whether that login covers their playlists. */
  spotify: boolean;
  library: boolean;
};

export class Party {
  readonly room: Room;
  readonly host: SharedState<string | null>;
  readonly movie: SharedState<MovieMeta | null>;
  readonly playback: SharedState<Playback | null>;
  readonly profiles: UserState<Profile | null>;
  /** The room's name, set by the captain (empty: the name in the room link, or a made-up two-word name). */
  readonly roomName: SharedState<string>;
  readonly control: SharedState<Control>;
  /** The layout the captain locked for everyone, or null when each person picks their own. */
  readonly layoutLock: SharedState<string | null>;
  /** The captain turned AI noise removal on for everyone's mic. */
  readonly denoiseAll: SharedState<boolean>;
  /** Captain switch: anyone in the room can add a movie (on), or only the captain (off). */
  readonly everyoneAdds: SharedState<boolean>;
  /** Pause the room while the movie is not playing for someone (the captain can turn it off). */
  readonly pauseForTrouble: SharedState<boolean>;
  /** The music visualizer on everyone's big screen: 'auto' shows it for songs, or someone turned it on or off. */
  readonly visualizer: SharedState<'auto' | 'on' | 'off'>;
  readonly vizDj: SharedState<VizDj | null>;
  /** A friend asking the Spotify of whoever runs the visualizer (music.ts says what may be asked). */
  readonly dj: RequestAction<DjAsk, DjAnswer>;
  /** The game on everyone's big screen, and who put it there. */
  readonly stageGame: SharedState<StageGame | null>;
  /** The song on the Spotify of whoever runs the visualizer, when they connected it. */
  readonly nowPlaying: SharedState<NowPlaying | null>;
  /** The captain's ready check, or null when there is none. */
  readonly readyCheck: SharedState<ReadyCheck | null>;
  readonly vote: SharedState<Vote | null>;
  /** Links that play one after another when the movie ends. */
  readonly upNext: SharedState<UpNextItem[]>;
  readonly captions: SharedState<CaptionsRef | null>;
  readonly captionText: RequestAction<{ id: string }, string>;
  readonly chat: MessageAction<ChatMessage>;
  readonly piece: RequestAction<PieceRequest, ArrayBuffer>;
  readonly clock: RequestAction<null, number>;
  /** userIds the captain removed; they leave on their own and cannot rejoin this room. */
  readonly removed: SharedState<string[]>;
  /** While on, newcomers wait until the captain lets them in. */
  readonly waitingRoom: SharedState<boolean>;
  /** userIds the captain let in (or who were here when the waiting room was turned on). */
  readonly admitted: SharedState<string[]>;
  /** Being let in counts for one visit: coming back means waiting again. */
  readonly waitEach: SharedState<boolean>;
  /** The captain wants everyone who is signed in to go by the name on their Google account. */
  readonly accountNames: SharedState<boolean>;
  /** The key to the room's private deck, once someone typed its code; null while it is put away. */
  readonly deck: SharedState<string | null>;
  /** Notes sealed with the deck key: only people who opened the deck can read them. */
  readonly side: MessageAction<{ iv: string; c: string }>;
  /** Captain-only commands such as muting someone's mic. */
  readonly hostCmd: MessageAction<{ type: 'mute' | 'lower-hand' }>;
  /** Emoji reactions that float up over the movie. */
  readonly react: MessageAction<{ emoji: string }>;
  /** Someone pressed a screenshot shortcut (see watchScreenshots in main.ts). */
  readonly shot: MessageAction<{ how: string }>;
  /** Asks someone to send on a camera this browser cannot get directly (Wi-Fi that blocks direct links). */
  readonly forward: MessageAction<{ of: string; on: boolean; screen?: boolean }>;
  /** Moves in the games (g is the game's page, d its own message), passed between the game frames. */
  readonly game: MessageAction<{ g: string; d: JsonValue }>;
  /** The site owner giving someone Pro in the call: a gift code, which only works if it is real. */
  readonly gift: MessageAction<{ code: string; revoke?: boolean }>;
  /** Notes for everyone (notes.ts). */
  readonly notes: MessageAction<NoteMsg>;
  readonly scribe: MessageAction<ScribeMsg>;
  selfId = '';

  constructor(readonly roomId: string, turn?: TurnServerConfig[]) {
    this.room = joinRoom(
      // identity 'local': the same browser keeps the same id after a reload, so a host stays host.
      // Ten meeting servers instead of the default 5: public ones go down or slow at times, and two people only
      // find each other through one both reach.
      { appId: APP_ID, password: roomId, turnConfig: turn ?? turnConfig(), identity: 'local', use: [scale()], relayConfig: { urls: MEET_AT }, rtcPolyfill: steadyConnection() },
      roomId,
    );
    this.host = this.room.makeState<string | null>('host', null);
    this.movie = this.room.makeState<MovieMeta | null>('movie', null, { maxBytes: 4096 });
    this.playback = this.room.makeState<Playback | null>('playback', null);
    this.profiles = this.room.makeUserState<Profile | null>('profile', null, { maxBytes: 16384 });
    this.roomName = this.room.makeState<string>('room-name', '', { maxBytes: 256 });
    this.control = this.room.makeState<Control>('control', { everyone: true, users: [] });
    this.layoutLock = this.room.makeState<string | null>('layout-lock', null);
    this.denoiseAll = this.room.makeState<boolean>('denoise-all', false);
    this.everyoneAdds = this.room.makeState<boolean>('everyone-adds', true);
    this.pauseForTrouble = this.room.makeState<boolean>('pause-for-trouble', true);
    this.visualizer = this.room.makeState<'auto' | 'on' | 'off'>('visualizer', 'auto');
    this.vizDj = this.room.makeState<VizDj | null>('viz-dj', null);
    this.dj = this.room.makeAction<DjAsk, DjAnswer>('dj', { kind: 'request' });
    this.stageGame = this.room.makeState<StageGame | null>('stage-game', null);
    this.nowPlaying = this.room.makeState<NowPlaying | null>('now-playing', null, { maxBytes: 4096 });
    this.readyCheck = this.room.makeState<ReadyCheck | null>('ready-check', null);
    this.vote = this.room.makeState<Vote | null>('vote', null, { maxBytes: 4096 });
    this.upNext = this.room.makeState<UpNextItem[]>('up-next', []);
    this.captions = this.room.makeState<CaptionsRef | null>('captions', null);
    this.captionText = this.room.makeAction<{ id: string }, string>('caption-text', { kind: 'request' });
    this.chat = this.room.makeAction<ChatMessage>('chat');
    this.piece = this.room.makeAction<PieceRequest, ArrayBuffer>('piece', { kind: 'request' });
    this.clock = this.room.makeAction<null, number>('clock', { kind: 'request' });
    this.clock.onRequest(() => Date.now());
    this.removed = this.room.makeState<string[]>('removed', [], { maxBytes: 8192 });
    this.waitingRoom = this.room.makeState<boolean>('waiting-room', false);
    this.admitted = this.room.makeState<string[]>('admitted', [], { maxBytes: 16384 });
    this.waitEach = this.room.makeState<boolean>('wait-each', false);
    this.accountNames = this.room.makeState<boolean>('account-names', false);
    this.deck = this.room.makeState<string | null>('deck', null);
    this.side = this.room.makeAction<{ iv: string; c: string }>('s');
    this.hostCmd = this.room.makeAction<{ type: 'mute' | 'lower-hand' }>('host-cmd');
    this.react = this.room.makeAction<{ emoji: string }>('react');
    this.shot = this.room.makeAction<{ how: string }>('shot');
    this.forward = this.room.makeAction<{ of: string; on: boolean; screen?: boolean }>('fwd');
    this.game = this.room.makeAction<{ g: string; d: JsonValue }>('game');
    this.gift = this.room.makeAction<{ code: string; revoke?: boolean }>('gift');
    this.notes = this.room.makeAction<NoteMsg>('notes');
    this.scribe = this.room.makeAction<ScribeMsg>('scribe');
  }

  async start(): Promise<void> {
    await this.room.ready;
    const self = await this.room.getSelf();
    this.selfId = self.userId;
  }

  /** userIds connected right now (not removed), including this device, waiting or not. */
  present(): Set<string> {
    const removed = new Set(this.removed.get());
    const ids = new Set(Object.keys(this.room.getUsers()).filter((id) => !removed.has(id)));
    if (this.selfId) ids.add(this.selfId);
    return ids;
  }

  /**
   * Whether someone is in the waiting room: it is on, the captain is here to let them in, and they are not
   * the captain or already let in. With no captain present nobody waits, so a room is never locked shut.
   */
  isWaiting(userId: string): boolean {
    if (!userId || this.waitingRoom.get() !== true) return false;
    const h = this.host.get();
    if (!h || userId === h || !this.present().has(h)) return false;
    return !this.admitted.get().includes(userId);
  }

  /** People waiting to be let in, for the captain. */
  waiting(): string[] {
    return [...this.present()].filter((id) => id !== this.selfId && this.isWaiting(id));
  }

  /**
   * userIds in the room, including this device. People in the waiting room are left out, and while this
   * device waits it sees only itself, so nobody sees or hears anyone across the waiting room.
   */
  online(): Set<string> {
    const ids = this.present();
    if (this.selfId && this.isWaiting(this.selfId)) return new Set([this.selfId]);
    for (const id of ids) if (id !== this.selfId && this.isWaiting(id)) ids.delete(id);
    return ids;
  }

  peerIdsOf(userId: string): string[] {
    const peers = this.room.getPeers();
    return (this.room.getUsers()[userId]?.peerIds ?? []).filter((p) => p in peers);
  }

  userOfPeer(peerId: string): string | null {
    return this.room.getPeers()[peerId]?.userId ?? null;
  }

  isHost(): boolean {
    return !!this.selfId && this.host.get() === this.selfId;
  }

  /** The captain, or anyone while the captain lets everyone add movies. */
  mayAddMovie(): boolean {
    return !!this.selfId && (this.isHost() || this.everyoneAdds.get() !== false);
  }

  hostOnline(): boolean {
    const h = this.host.get();
    return !!h && this.present().has(h);
  }

  /** Host, the person who presented the movie, everyone when shared, or people the host picked can play, pause and seek. */
  canControl(userId = this.selfId): boolean {
    if (!userId) return false;
    if (this.host.get() === userId) return true;
    if (this.movie.get()?.by === userId) return true;
    const c = this.control.get();
    return c.everyone || c.users.includes(userId);
  }

  /** Measures how far someone's clock is from ours (theirs minus local, ms). */
  async clockOffsetTo(userId: string | null): Promise<number> {
    if (!userId || userId === this.selfId) return 0;
    const peer = this.peerIdsOf(userId)[0];
    if (!peer) return 0;
    let best = { rtt: Infinity, offset: 0 };
    for (let i = 0; i < 5; i++) {
      const t0 = Date.now();
      try {
        const hostNow = await this.clock.request(null, { target: peer, timeoutMs: 4000 });
        const t1 = Date.now();
        const rtt = t1 - t0;
        if (rtt < best.rtt) best = { rtt, offset: hostNow - (t0 + rtt / 2) };
      } catch {
        // one bad sample is fine
      }
    }
    return Number.isFinite(best.rtt) ? best.offset : 0;
  }

  leave(): Promise<void> {
    return this.room.leave();
  }
}
