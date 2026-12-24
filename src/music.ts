// Music for the visualizer's menu: free songs everyone hears (Audius), and the rules for letting friends use the
// Spotify of whoever runs the visualizer. Friends never get the Spotify login: they send a request, that person's
// browser checks it against the short list here, asks Spotify itself, and sends back only names and pictures.

import type { JsonValue } from 'trystero';

/** Audius: artists put their own songs there for anyone to play. No key, and sites may read the sound. */
const AUDIUS = 'https://api.audius.co/v1';
const APP = 'app_name=OnePieceIt';

export type FreeSong = {
  id: string;
  title: string;
  artist: string;
  cover: string;
  thumb: string;
  /** Milliseconds. */
  duration: number;
};

interface RawTrack {
  id?: string;
  title?: string;
  duration?: number;
  user?: { name?: string };
  artwork?: Record<string, unknown> | null;
  access?: { stream?: boolean };
  is_stream_gated?: boolean;
  is_streamable?: boolean;
}

const picture = (u: unknown): string => (typeof u === 'string' && u.startsWith('https://') ? u : '');

function toSong(t: RawTrack | null | undefined): FreeSong | null {
  if (!t || typeof t.id !== 'string' || !/^[A-Za-z0-9]{3,16}$/.test(t.id) || typeof t.title !== 'string') return null;
  if (t.access?.stream === false || t.is_stream_gated || t.is_streamable === false) return null; // only for paying fans
  return {
    id: t.id,
    title: t.title.replace(/\s+/g, ' ').trim().slice(0, 120),
    artist: String(t.user?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80),
    cover: picture(t.artwork?.['480x480']) || picture(t.artwork?.['150x150']),
    thumb: picture(t.artwork?.['150x150']),
    duration: (Number(t.duration) || 0) * 1000,
  };
}

const known = new Map<string, FreeSong>();

async function audius<T>(path: string): Promise<T> {
  const res = await fetch(`${AUDIUS}${path}${path.includes('?') ? '&' : '?'}${APP}`, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`The free music library answered ${res.status}. Try again in a moment.`);
  return ((await res.json()) as { data: T }).data;
}

/** Free songs that match, or this week's most played ones when there are no words. */
export async function findSongs(words: string): Promise<FreeSong[]> {
  const q = words.trim().slice(0, 80);
  const list = await audius<RawTrack[]>(q ? `/tracks/search?query=${encodeURIComponent(q)}&limit=20` : '/tracks/trending?time=week&limit=25');
  const songs = (Array.isArray(list) ? list : []).map(toSong).filter((s): s is FreeSong => !!s);
  for (const s of songs) known.set(s.id, s);
  return songs;
}

export async function songById(id: string): Promise<FreeSong> {
  const have = known.get(id);
  if (have) return have;
  const song = toSong(await audius<RawTrack>(`/tracks/${encodeURIComponent(id)}`));
  if (!song) throw new Error('That song is not free to play any more. Pick another one.');
  known.set(id, song);
  return song;
}

export const songLink = (id: string): string => `${AUDIUS}/tracks/${id}/stream?${APP}`;

/** The song behind a link made by songLink, or null for any other link. */
export function songIdOf(link: string | undefined): string | null {
  return /^https:\/\/api\.audius\.co\/v1\/tracks\/([A-Za-z0-9]{3,16})\/stream\?app_name=OnePieceIt$/.exec(link ?? '')?.[1] ?? null;
}

// ---------- Spotify, through the person who runs the visualizer ----------

export type DjAsk = { m: 'GET' | 'PUT' | 'POST'; p: string; b?: JsonValue };
/** Why it did not work: closed (they keep it to themselves), away, no device, needs Premium, connect again, too many, or refused. */
export type DjWhy = 'closed' | 'away' | 'device' | 'premium' | 'again' | 'busy' | 'no';
export type DjAnswer = { s: number; j?: JsonValue; why?: DjWhy };

const ID = '[A-Za-z0-9]{10,40}';
const URI = new RegExp(`^spotify:(track|episode|album|artist|playlist):${ID}$`);
const READ = new RegExp(`^/(me/player/queue|me/playlists|me/tracks|me/player/recently-played|search|playlists/${ID}/(items|tracks))$`);
const WRITE: Record<string, RegExp> = { PUT: /^\/me\/player\/(play|pause|shuffle)$/, POST: /^\/me\/player\/(next|previous|queue)$/ };
/** What each request may carry in its address. Anything else is dropped (a device id, for one). */
const PARAMS = new Set(['limit', 'offset', 'before', 'after', 'type', 'q', 'state', 'uri']);

function cleanBody(b: unknown): JsonValue | undefined {
  if (!b || typeof b !== 'object') return undefined;
  const from = b as Record<string, unknown>;
  const out: Record<string, JsonValue> = {};
  if (typeof from.context_uri === 'string' && URI.test(from.context_uri)) out.context_uri = from.context_uri;
  if (Array.isArray(from.uris)) out.uris = from.uris.filter((u): u is string => typeof u === 'string' && URI.test(u)).slice(0, 100);
  const at = from.offset as { uri?: unknown; position?: unknown } | undefined;
  if (typeof at?.uri === 'string' && URI.test(at.uri)) out.offset = { uri: at.uri };
  else if (Number.isInteger(at?.position) && Number(at?.position) >= 0) out.offset = { position: Number(at?.position) };
  return out.context_uri || (Array.isArray(out.uris) && out.uris.length) ? out : undefined;
}

/** A request for Spotify, rebuilt from only the parts the music menu needs, or null when it is not one of them. */
export function cleanAsk(raw: unknown): DjAsk | null {
  const a = raw as { m?: unknown; p?: unknown; b?: unknown } | null;
  if (!a || typeof a.p !== 'string' || a.p.length > 600 || !a.p.startsWith('/')) return null;
  const cut = a.p.indexOf('?');
  const path = cut < 0 ? a.p : a.p.slice(0, cut);
  const method = a.m === undefined ? 'GET' : a.m;
  if (method !== 'GET' && method !== 'PUT' && method !== 'POST') return null;
  if (method === 'GET' ? !READ.test(path) : !WRITE[method].test(path)) return null;
  const params = new URLSearchParams();
  for (const [k, v] of new URLSearchParams(cut < 0 ? '' : a.p.slice(cut + 1))) if (PARAMS.has(k)) params.set(k, v.slice(0, 200));
  if (path === '/me/player/queue' && method === 'POST' && !URI.test(params.get('uri') ?? '')) return null;
  const q = params.toString();
  const body = path === '/me/player/play' ? cleanBody(a.b) : undefined;
  if (path === '/me/player/play' && a.b !== undefined && a.b !== null && !body) return null;
  return { m: method, p: path + (q ? `?${q}` : ''), ...(body === undefined ? {} : { b: body }) };
}

const KEEP = new Set([
  'items', 'next', 'queue', 'track', 'item', 'id', 'uri', 'name', 'type', 'is_local', 'duration_ms', 'artists', 'album', 'images', 'url',
  'total', 'tracks', 'albums', 'playlists', 'show', 'owner', 'display_name',
]);

/** Spotify's answer without everything the menu does not show: smaller, and nothing about the account goes to friends. */
export function slim(v: unknown, forFriend: boolean, key = '', depth = 0): JsonValue {
  if (depth > 9) return null;
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
  if (Array.isArray(v)) {
    let list: unknown[] = v;
    if (key === 'images' && list.length > 2) list = [list[0], list[list.length - 1]];
    // Playlists marked private stay with their owner
    if (forFriend && key === 'items') list = list.filter((x) => (x as { public?: unknown } | null)?.public !== false);
    return list.map((x) => slim(x, forFriend, '', depth + 1));
  }
  if (!v || typeof v !== 'object') return null;
  // Whose playlist it is: only the name people see, not their account's id
  if (key === 'owner') return { display_name: slim((v as { display_name?: unknown }).display_name, forFriend) };
  const out: Record<string, JsonValue> = {};
  for (const [k, x] of Object.entries(v)) if (KEEP.has(k)) out[k] = slim(x, forFriend, k, depth + 1);
  return out;
}

/** Keeps one person from using up the other's Spotify allowance: at most `most` requests in any half minute. */
export class Turnstile {
  private readonly log = new Map<string, number[]>();
  private readonly most: number;
  constructor(most: number) {
    this.most = most;
  }
  pass(who: string): boolean {
    const now = Date.now();
    const mine = (this.log.get(who) ?? []).filter((t) => now - t < 30_000);
    const ok = mine.length < this.most;
    if (ok) mine.push(now);
    this.log.set(who, mine);
    return ok;
  }
}
