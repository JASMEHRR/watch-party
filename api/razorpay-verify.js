// Called by the page after Razorpay Checkout succeeds, and again later for an order whose tab was closed
// mid-payment. POST { orderId, receipt? } with the buyer's Firebase sign-in. Reads the order and its payment from
// Razorpay, checks it belongs to this buyer, and answers with a signed receipt (see receiptFor in _pay.js).
import { caller, cors, keys, receiptFor } from './_pay.js';

export default async function handler(req, res) {
  cors(req, res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!keys()) return res.status(503).json({ error: 'Payments are not switched on yet.' });
  const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId : '';
  if (!/^order_\w{6,40}$/.test(orderId)) return res.status(400).json({ error: 'That payment could not be checked.' });
  const who = await caller(req);
  if (!who) return res.status(401).json({ error: 'Sign in with Google first.' });
  try {
    const r = await receiptFor(orderId, who, typeof req.body?.receipt === 'string' ? req.body.receipt : null);
    return res.status(200).json(r);
  } catch (err) {
    if (err?.code) return res.status(err.code).json({ error: err.message });
    console.error('razorpay verify failed', err);
    return res.status(502).json({ error: 'Could not confirm the payment. Try again in a minute.' });
  }
}
