// The room: who is here, who is host, what movie, where playback is, chat,
// and the piece requests. Connections are browser to browser; free public
// Nostr relays are only used so browsers can find each other.

import { joinRoom, type Room, type SharedState, type UserState, type MessageAction, type RequestAction } from 'trystero';
import type { MovieMeta } from './sources';
import type { Range } from './transfer';

const APP_ID = 'p2p-watch-party-v1';

export interface Profile {
  name: string;
  movieId: string | null;
  full: boolean;
  ranges: Range[];
  cam: boolean;
  mic: boolean;
}

export interface Playback {
  playing: boolean;
  pos: number;
  at: number; // host clock, ms
  seq: number;
}

export interface ChatMessage {
  text: string;
  ts: number;
}

export interface PieceRequest {
  movieId: string;
  index: number;
}

function turnConfig() {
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

export class Party {
  readonly room: Room;
  readonly host: SharedState<string | null>;
  readonly movie: SharedState<MovieMeta | null>;
  readonly playback: SharedState<Playback | null>;
  readonly profiles: UserState<Profile | null>;
  readonly chat: MessageAction<ChatMessage>;
  readonly piece: RequestAction<PieceRequest, ArrayBuffer>;
  readonly clock: RequestAction<null, number>;
  selfId = '';

  constructor(readonly roomId: string) {
    this.room = joinRoom({ appId: APP_ID, password: roomId, turnConfig: turnConfig() }, roomId);
    this.host = this.room.makeState<string | null>('host', null);
    this.movie = this.room.makeState<MovieMeta | null>('movie', null, { maxBytes: 4096 });
    this.playback = this.room.makeState<Playback | null>('playback', null);
    this.profiles = this.room.makeUserState<Profile | null>('profile', null, { maxBytes: 16384 });
    this.chat = this.room.makeAction<ChatMessage>('chat');
    this.piece = this.room.makeAction<PieceRequest, ArrayBuffer>('piece', { kind: 'request' });
    this.clock = this.room.makeAction<null, number>('clock', { kind: 'request' });
    this.clock.onRequest(() => Date.now());
  }

  async start(): Promise<void> {
    await this.room.ready;
    const self = await this.room.getSelf();
    this.selfId = self.userId;
  }

  /** userIds currently connected, including this device. */
  online(): Set<string> {
    const ids = new Set(Object.keys(this.room.getUsers()));
    if (this.selfId) ids.add(this.selfId);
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

  hostOnline(): boolean {
    const h = this.host.get();
    return !!h && this.online().has(h);
  }

  /** Measures how far the host's clock is from ours (host minus local, ms). */
  async hostClockOffset(): Promise<number> {
    const hostId = this.host.get();
    if (!hostId || hostId === this.selfId) return 0;
    const peer = this.peerIdsOf(hostId)[0];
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
