// Relay (TURN) servers for browsers that cannot reach each other directly, such as two people on a Wi-Fi
// network that keeps its devices apart. Runs on Vercel, so the relay keys stay on the server.
// Three providers, the first one that is set up in Vercel:
//   ExpressTURN (free, 1,000 GB a month, one fixed login that every visitor's browser can see): EXPRESSTURN_URL
//   (like relay1.expressturn.com:3478), EXPRESSTURN_USERNAME and EXPRESSTURN_PASSWORD.
//   Metered Open Relay (free, no card, 20 GB a month, then it simply stops relaying): METERED_DOMAIN
//   (like yourapp.metered.live) and METERED_API_KEY.
//   Cloudflare Realtime TURN (1,000 GB a month free, needs a card on the account): CF_TURN_KEY_ID and
//   CF_TURN_API_TOKEN.
// With none it answers an empty list and the site keeps using direct connections only.
// The same short-lived login is shared for 10 minutes (edge cache), which keeps calls to the provider low.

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

  const { EXPRESSTURN_URL, EXPRESSTURN_USERNAME, EXPRESSTURN_PASSWORD } = process.env;
  if (EXPRESSTURN_URL && EXPRESSTURN_USERNAME && EXPRESSTURN_PASSWORD) return expressTurn(res, EXPRESSTURN_URL, EXPRESSTURN_USERNAME, EXPRESSTURN_PASSWORD);

  const meteredDomain = process.env.METERED_DOMAIN;
  const meteredKey = process.env.METERED_API_KEY;
  if (meteredDomain && meteredKey) return metered(res, meteredDomain, meteredKey);

  const keyId = process.env.CF_TURN_KEY_ID;
  const token = process.env.CF_TURN_API_TOKEN;
  if (!keyId || !token) {
    // An empty list, not an error: errors are not kept at the edge, so this would run again for every visitor
    res.setHeader('Cache-Control', 'public, s-maxage=300, max-age=60');
    return res.status(200).json([]);
  }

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

/** The address may be pasted with or without turn: and ?transport=. Both ways in are offered: TCP for networks that block UDP. */
function expressTurn(res, address, username, credential) {
  const at = String(address).trim().match(/^(?:turns?:)?(?:\/\/)?([a-z0-9-]+(?:\.[a-z0-9-]+)*\.expressturn\.com)(?::(\d{2,5}))?(?:[/?].*)?$/i);
  if (!at) return res.status(500).json({ error: 'EXPRESSTURN_URL should look like relay1.expressturn.com:3478.' });
  const host = `${at[1]}:${at[2] ?? 3478}`;
  res.setHeader('Cache-Control', 'public, s-maxage=600, max-age=0');
  return res.status(200).json([{ urls: [`turn:${host}?transport=udp`, `turn:${host}?transport=tcp`], username: username.trim(), credential: credential.trim() }]);
}

/** Metered answers with a plain list of servers: [{ urls, username, credential }]. */
async function metered(res, domain, apiKey) {
  const host = String(domain).replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!/^[a-z0-9-]+\.metered\.live$/i.test(host)) return res.status(500).json({ error: 'METERED_DOMAIN should look like yourapp.metered.live.' });
  let upstream;
  try {
    upstream = await fetch(`https://${host}/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`, { signal: AbortSignal.timeout(6000) });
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
  const servers = (Array.isArray(data) ? data : [])
    .map((s) => ({ urls: [s?.urls ?? []].flat().filter((u) => typeof u === 'string'), username: s?.username, credential: s?.credential }))
    .filter((s) => s.urls.some((u) => /^turns?:/.test(u)));
  if (!servers.length) return res.status(502).json({ error: 'The relay service sent no servers.' });
  res.setHeader('Cache-Control', 'public, s-maxage=600, max-age=0');
  return res.status(200).json(servers);
}
