// Sending the movie ahead: pieces are fetched from any device that has them,
// saved in browser storage, and handed to the player as it asks for them.

import type { MovieMeta } from './sources';

export type Range = [number, number]; // inclusive chunk indexes

class StorageClient {
  private made: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

  /** Started the first time a movie is saved or looked up: most visitors to the front page never need it. */
  private get worker(): Worker {
    if (this.made) return this.made;
    const worker = new Worker(new URL('./storage.worker.ts', import.meta.url), { type: 'module' });
    this.made = worker;
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; data?: unknown; error?: string }>) => {
      const p = this.pending.get(e.data.id);
      if (!p) return;
      this.pending.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data.data);
      else p.reject(new Error(e.data.error ?? 'Storage error'));
    };
    worker.onerror = (e) => {
      const err = new Error(`Storage worker crashed: ${e.message}`);
      for (const p of this.pending.values()) p.reject(err);
      this.pending.clear();
    };
    return worker;
  }

  call<T>(msg: Record<string, unknown>, transfer: Transferable[] = []): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.worker.postMessage({ ...msg, id }, transfer);
    });
  }
}

const storage = new StorageClient();

function bitsKey(id: string): string {
  return `wp-bits-${id}`;
}

const SAVED_KEY = 'wp-saved';
const KEEP_FOR_MS = 6 * 60 * 60 * 1000;

interface SavedInfo {
  id: string;
  room: string;
  t: number;
}

const LIBRARY_KEY = 'wp-library';
const KEEP_KEY = 'opi-keep-movies';

/** What this device knows about each movie it saved: the files themselves only carry the id. */
interface LibraryEntry {
  name: string;
  size: number;
  chunkSize: number;
  t: number; // last used
  copied?: boolean; // copied into the folder the person picked
}

function readLibrary(): Record<string, LibraryEntry> {
  try {
    const lib = JSON.parse(localStorage.getItem(LIBRARY_KEY) ?? '{}') as Record<string, LibraryEntry>;
    return lib && typeof lib === 'object' ? lib : {};
  } catch {
    return {};
  }
}

function writeLibrary(lib: Record<string, LibraryEntry>): void {
  try {
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(lib));
  } catch {
    // the list is a convenience; the files are still there
  }
}

/** "Keep downloaded movies": on keeps every movie until it is deleted; off keeps only the latest, for 6 hours. */
export function keepMovies(): boolean {
  return localStorage.getItem(KEEP_KEY) === 'on';
}

export function setKeepMovies(on: boolean): void {
  localStorage.setItem(KEEP_KEY, on ? 'on' : 'off');
}

function markSaved(meta: MovieMeta, room: string): void {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify({ id: meta.id, room, t: Date.now() } satisfies SavedInfo));
  } catch {
    // Cleanup just falls back to deleting on the next visit.
  }
  const lib = keepMovies() ? readLibrary() : {};
  lib[meta.id] = { ...lib[meta.id], name: meta.name, size: meta.size, chunkSize: meta.chunkSize, t: Date.now() };
  writeLibrary(lib);
}

/** A movie saved on this device, for the Downloads list. */
export interface SavedMovie {
  id: string;
  name: string;
  size: number;
  /** bytes it takes on disk now */
  onDisk: number;
  /** how much of it is here, 0 to 1 */
  have: number;
  t: number;
  copied: boolean;
}

function haveOf(id: string, entry: LibraryEntry | undefined): number {
  if (!entry || !entry.size || !entry.chunkSize) return 0;
  const count = Math.ceil(entry.size / entry.chunkSize);
  const bits = decodeBits(localStorage.getItem(bitsKey(id)) ?? '', Math.ceil(count / 8));
  if (!bits) return 0;
  let n = 0;
  for (let i = 0; i < count; i++) if (bits[i >> 3] & (1 << (i & 7))) n++;
  return n / count;
}

/** Every movie saved on this device, newest first. */
export async function listSavedMovies(): Promise<SavedMovie[]> {
  const files = await storage.call<Array<{ name: string; size: number }>>({ op: 'list' });
  const lib = readLibrary();
  return files
    .map(({ name, size }) => {
      const entry = lib[name];
      return { id: name, name: entry?.name ?? 'A movie', size: entry?.size ?? size, onDisk: size, have: haveOf(name, entry), t: entry?.t ?? 0, copied: !!entry?.copied };
    })
    .sort((a, b) => b.t - a.t);
}

/** Deletes one saved movie. */
export async function removeSavedMovie(id: string): Promise<void> {
  await storage.call({ op: 'remove', name: id });
  localStorage.removeItem(bitsKey(id));
  const lib = readLibrary();
  delete lib[id];
  writeLibrary(lib);
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED_KEY) ?? 'null') as SavedInfo | null;
    if (saved?.id === id) localStorage.removeItem(SAVED_KEY);
  } catch {
    localStorage.removeItem(SAVED_KEY);
  }
}

/** Copies one saved movie into a folder on this PC, under fileName. */
export async function copySavedMovie(id: string, dir: FileSystemDirectoryHandle, fileName: string): Promise<void> {
  await storage.call({ op: 'copyTo', name: id, dir, fileName });
  const lib = readLibrary();
  if (lib[id]) {
    lib[id].copied = true;
    writeLibrary(lib);
  }
}

/** Deletes every movie this site saved on this device. */
export async function deleteSavedMovies(): Promise<void> {
  await storage.call({ op: 'close' });
  await storage.call({ op: 'prune', keep: '' });
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (key === SAVED_KEY || key === LIBRARY_KEY || key?.startsWith('wp-bits-')) localStorage.removeItem(key);
  }
}

/**
 * Run when the site opens. The latest movie is kept for 6 hours after it was
 * last used, in any room (a new room playing the same movie picks it back up,
 * because movies are recognised by their content). Older ones are deleted.
 */
export async function cleanupSavedMovies(): Promise<void> {
  // Nothing was ever saved here: no need to start the storage worker just to look
  if (!Object.keys(localStorage).some((k) => k === SAVED_KEY || k === LIBRARY_KEY || k.startsWith('wp-bits-'))) return;
  let saved: SavedInfo | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(SAVED_KEY) ?? 'null') as SavedInfo | null;
  } catch {
    saved = null;
  }
  if (keepMovies()) return; // kept until the person deletes them on the Downloads page
  if (saved && Date.now() - saved.t < KEEP_FOR_MS) return;
  await deleteSavedMovies();
}

function encodeBits(bits: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bits.length; i += 0x8000) s += String.fromCharCode(...bits.subarray(i, i + 0x8000));
  return btoa(s);
}

function decodeBits(text: string, length: number): Uint8Array | null {
  try {
    const raw = atob(text);
    if (raw.length !== length) return null;
    const out = new Uint8Array(length);
    for (let i = 0; i < length; i++) out[i] = raw.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** Pieces a memory-only store (a TV) keeps: this many behind the playing spot, the rest ahead. */
export const WINDOW_CHUNKS = 96;
const WINDOW_BEHIND = 24;

export class ChunkStore {
  readonly count: number;
  /** Memory-only: nothing goes to disk, and only a window around the playing spot is kept (a Fire TV Stick
   *  has about 1.5 GB free, too little for a whole movie). Null for the normal saved-to-disk store. */
  private mem: Map<number, ArrayBuffer> | null = null;
  /** The piece being played, set by the downloader; the memory window keeps the pieces around it. */
  focus = 0;
  private bits: Uint8Array;
  private haveCount = 0;
  private saveTimer: number | null = null;
  private closed = false;

  private constructor(
    readonly meta: MovieMeta,
    private readonly room: string,
  ) {
    this.count = Math.ceil(meta.size / meta.chunkSize);
    this.bits = new Uint8Array(Math.ceil(this.count / 8));
  }

  static async open(meta: MovieMeta, room: string, memoryOnly = false): Promise<ChunkStore> {
    const store = new ChunkStore(meta, room);
    if (memoryOnly) {
      store.mem = new Map();
      return store;
    }
    markSaved(meta, room);
    const keep = keepMovies();
    if (!keep) await storage.call({ op: 'prune', keep: meta.id });
    const { size } = await storage.call<{ size: number }>({ op: 'open', name: meta.id });
    const saved = size > 0 ? localStorage.getItem(bitsKey(meta.id)) : null;
    const bits = saved ? decodeBits(saved, store.bits.length) : null;
    if (bits) {
      store.bits = bits;
      for (let i = 0; i < store.count; i++) if (store.has(i)) store.haveCount++;
    }
    // Drop saved progress for other movies, unless every movie is being kept.
    for (let i = keep ? -1 : localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith('wp-bits-') && key !== bitsKey(meta.id)) localStorage.removeItem(key);
    }
    return store;
  }

  chunkLength(i: number): number {
    return Math.min(this.meta.chunkSize, this.meta.size - i * this.meta.chunkSize);
  }

  has(i: number): boolean {
    return (this.bits[i >> 3] & (1 << (i & 7))) !== 0;
  }

  get memoryOnly(): boolean {
    return this.mem !== null;
  }

  /** Whether piece i is one the memory window wants (always true when saving to disk). */
  wants(i: number): boolean {
    if (!this.mem) return true;
    return i >= this.focus - WINDOW_BEHIND && i < this.focus + WINDOW_CHUNKS - WINDOW_BEHIND;
  }

  get complete(): boolean {
    return this.haveCount === this.count;
  }

  get fraction(): number {
    return this.count ? this.haveCount / this.count : 0;
  }

  async put(i: number, data: ArrayBuffer): Promise<void> {
    if (this.closed || this.has(i)) return;
    if (data.byteLength !== this.chunkLength(i)) throw new Error(`Piece ${i} has the wrong size`);
    if (this.mem) {
      this.mem.set(i, data);
      this.bits[i >> 3] |= 1 << (i & 7);
      this.haveCount++;
      this.trim();
      return;
    }
    await storage.call({ op: 'write', offset: i * this.meta.chunkSize, data }, [data]);
    if (this.closed || this.has(i)) return;
    this.bits[i >> 3] |= 1 << (i & 7);
    this.haveCount++;
    this.scheduleSave();
  }

  /** Drops the pieces furthest from the playing spot until the memory window fits. */
  private trim(): void {
    const mem = this.mem;
    if (!mem || mem.size <= WINDOW_CHUNKS) return;
    const order = [...mem.keys()].sort((a, b) => this.distance(b) - this.distance(a));
    for (const i of order) {
      if (mem.size <= WINDOW_CHUNKS) break;
      mem.delete(i);
      this.bits[i >> 3] &= ~(1 << (i & 7));
      this.haveCount--;
    }
  }

  /** How far piece i is from the window: ahead counts less than behind, so read-ahead is kept longest. */
  private distance(i: number): number {
    return i < this.focus ? (this.focus - i) * 3 : i - this.focus;
  }

  /** Reads bytes that are already saved. Caller makes sure the pieces are present. */
  read(offset: number, length: number): Promise<ArrayBuffer> {
    if (this.mem) {
      const cs = this.meta.chunkSize;
      const out = new Uint8Array(length);
      let at = 0;
      while (at < length) {
        const pos = offset + at;
        const i = Math.floor(pos / cs);
        const piece = this.mem.get(i);
        if (!piece) return Promise.reject(new Error(`Piece ${i} is no longer here`));
        const from = pos - i * cs;
        const n = Math.min(length - at, piece.byteLength - from);
        out.set(new Uint8Array(piece, from, n), at);
        at += n;
      }
      return Promise.resolve(out.buffer);
    }
    return storage.call<ArrayBuffer>({ op: 'read', offset, length });
  }

  /** Contiguous chunks present starting at chunk i. */
  runFrom(i: number): number {
    let n = 0;
    while (i + n < this.count && this.has(i + n)) n++;
    return n;
  }

  ranges(limit = 200): Range[] {
    const out: Range[] = [];
    let start = -1;
    for (let i = 0; i <= this.count; i++) {
      const present = i < this.count && this.has(i);
      if (present && start < 0) start = i;
      if (!present && start >= 0) {
        out.push([start, i - 1]);
        start = -1;
        if (out.length >= limit) break;
      }
    }
    return out;
  }

  private scheduleSave(): void {
    if (this.saveTimer !== null) return;
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      this.saveNow();
    }, 2000);
  }

  saveNow(): void {
    if (this.closed || this.mem) return;
    markSaved(this.meta, this.room);
    try {
      localStorage.setItem(bitsKey(this.meta.id), encodeBits(this.bits));
    } catch {
      // Progress just won't survive a reload; the pieces themselves are safe.
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.saveNow();
    this.closed = true;
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    if (this.mem) {
      this.mem.clear();
      return;
    }
    await storage.call({ op: 'close' }).catch(() => undefined);
  }
}

export interface Holder {
  peerId: string;
  full: boolean;
}

export type FetchPiece = (peerId: string, index: number) => Promise<ArrayBuffer>;

const MAX_TOTAL = 8;
/** Background read-ahead never takes every slot, so the part on screen can always jump the queue. */
const MAX_BACKGROUND = 4;
const MAX_PER_PEER = 4;
const RETRY_AFTER_MS = 4000;

export class Downloader {
  private inflight = new Map<number, string>();
  private perPeer = new Map<string, number>();
  private urgent: number[] = [];
  private waiters = new Map<number, Array<{ resolve: () => void; reject: (e: Error) => void }>>();
  private failed = new Map<string, number>(); // `${peer}:${index}` -> time
  private cursor = 0;
  private stopped = false;
  private bytesLog: Array<[number, number]> = [];
  onProgress: () => void = () => undefined;
  onError: (message: string) => void = () => undefined;

  constructor(
    readonly store: ChunkStore,
    private readonly holders: (index: number) => Holder[],
    private readonly fetchPiece: FetchPiece,
  ) {}

  /** Bytes per second over the last few seconds. */
  get rate(): number {
    const now = performance.now();
    this.bytesLog = this.bytesLog.filter(([t]) => now - t < 5000);
    const total = this.bytesLog.reduce((n, [, b]) => n + b, 0);
    return total / 5;
  }

  ensure(i: number): Promise<void> {
    if (this.store.has(i)) return Promise.resolve();
    if (this.stopped) return Promise.reject(new Error('Download stopped'));
    this.urgent = [i, ...this.urgent.filter((u) => u !== i)].slice(0, 24);
    const p = new Promise<void>((resolve, reject) => {
      const list = this.waiters.get(i) ?? [];
      list.push({ resolve, reject });
      this.waiters.set(i, list);
    });
    this.pump();
    return p;
  }

  /** Bytes for the player. Waits for missing pieces and moves read-ahead here. */
  async readRange(offset: number, length: number): Promise<ArrayBuffer> {
    const cs = this.store.meta.chunkSize;
    const first = Math.floor(offset / cs);
    const last = Math.floor((offset + length - 1) / cs);
    this.cursor = first;
    this.store.focus = first;
    const need: Promise<void>[] = [];
    for (let i = last; i >= first; i--) need.push(this.ensure(i));
    await Promise.all(need);
    return this.store.read(offset, length);
  }

  pump(): void {
    if (this.stopped || this.store.complete) return;
    let scanned = 0;
    while (this.inflight.size < MAX_TOTAL && scanned < 64) {
      const next = this.pickNext(scanned);
      if (next === null) return;
      scanned = next.scanned + 1;
      const isUrgent = this.urgent.includes(next.index);
      if (!isUrgent && this.backgroundInflight() >= MAX_BACKGROUND) continue;
      const peer = this.pickPeer(next.index);
      if (!peer) continue;
      this.start(next.index, peer);
    }
  }

  private backgroundInflight(): number {
    let n = 0;
    for (const i of this.inflight.keys()) if (!this.urgent.includes(i)) n++;
    return n;
  }

  private candidates(): number[] {
    const out: number[] = [];
    for (const u of this.urgent) if (!this.store.has(u)) out.push(u);
    const n = this.store.count;
    for (let k = 0; k < n && out.length < 96; k++) {
      const i = (this.cursor + k) % n;
      // A memory-only store reads ahead only as far as its window, and never wraps to the start.
      if (this.store.memoryOnly && (i < this.cursor || !this.store.wants(i))) break;
      if (!this.store.has(i) && !out.includes(i)) out.push(i);
    }
    return out;
  }

  private pickNext(skip: number): { index: number; scanned: number } | null {
    const list = this.candidates();
    for (let s = skip; s < list.length; s++) {
      if (!this.inflight.has(list[s])) return { index: list[s], scanned: s };
    }
    return null;
  }

  private pickPeer(index: number): string | null {
    const now = Date.now();
    let best: Holder | null = null;
    let bestLoad = Infinity;
    for (const h of this.holders(index)) {
      const load = this.perPeer.get(h.peerId) ?? 0;
      if (load >= MAX_PER_PEER) continue;
      const failedAt = this.failed.get(`${h.peerId}:${index}`);
      if (failedAt && now - failedAt < RETRY_AFTER_MS) continue;
      const score = load - (h.full ? 0.5 : 0);
      if (score < bestLoad) {
        best = h;
        bestLoad = score;
      }
    }
    return best?.peerId ?? null;
  }

  private start(index: number, peerId: string): void {
    this.inflight.set(index, peerId);
    this.perPeer.set(peerId, (this.perPeer.get(peerId) ?? 0) + 1);
    this.fetchPiece(peerId, index)
      .then(async (data) => {
        const size = data.byteLength;
        await this.store.put(index, data);
        this.bytesLog.push([performance.now(), size]);
        this.failed.delete(`${peerId}:${index}`);
        const list = this.waiters.get(index);
        this.waiters.delete(index);
        list?.forEach((w) => w.resolve());
        this.onProgress();
      })
      .catch((err: unknown) => {
        this.failed.set(`${peerId}:${index}`, Date.now());
        if (err instanceof Error && /storage|space|quota|write/i.test(err.message)) {
          this.onError(`Couldn't save the movie: ${err.message}`);
        }
        // Try again shortly, maybe from someone else.
        window.setTimeout(() => this.pump(), 500);
        // and from the same person once they may be asked again: with one holder, nothing else would wake this up
        window.setTimeout(() => this.pump(), RETRY_AFTER_MS + 100);
      })
      .finally(() => {
        this.inflight.delete(index);
        this.perPeer.set(peerId, Math.max(0, (this.perPeer.get(peerId) ?? 1) - 1));
        this.pump();
      });
  }

  stop(): void {
    this.stopped = true;
    const err = new Error('Download stopped');
    for (const list of this.waiters.values()) list.forEach((w) => w.reject(err));
    this.waiters.clear();
  }
}
