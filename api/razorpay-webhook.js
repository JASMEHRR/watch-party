// Razorpay calls this when a payment goes through (events payment.captured and order.paid), so Pro is granted
// even if the buyer closed the tab before the page could confirm. Checked with RAZORPAY_WEBHOOK_SECRET against
// the exact bytes Razorpay sent.
import { grant, hmac, keys, sameSig } from './_pay.js';

export const config = { api: { bodyParser: false } };

async function rawBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
  return Buffer.concat(chunks).toString('utf8');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!keys() || !secret) return res.status(503).json({ error: 'Payments are not switched on yet.' });
  const raw = await rawBody(req);
  if (!sameSig(hmac(secret, raw), req.headers['x-razorpay-signature'])) return res.status(400).json({ error: 'Bad signature' });
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return res.status(400).json({ error: 'Bad body' });
  }
  if (event.event !== 'payment.captured' && event.event !== 'order.paid') return res.status(200).json({ ignored: event.event });
  const payment = event.payload?.payment?.entity;
  if (!payment?.id || !payment?.order_id) return res.status(200).json({ ignored: 'no payment' });
  try {
    const g = await grant(payment.order_id, payment.id);
    return res.status(200).json({ ok: true, again: g.again });
  } catch (err) {
    // Not from OnePieceIt or not matching: answered 200 so Razorpay does not keep retrying it.
    console.error('razorpay webhook grant failed', err);
    return res.status(200).json({ ok: false });
  }
}
