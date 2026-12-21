// Shared by the Razorpay routes (files starting with _ are not routes on Vercel).
// Prices live here, on the server: the page only says which plan, never how much.
// Paid Pro is kept per Google account in Firestore paid/{uid} { until, plan, at }. Each payment is recorded once
// in payments/{paymentId}, so the page's check and Razorpay's webhook can both arrive without granting twice.
// Needs, in Vercel: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET (webhook route only) and
// FIREBASE_SERVICE_ACCOUNT (the whole service account JSON). With any missing, the routes answer 503.
import crypto from 'node:crypto';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';

export const PLANS = {
  month: { paise: 10000, days: 30, label: '1 month' },
  year: { paise: 50000, days: 365, label: '1 year' },
};
const DAY = 86_400_000;
const ALLOWED = new Set(['https://onepieceit.vercel.app', 'http://localhost:4173', 'http://localhost:5173']);

export function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type');
    res.setHeader('Vary', 'Origin');
  }
}

export function keys() {
  const id = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  return id && secret && process.env.FIREBASE_SERVICE_ACCOUNT ? { id, secret } : null;
}

function admin() {
  if (!getApps().length) {
    let account;
    try {
      account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT is not valid JSON');
    }
    initializeApp({ credential: cert(account) });
  }
  return { auth: getAuth(), db: getFirestore() };
}

/** The signed-in person behind a request (Firebase ID token in Authorization: Bearer), or null. */
export async function caller(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!m) return null;
  try {
    const t = await admin().auth.verifyIdToken(m[1]);
    return { uid: t.uid, email: t.email || null };
  } catch {
    return null;
  }
}

/** Razorpay REST call with the key pair. Throws with Razorpay's own message on failure. */
export async function razorpay(path, init = {}) {
  const k = keys();
  const r = await fetch(`https://api.razorpay.com/v1/${path}`, {
    ...init,
    headers: {
      authorization: 'Basic ' + Buffer.from(`${k.id}:${k.secret}`).toString('base64'),
      'content-type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body?.error?.description || `Razorpay answered ${r.status}`);
  return body;
}

/** Constant-time compare of two hex signatures. */
export function sameSig(a, b) {
  const x = Buffer.from(String(a || ''), 'utf8');
  const y = Buffer.from(String(b || ''), 'utf8');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export const hmac = (secret, text) => crypto.createHmac('sha256', secret).update(text).digest('hex');

/**
 * Grants the plan bought in this order, once per payment. The order is read back from Razorpay, so who it is for,
 * which plan and how much was paid come from Razorpay and this file, never from the page.
 * Returns { until } (ms) on success.
 */
export async function grant(orderId, paymentId) {
  const order = await razorpay(`orders/${encodeURIComponent(orderId)}`);
  const uid = order?.notes?.uid;
  const plan = PLANS[order?.notes?.plan];
  if (!uid || !plan) throw new Error('This order was not made by OnePieceIt.');
  if (order.amount !== plan.paise || order.currency !== 'INR') throw new Error('The order amount does not match the plan.');
  let payment = await razorpay(`payments/${encodeURIComponent(paymentId)}`);
  if (payment.order_id !== orderId) throw new Error('This payment belongs to a different order.');
  if (payment.amount !== plan.paise) throw new Error('The amount paid does not match the plan.');
  // Only money actually collected counts. An approved but uncollected payment is collected here; left alone,
  // Razorpay would hand it back after a few days while Pro stayed on.
  if (payment.status === 'authorized') {
    payment = await razorpay(`payments/${encodeURIComponent(paymentId)}/capture`, {
      method: 'POST',
      body: JSON.stringify({ amount: plan.paise, currency: 'INR' }),
    });
  }
  if (payment.status !== 'captured') throw new Error(`The payment is ${payment.status}.`);

  const { db } = admin();
  const paidRef = db.doc(`paid/${uid}`);
  const payRef = db.doc(`payments/${paymentId}`);
  return db.runTransaction(async (tx) => {
    const [paySnap, paidSnap] = await Promise.all([tx.get(payRef), tx.get(paidRef)]);
    const current = paidSnap.exists ? paidSnap.get('until')?.toMillis?.() ?? 0 : 0;
    if (paySnap.exists) return { uid, until: current, again: true };
    // A second purchase adds on to what is left.
    const until = Math.max(Date.now(), current) + plan.days * DAY;
    tx.set(paidRef, { until: Timestamp.fromMillis(until), plan: order.notes.plan, at: FieldValue.serverTimestamp() });
    tx.set(payRef, { uid, orderId, plan: order.notes.plan, paise: plan.paise, at: FieldValue.serverTimestamp() });
    return { uid, until, again: false };
  });
}

/** A refunded payment takes its bought time back off the account, once. */
export async function revoke(paymentId) {
  const { db } = admin();
  const payRef = db.doc(`payments/${paymentId}`);
  return db.runTransaction(async (tx) => {
    const paySnap = await tx.get(payRef);
    if (!paySnap.exists || paySnap.get('refunded')) return { changed: false };
    const uid = paySnap.get('uid');
    const plan = PLANS[paySnap.get('plan')];
    const paidRef = db.doc(`paid/${uid}`);
    const paidSnap = await tx.get(paidRef);
    const current = paidSnap.exists ? paidSnap.get('until')?.toMillis?.() ?? 0 : 0;
    const until = Math.max(0, current - (plan?.days ?? 0) * DAY);
    tx.set(paidRef, { until: Timestamp.fromMillis(until) }, { merge: true });
    tx.update(payRef, { refunded: true, refundedAt: FieldValue.serverTimestamp() });
    return { changed: true, uid, until };
  });
}
