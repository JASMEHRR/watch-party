// Razorpay calls this when a payment goes through (events payment.captured and order.paid), so Pro is granted
// even if the buyer closed the tab before the page could confirm, and when one is refunded (payment.refunded),
// which takes the bought time back. Checked with RAZORPAY_WEBHOOK_SECRET against
// the exact bytes Razorpay sent.
import { grant, hmac, keys, revoke, sameSig } from './_pay.js';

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
  const payment = event.payload?.payment?.entity;
  if (event.event === 'payment.refunded') {
    if (!payment?.id) return res.status(200).json({ ignored: 'no payment' });
    try {
      const r = await revoke(payment.id);
      return res.status(200).json({ ok: true, changed: r.changed });
    } catch (err) {
      // Answered 500 so Razorpay tries again later.
      console.error('razorpay webhook revoke failed', err);
      return res.status(500).json({ ok: false });
    }
  }
  if (event.event !== 'payment.captured' && event.event !== 'order.paid') return res.status(200).json({ ignored: event.event });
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
