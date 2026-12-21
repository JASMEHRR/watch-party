// Starts a Razorpay payment for Pro. GET tells the page whether payments are switched on.
// POST { plan: 'month' | 'year' } with the buyer's Firebase sign-in: makes a Razorpay order for that plan's price
// (set in _pay.js, not by the page) and returns what Razorpay Checkout needs.
import { PLANS, caller, cors, keys, razorpay } from './_pay.js';

export default async function handler(req, res) {
  cors(req, res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  const k = keys();
  if (req.method === 'GET') return res.status(200).json({ live: !!k });
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!k) return res.status(503).json({ error: 'Payments are not switched on yet.' });

  const who = await caller(req);
  if (!who) return res.status(401).json({ error: 'Sign in with Google first, so Pro is saved to your account.' });
  const planName = typeof req.body?.plan === 'string' ? req.body.plan : '';
  const plan = PLANS[planName];
  if (!plan) return res.status(400).json({ error: 'Unknown plan.' });
  try {
    const order = await razorpay('orders', {
      method: 'POST',
      body: JSON.stringify({
        amount: plan.paise,
        currency: 'INR',
        receipt: `opi-${Date.now().toString(36)}`,
        notes: { uid: who.uid, plan: planName },
      }),
    });
    return res.status(200).json({ orderId: order.id, keyId: k.id, amount: plan.paise, label: plan.label, email: who.email });
  } catch (err) {
    console.error('razorpay order failed', err);
    return res.status(502).json({ error: 'Could not start the payment. Try again in a minute.' });
  }
}
