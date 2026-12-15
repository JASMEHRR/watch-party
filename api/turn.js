// Relay (TURN) servers for browsers that cannot reach each other directly, such as two people on a Wi-Fi
// network that keeps its devices apart. Runs on Vercel, so the Cloudflare token stays on the server.
// Needs CF_TURN_KEY_ID and CF_TURN_API_TOKEN (a free Cloudflare Realtime TURN key). Without them it answers
// 503 and the site keeps using direct connections only.
// The same short-lived login is shared for 10 minutes (edge cache), which keeps calls to Cloudflare low.

const ALLOWED = new Set(['https://onepieceit.vercel.app', 'https://jasmehrr.github.io', 'http://localhost:4173', 'http://localhost:5173']);
const TTL_SECONDS = 4 * 60 * 60;

export default async function handler(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });

  const keyId = process.env.CF_TURN_KEY_ID;
  const token = process.env.CF_TURN_API_TOKEN;
  if (!keyId || !token) return res.status(503).json({ error: 'Relay servers are not set up on this site yet.' });

  let upstream;
  try {
    upstream = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: TTL_SECONDS }),
      signal: AbortSignal.timeout(6000),
    });
  } catch {
    return res.status(502).json({ error: 'The relay service did not answer.' });
  }
  if (!upstream.ok) return res.status(502).json({ error: `The relay service answered ${upstream.status}.` });

  let data;
  try {
    data = await upstream.json();
  } catch {
    return res.status(502).json({ error: 'The relay service sent something unreadable.' });
  }
  // Cloudflare answers with one server object or a list. Port 53 addresses are dropped: browsers block them.
  const servers = [data?.iceServers ?? []]
    .flat()
    .map((s) => ({
      urls: [s?.urls ?? []].flat().filter((u) => typeof u === 'string' && !/:53(\?|$)/.test(u)),
      username: s?.username,
      credential: s?.credential,
    }))
    .filter((s) => s.urls.length);
  if (!servers.length) return res.status(502).json({ error: 'The relay service sent no servers.' });
  res.setHeader('Cache-Control', 'public, s-maxage=600, max-age=0');
  return res.status(200).json(servers);
}
