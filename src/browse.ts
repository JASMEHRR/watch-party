// Find a movie without leaving the room: free films from the Internet Archive, and YouTube search.
// The Internet Archive answers any site directly. YouTube search goes through this site's own
// small server function, which holds the YouTube key, so the key is never in the page.

export interface Found {
  /** What to play: a YouTube link or a direct video file link. Empty until resolved for films. */
  link: string;
  /** Internet Archive item, resolved to a video file only when picked. */
  archiveId?: string;
  title: string;
  sub: string;
  thumb: string;
}

export class SearchOff extends Error {}

const ARCHIVE = 'https://archive.org';
/** The list shows before anyone types, on a public site, so adult titles stay out. */
const ADULT = /\b(sex|sexy|nude|nudity|erotic|porn|xxx|strip|burlesque)/i;

/** Words only: the Archive search has its own syntax, and stray brackets or colons break it. */
function cleanQuery(q: string): string {
  return q
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Search failed (${res.status}). Try again in a moment.`);
  return (await res.json()) as T;
}

/** Free feature films. With no words, the most watched ones. */
export async function searchFilms(q: string, signal?: AbortSignal): Promise<Found[]> {
  const words = cleanQuery(q);
  const query = `collection:feature_films AND mediatype:movies AND NOT subject:(adult OR erotic OR sexploitation OR nudity)${words ? ` AND (${words})` : ''}`;
  const params = new URLSearchParams({ q: query, rows: '24', output: 'json' });
  for (const f of ['identifier', 'title', 'year']) params.append('fl[]', f);
  params.append('sort[]', 'downloads desc');
  const data = await getJson<{ response?: { docs?: Array<{ identifier?: string; title?: string; year?: string | number }> } }>(
    `${ARCHIVE}/advancedsearch.php?${params}`,
    signal,
  );
  return (data.response?.docs ?? [])
    .filter((d): d is { identifier: string; title?: string; year?: string | number } => typeof d.identifier === 'string')
    .filter((d) => !ADULT.test(String(d.title ?? '')))
    .map((d) => ({
      link: '',
      archiveId: d.identifier,
      title: String(d.title ?? d.identifier).slice(0, 120),
      sub: d.year ? `${d.year} · free film` : 'Free film',
      thumb: `${ARCHIVE}/services/img/${encodeURIComponent(d.identifier)}`,
    }));
}

interface ArchiveFile {
  name?: string;
  format?: string;
  size?: string;
}

/** The best MP4 of an Internet Archive item: H.264 first, then plain MPEG4, then any MP4. */
export async function filmLink(id: string, signal?: AbortSignal): Promise<string> {
  const data = await getJson<{ files?: ArchiveFile[] }>(`${ARCHIVE}/metadata/${encodeURIComponent(id)}`, signal);
  const mp4s = (data.files ?? []).filter((f): f is ArchiveFile & { name: string } => typeof f.name === 'string' && /\.mp4$/i.test(f.name));
  const rank = (f: ArchiveFile): number => (/h\.264/i.test(f.format ?? '') ? 0 : /^mpeg4$/i.test(f.format ?? '') ? 1 : /mpeg4/i.test(f.format ?? '') ? 2 : 3);
  mp4s.sort((a, b) => rank(a) - rank(b) || Number(b.size ?? 0) - Number(a.size ?? 0));
  const best = mp4s[0];
  if (!best) throw new Error('This film has no version that plays in a browser. Pick another one.');
  return `${ARCHIVE}/download/${encodeURIComponent(id)}/${best.name.split('/').map(encodeURIComponent).join('/')}`;
}

/** This site's YouTube search function. The GitHub Pages copy has no server, so it asks the Vercel one. */
function youtubeEndpoint(): string {
  const h = location.hostname;
  return h.endsWith('.vercel.app') || h === 'localhost' || h === '127.0.0.1' ? '/api/yt-search' : 'https://onepieceit.vercel.app/api/yt-search';
}

export async function searchYouTube(q: string, signal?: AbortSignal): Promise<Found[]> {
  const words = q.trim().slice(0, 100);
  if (!words) return [];
  let res: Response;
  try {
    res = await fetch(`${youtubeEndpoint()}?q=${encodeURIComponent(words)}`, { signal });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new SearchOff();
  }
  // 404: no server function here (a local preview). 503: the key is not set up yet.
  if (res.status === 404 || res.status === 503) throw new SearchOff();
  // A host with no such function may answer with its web page instead.
  if (!(res.headers.get('content-type') ?? '').includes('json')) throw new SearchOff();
  if (res.status === 429) throw new Error('YouTube search is busy for today. Paste a link instead, or try tomorrow.');
  if (!res.ok) throw new Error(`YouTube search failed (${res.status}). Try again in a moment.`);
  const data = (await res.json()) as { items?: Array<{ id?: string; title?: string; channel?: string; thumb?: string }> };
  return (data.items ?? [])
    .filter((i): i is { id: string; title?: string; channel?: string; thumb?: string } => typeof i.id === 'string' && /^[\w-]{11}$/.test(i.id))
    .map((i) => ({
      link: `https://www.youtube.com/watch?v=${i.id}`,
      title: String(i.title ?? 'YouTube video').slice(0, 140),
      sub: String(i.channel ?? 'YouTube').slice(0, 60),
      thumb: `https://i.ytimg.com/vi/${i.id}/mqdefault.jpg`,
    }));
}
