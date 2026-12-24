// Spotify for the visualizer, optional: whoever runs it connects their own Spotify, and this reads which song is playing.
// The login is PKCE (no secret anywhere) and stays in this browser. Only the song's name, artist, cover and position
// are passed to the room (NowPlaying), with the next few songs. Play, pause and skip on Earthrise go to their Spotify
// (Spotify allows that for Premium accounts). Spotify does not give websites its sound. When they let everyone control
// the visualizer, friends' requests run here too, one by one, after the check in music.ts.

import { slim, type DjAnswer, type DjAsk } from './music';

/** Public app id, the same one the Earthrise web link uses. Not a secret: it is part of every Spotify login address. */
const CLIENT_ID = '5eae3d5d4aed429daabfca97e4720896';
const LIBRARY = ['user-read-recently-played', 'playlist-read-private', 'playlist-read-collaborative', 'user-library-read'];
const SCOPES = `user-read-currently-playing user-read-playback-state user-modify-playback-state ${LIBRARY.join(' ')}`;
const TOKEN_KEY = 'opi-spotify';
const LOGIN_KEY = 'opi-spotify-login';
/** public/spotify.html leaves Spotify's answer here, and the room picks it up. */
const ANSWER_KEY = 'opi-spotify-answer';

export interface SpotifySong {
  id: string;
  title: string;
  artist: string;
  album: string;
  cover: string;
  /** Milliseconds. */
  duration: number;
  pos: number;
  playing: boolean;
}

interface Token {
  access: string;
  refresh: string;
  exp: number;
  /** What the person agreed to. Missing on logins from before the music menu. */
  scope?: string;
}

let token: Token | null = readToken();
let refreshing: Promise<void> | null = null;
let waitUntil = 0;

function readToken(): Token | null {
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null') as Token | null;
    return t && typeof t.refresh === 'string' && typeof t.access === 'string' ? t : null;
  } catch {
    return null;
  }
}

function b64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function redirectUri(): string {
  return new URL('spotify.html', document.baseURI.split(/[?#]/)[0]).href;
}

export function spotifyOn(): boolean {
  return !!token;
}

/** Whether this login may read playlists, liked and recent songs. An older one has to connect again. */
export function spotifyLibrary(): boolean {
  const have = (token?.scope ?? '').split(' ');
  return !!token && LIBRARY.every((s) => have.includes(s));
}

export function spotifyOff(): void {
  token = null;
  localStorage.removeItem(TOKEN_KEY);
}

async function askToken(body: Record<string, string>): Promise<void> {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...body }),
  });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string };
  if (!res.ok || !j.access_token) {
    if (j.error === 'invalid_grant') spotifyOff();
    throw new Error(j.error_description || j.error || `HTTP ${res.status}`);
  }
  token = { access: j.access_token, refresh: j.refresh_token || token?.refresh || '', exp: Date.now() + (j.expires_in ?? 3600) * 1000, scope: j.scope ?? token?.scope };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
}

/**
 * Opens Spotify's own login in a small window, so the room stays open behind it. Call it straight from a click.
 * Resolves true once connected, false when the person closed the window or said no.
 */
export async function connectSpotify(): Promise<boolean> {
  const win = window.open('about:blank', 'opi-spotify', 'popup,width=480,height=760');
  if (!win) throw new Error('The browser blocked the Spotify window. Allow pop-ups for this site and try again.');
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const state = b64url(crypto.getRandomValues(new Uint8Array(12)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  localStorage.removeItem(ANSWER_KEY);
  sessionStorage.setItem(LOGIN_KEY, state);
  win.location.href = `https://accounts.spotify.com/authorize?${new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    scope: SCOPES,
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
  })}`;
  // The answer comes back through localStorage: Spotify's pages may cut the link between the two windows, which also
  // makes win.closed unreliable, so this waits for the answer and gives up after five minutes.
  const until = Date.now() + 5 * 60_000;
  let answer: string | null = null;
  while (!answer && Date.now() < until && sessionStorage.getItem(LOGIN_KEY) === state) {
    await new Promise((r) => setTimeout(r, 400));
    answer = localStorage.getItem(ANSWER_KEY);
  }
  localStorage.removeItem(ANSWER_KEY);
  if (!answer) return false;
  const q = new URLSearchParams(answer);
  if (q.get('state') !== state) throw new Error('That login did not come from this room. Try again.');
  const code = q.get('code');
  if (!code) return false;
  await askToken({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(), code_verifier: verifier });
  return true;
}

async function access(): Promise<string | null> {
  if (!token) return null;
  if (Date.now() > token.exp - 60_000) {
    refreshing ??= askToken({ grant_type: 'refresh_token', refresh_token: token.refresh }).finally(() => (refreshing = null));
    await refreshing;
  }
  return token?.access ?? null;
}

interface RawItem {
  id?: string;
  uri?: string;
  name?: string;
  duration_ms?: number;
  artists?: Array<{ name: string }>;
  show?: { name: string };
  images?: Array<{ url: string }>;
  album?: { name: string; images?: Array<{ url: string }> };
}

/** What Spotify is playing now, null for nothing, or undefined when it can't say right now (keep what you had). */
export async function spotifySong(): Promise<SpotifySong | null | undefined> {
  if (Date.now() < waitUntil) return undefined;
  const t = await access();
  if (!t) return null;
  const sent = performance.now();
  const res = await fetch('https://api.spotify.com/v1/me/player?additional_types=track,episode', { headers: { Authorization: `Bearer ${t}` } });
  if (res.status === 204) return null;
  if (res.status === 401 && token) token.exp = 0; // renewed on the next look
  if (res.status === 429) waitUntil = Date.now() + (Number(res.headers.get('Retry-After')) || 5) * 1000;
  if (res.status === 403) throw new Error('Spotify says this account is not on the app’s list yet.');
  if (!res.ok) return undefined;
  const j = (await res.json()) as { item?: RawItem | null; is_playing?: boolean; progress_ms?: number };
  const it = j.item;
  if (!it) return null;
  const playing = !!j.is_playing;
  return {
    id: it.id || it.uri || it.name || '',
    title: it.name ?? '',
    artist: it.artists?.map((a) => a.name).join(', ') ?? it.show?.name ?? '',
    album: it.album?.name ?? '',
    cover: (it.album?.images ?? it.images)?.[0]?.url ?? '',
    duration: it.duration_ms ?? 0,
    pos: (j.progress_ms ?? 0) + (playing ? (performance.now() - sent) / 2 : 0),
    playing,
  };
}

/** The next few songs in the captain's Spotify queue. */
export async function spotifyNext(): Promise<{ title: string; artist: string; cover: string }[]> {
  const t = await access();
  if (!t || Date.now() < waitUntil) return [];
  const res = await fetch('https://api.spotify.com/v1/me/player/queue', { headers: { Authorization: `Bearer ${t}` } });
  if (!res.ok) return [];
  const j = (await res.json().catch(() => ({}))) as { queue?: RawItem[] };
  return (j.queue ?? []).slice(0, 6).map((it) => ({
    title: (it.name ?? '').slice(0, 120),
    artist: (it.artists?.map((a) => a.name).join(', ') ?? it.show?.name ?? '').slice(0, 120),
    cover: (it.album?.images ?? it.images)?.at(-1)?.url ?? '',
  }));
}

const API = 'https://api.spotify.com/v1';

/**
 * One request to this person's own Spotify, already checked by cleanAsk in music.ts. The answer keeps only what the
 * music menu shows. Picking a song with no Spotify awake uses the first device Spotify knows.
 */
export async function spotifyCall(ask: DjAsk, forFriend: boolean, retried = false): Promise<DjAnswer> {
  if (Date.now() < waitUntil) return { s: 429, why: 'busy' };
  const t = await access().catch(() => null);
  if (!t) return { s: 401, why: token ? 'no' : 'again' };
  const send = (path: string): Promise<Response> =>
    fetch(API + path, {
      method: ask.m,
      headers: { Authorization: `Bearer ${t}`, ...(ask.b === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(ask.b === undefined ? {} : { body: JSON.stringify(ask.b) }),
    });
  let res = await send(ask.p);
  if (res.status === 401 && token && !retried) {
    token.exp = 0; // renewed, then asked once more
    return spotifyCall(ask, forFriend, true);
  }
  if (res.status === 404 && ask.p.startsWith('/me/player/play')) {
    const found = await fetch(`${API}/me/player/devices`, { headers: { Authorization: `Bearer ${t}` } });
    const list = found.ok ? ((await found.json().catch(() => ({}))) as { devices?: Array<{ id?: string; is_restricted?: boolean }> }).devices : [];
    const device = list?.find((d) => d.id && !d.is_restricted)?.id;
    if (device) res = await send(`${ask.p}?device_id=${encodeURIComponent(device)}`);
  }
  if (res.ok) return { s: res.status, j: ask.m === 'GET' ? slim(await res.json().catch(() => null), forFriend) : null };
  if (res.status === 429) {
    waitUntil = Date.now() + (Number(res.headers.get('Retry-After')) || 5) * 1000;
    return { s: 429, why: 'busy' };
  }
  if (res.status === 404 && ask.m !== 'GET') return { s: 404, why: 'device' };
  const j = (await res.json().catch(() => ({}))) as { error?: { message?: string; reason?: string } };
  if (j.error?.reason === 'PREMIUM_REQUIRED') return { s: res.status, why: 'premium' };
  if (/scope/i.test(j.error?.message ?? '')) return { s: res.status, why: 'again' };
  return { s: res.status, why: 'no' };
}
