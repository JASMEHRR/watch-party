// YouTube search for the "Find a movie" panel. Runs on Vercel, so the YouTube key stays on the server.
// Needs the YT_API_KEY environment variable (a free YouTube Data API v3 key). Without it, it answers 503
// and the site falls back to copying a link from YouTube.
// Each search costs 100 of the 10,000 free daily quota units, so answers are cached for a day.

const ALLOWED = new Set(['https://onepieceit.vercel.app', 'https://jasmehrr.github.io', 'http://localhost:4173', 'http://localhost:5173']);

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const decode = (s) => String(s ?? '').replace(/&(amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m] ?? m);

export default async function handler(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });

  const key = process.env.YT_API_KEY;
  if (!key) {
    res.setHeader('Cache-Control', 'public, s-maxage=300, max-age=300'); // not set up: don't run this for every visitor
    return res.status(503).json({ error: 'YouTube search is not set up on this site yet.' });
  }

  const q = String(Array.isArray(req.query.q) ? req.query.q[0] : (req.query.q ?? ''))
    .trim()
    .slice(0, 100);
  if (!q) return res.status(400).json({ error: 'Type something to search for.' });

  const params = new URLSearchParams({ part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: '18', safeSearch: 'moderate', q, key });
  let upstream;
  try {
    upstream = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`, { signal: AbortSignal.timeout(8000) });
  } catch {
    return res.status(502).json({ error: 'YouTube did not answer.' });
  }
  if (upstream.status === 403) {
    // Usually the free daily quota is used up.
    res.setHeader('Cache-Control', 'public, s-maxage=900, max-age=300');
    return res.status(429).json({ error: 'YouTube search is busy for today.' });
  }
  if (!upstream.ok) return res.status(502).json({ error: `YouTube answered ${upstream.status}.` });

  let data;
  try {
    data = await upstream.json();
  } catch {
    return res.status(502).json({ error: 'YouTube sent something unreadable.' });
  }
  const items = (data.items ?? [])
    .filter((i) => i?.id?.videoId)
    .map((i) => ({
      id: i.id.videoId,
      title: decode(i.snippet?.title),
      channel: decode(i.snippet?.channelTitle),
    }));
  res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
  return res.status(200).json({ items });
}
