// Called by the page right after Razorpay Checkout succeeds. Checks Razorpay's signature on the payment, then
// grants the plan (once per payment; see grant in _pay.js). The buyer must be the one the order was made for.
import { caller, cors, grant, hmac, keys, sameSig } from './_pay.js';

export default async function handler(req, res) {
  cors(req, res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const k = keys();
  if (!k) return res.status(503).json({ error: 'Payments are not switched on yet.' });
  const who = await caller(req);
  if (!who) return res.status(401).json({ error: 'Sign in with Google first.' });

  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: sig } = req.body || {};
  const ok = /^order_\w{6,40}$/.test(orderId || '') && /^pay_\w{6,40}$/.test(paymentId || '');
  if (!ok || !sameSig(hmac(k.secret, `${orderId}|${paymentId}`), sig)) return res.status(400).json({ error: 'That payment could not be checked.' });
  try {
    const g = await grant(orderId, paymentId);
    if (g.uid !== who.uid) return res.status(403).json({ error: 'This payment was made from a different Google account.' });
    return res.status(200).json({ until: g.until });
  } catch (err) {
    console.error('razorpay verify failed', err);
    return res.status(502).json({ error: String(err?.message || 'Could not confirm the payment.') });
  }
}
