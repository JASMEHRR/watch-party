// The page asks this about once a day: POST { receipt }. Refunded payments are taken out of the receipt with
// their days, and a new signed receipt comes back. A receipt with nothing refunded comes back unchanged.
import { cors, keys, recheckReceipt } from './_pay.js';

export default async function handler(req, res) {
  cors(req, res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!keys()) return res.status(503).json({ error: 'Payments are not switched on yet.' });
  const receipt = typeof req.body?.receipt === 'string' ? req.body.receipt : '';
  try {
    return res.status(200).json(await recheckReceipt(receipt));
  } catch (err) {
    if (err?.code) return res.status(err.code).json({ error: err.message });
    console.error('pro check failed', err);
    return res.status(502).json({ error: 'Could not check right now.' });
  }
}
