// Where a movie's bytes come from on a device that has the whole thing:
// a file picked from disk, or a link the browser can read with range requests.

export const CHUNK_SIZE = 1024 * 1024;

export interface MovieMeta {
  id: string;
  name: string;
  size: number;
  mime: string;
  chunkSize: number;
  /** file: sent peer to peer (default). web: everyone streams the link directly. youtube: embedded player. */
  kind?: 'file' | 'web' | 'youtube';
  url?: string;
  ytId?: string;
  /** Who presented it. They can always play, pause and seek it. */
  by?: string;
  /** The cover of a song from the free music library. */
  cover?: string;
}

export interface ByteSource {
  readonly kind: 'file' | 'link';
  readonly name: string;
  readonly size: number;
  readonly mime: string;
  /** What this device's own player loads. */
  readonly playUrl: string;
  read(offset: number, length: number): Promise<ArrayBuffer>;
  dispose(): void;
}

export class SourceError extends Error {}

const MIME_BY_EXT: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/mp4',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  ogv: 'video/ogg',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
};

export function guessMime(name: string, fallback = ''): string {
  if (fallback && fallback !== 'application/octet-stream') return fallback;
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXT[ext] ?? 'video/mp4';
}

export class FileSource implements ByteSource {
  readonly kind = 'file';
  readonly name: string;
  readonly size: number;
  readonly mime: string;
  readonly playUrl: string;

  constructor(private readonly file: File) {
    if (file.size === 0) throw new SourceError('That file is empty.');
    this.name = file.name;
    this.size = file.size;
    this.mime = guessMime(file.name, file.type);
    this.playUrl = URL.createObjectURL(file);
  }

  read(offset: number, length: number): Promise<ArrayBuffer> {
    return this.file.slice(offset, offset + length).arrayBuffer();
  }

  dispose(): void {
    URL.revokeObjectURL(this.playUrl);
  }
}

function isLoopback(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname.endsWith('.localhost')
  );
}

function parseTotal(contentRange: string | null): number | null {
  if (!contentRange) return null;
  const m = /\/(\d+)\s*$/.exec(contentRange);
  return m ? Number(m[1]) : null;
}

/** Small program on the host's PC (tools/link-helper.mjs) that passes local links through. */
const HELPER = 'http://127.0.0.1:8787';

const HELPER_NEEDED =
  "Your browser couldn't read that link. First check that the app behind it is open, and that this site may reach apps on your PC: " +
  'click the icon left of the address bar, open Site settings, set Local network access (or Apps on device) to Allow, then click Use link again. ' +
  'Still stuck? Double-click "Start link helper.bat" in the watch-party folder, keep that window open and try again. Or pick the file instead.';

const LOCAL_BLOCKED =
  'Chrome is blocking this site from reaching apps on your PC. Click the icon left of the address bar, open Site settings, ' +
  'set Local network access (or Apps on device) to Allow, then click Use link again. Or pick the file instead.';

/** True when the browser has been told not to let this site reach apps on this PC or network. */
async function localAccessBlocked(): Promise<boolean> {
  // Chrome renamed this permission, then split it in two, so any of the names being refused is a no.
  for (const name of ['local-network-access', 'local-network', 'loopback-network']) {
    try {
      const status = await navigator.permissions.query({ name: name as PermissionName });
      if (status.state === 'denied') return true;
    } catch {
      // this browser doesn't know that name
    }
  }
  return false;
}

/** The browser could not reach the URL at all (blocked or offline), as opposed to a bad answer. */
class Unreachable extends Error {}

export class LinkSource implements ByteSource {
  readonly kind = 'link';

  private constructor(
    private readonly url: string,
    readonly name: string,
    readonly size: number,
    readonly mime: string,
  ) {}

  get playUrl(): string {
    return this.url;
  }

  static async open(raw: string): Promise<LinkSource> {
    let parsed: URL;
    try {
      parsed = new URL(raw.trim());
    } catch {
      throw new SourceError('That does not look like a link. It should start with http:// or https://');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new SourceError('Only http:// and https:// links work.');
    }
    // A secure page may not read plain http:// addresses like 192.168..., so those always go through the helper.
    const directAllowed = !(location.protocol === 'https:' && parsed.protocol === 'http:' && !isLoopback(parsed.hostname));

    if (directAllowed) {
      try {
        return await LinkSource.probe(parsed.href, parsed);
      } catch (err) {
        if (!(err instanceof Unreachable)) throw err;
      }
    }
    try {
      return await LinkSource.probe(`${HELPER}/stream?url=${encodeURIComponent(parsed.href)}`, parsed);
    } catch (err) {
      if (err instanceof Unreachable) throw new SourceError((await localAccessBlocked()) ? LOCAL_BLOCKED : HELPER_NEEDED);
      throw err;
    }
  }

  /**
   * A web video link this browser may read in pieces (the site allows it and supports jumping to any point),
   * so it can be sent ahead like a file. Null when it can't: then everyone streams it from the web instead.
   */
  static async tryDirect(raw: string): Promise<LinkSource | null> {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'https:') return null;
      return await LinkSource.probe(parsed.href, parsed);
    } catch {
      return null;
    }
  }

  private static async probe(readUrl: string, parsed: URL): Promise<LinkSource> {
    const viaHelper = readUrl.startsWith(HELPER);
    let res: Response;
    try {
      res = await fetch(readUrl, { headers: { Range: 'bytes=0-0' }, cache: 'no-store' });
    } catch {
      throw new Unreachable();
    }
    if (!res.ok) {
      const detail = viaHelper ? (await res.text().catch(() => '')).slice(0, 200) : '';
      throw new SourceError(
        detail ? `The link helper says: ${detail}` : `The link answered with error ${res.status}.`,
      );
    }
    const status = res.status;
    const contentRange = res.headers.get('Content-Range');
    const contentType = res.headers.get('Content-Type') ?? '';
    await res.body?.cancel().catch(() => undefined);

    if (status !== 206) {
      throw new SourceError(
        "The link works, but it doesn't let the browser jump to any point in the video, so it can't be sent ahead. " +
          'Live-style streams are not supported. Pick the file instead.',
      );
    }

    let total = parseTotal(contentRange);
    if (total === null) {
      // Content-Range is often not exposed cross-origin. Content-Length on a HEAD always is.
      try {
        const head = await fetch(readUrl, { method: 'HEAD', cache: 'no-store' });
        const len = Number(head.headers.get('Content-Length'));
        if (head.ok && Number.isFinite(len) && len > 0) total = len;
      } catch {
        // handled below
      }
    }
    if (!total) throw new SourceError("Couldn't tell how big the video at that link is, so it can't be sent ahead.");

    const rawSegment = parsed.pathname.split('/').filter(Boolean).pop() ?? '';
    let lastSegment = rawSegment;
    try {
      lastSegment = decodeURIComponent(rawSegment);
    } catch {
      // keep it encoded
    }
    const name = lastSegment || parsed.hostname;
    return new LinkSource(readUrl, name, total, guessMime(name, contentType.split(';')[0].trim()));
  }

  async read(offset: number, length: number): Promise<ArrayBuffer> {
    const end = offset + length - 1;
    const res = await fetch(this.url, { headers: { Range: `bytes=${offset}-${end}` }, cache: 'no-store' });
    if (res.status !== 206) {
      await res.body?.cancel().catch(() => undefined);
      throw new Error(`Link returned ${res.status} for a range request`);
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength !== length) throw new Error(`Link returned ${buf.byteLength} bytes, expected ${length}`);
    return buf;
  }

  dispose(): void {
    // Nothing held open.
  }
}

/**
 * Same movie gives the same id whether it comes from a file or a link,
 * on any device. Samples three slices so a 50 GB file still hashes instantly.
 */
export async function fingerprint(src: Pick<ByteSource, 'size' | 'read'>): Promise<string> {
  const sample = 256 * 1024;
  const offsets = [0, Math.max(0, Math.floor(src.size / 2) - sample / 2), Math.max(0, src.size - sample)];
  const parts = await Promise.all(offsets.map((o) => src.read(o, Math.min(sample, src.size - o))));
  const header = new TextEncoder().encode(`wp1:${src.size}:`);
  const total = header.byteLength + parts.reduce((n, p) => n + p.byteLength, 0);
  const all = new Uint8Array(total);
  all.set(header, 0);
  let at = header.byteLength;
  for (const p of parts) {
    all.set(new Uint8Array(p), at);
    at += p.byteLength;
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', all));
  return Array.from(digest.slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function formatBytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} GB`;
  if (n >= 1024 ** 2) return `${Math.round(n / 1024 ** 2)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}
