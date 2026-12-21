// Razorpay's webhook. Pro is granted by signed receipts that the page fetches (api/razorpay-verify.js, which also
// picks up payments from a closed tab), so this only checks the signature and says thanks, which stops Razorpay
// sending failure emails. Checked with RAZORPAY_WEBHOOK_SECRET against the exact bytes Razorpay sent.
import { hmac, sameSig } from './_pay.js';

export const config = { api: { bodyParser: false } };

async function rawBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
  return Buffer.concat(chunks).toString('utf8');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return res.status(503).json({ error: 'Payments are not switched on yet.' });
  const raw = await rawBody(req);
  if (!sameSig(hmac(secret, raw), req.headers['x-razorpay-signature'])) return res.status(400).json({ error: 'Bad signature' });
  return res.status(200).json({ ok: true });
}
