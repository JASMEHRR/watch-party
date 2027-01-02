// Shared by the Razorpay routes (files starting with _ are not routes on Vercel).
// No Firebase service account is needed (Google blocks making one on this project):
//  - Sign-in is checked here against Google's public certificates for Firebase ID tokens.
//  - Paid Pro is a receipt signed with PRO_SIGNING_KEY (ECDSA P-256). The page keeps it on the Google account in
//    Firestore and checks the signature with the public key, so it cannot be changed without breaking it.
// Prices live here, on the server: the page only says which plan, never how much.
// Needs, in Vercel: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, PRO_SIGNING_KEY (PKCS8 DER, base64), and
// RAZORPAY_WEBHOOK_SECRET for the webhook route. With any of the first three missing, the routes answer 503.
import crypto from 'node:crypto';

export const PLANS = {
  month: { paise: 10000, days: 30, label: '1 month' },
  year: { paise: 50000, days: 365, label: '1 year' },
};
const DAY = 86_400_000;
const PROJECT = 'project-c9a32ca6-3478-4eeb-b36';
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
  const signing = process.env.PRO_SIGNING_KEY;
  return id && secret && signing ? { id, secret, signing } : null;
}

// ---------- Firebase sign-in, checked without the Admin SDK ----------
const b64url = (buf) => Buffer.from(buf).toString('base64url');
const unb64url = (s) => Buffer.from(String(s), 'base64url');

let certs = null; // { at, keys: { kid: pem } }
async function googleCerts() {
  if (certs && Date.now() - certs.at < 60 * 60 * 1000) return certs.keys;
  const r = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
  if (!r.ok) throw new Error(`Google certificates answered ${r.status}`);
  certs = { at: Date.now(), keys: await r.json() };
  return certs.keys;
}

/** Checks a Firebase ID token. Returns { uid, email } or null. */
export async function checkIdToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  let head;
  let body;
  try {
    head = JSON.parse(unb64url(parts[0]).toString('utf8'));
    body = JSON.parse(unb64url(parts[1]).toString('utf8'));
  } catch {
    return null;
  }
  if (head.alg !== 'RS256' || typeof head.kid !== 'string') return null;
  const now = Math.floor(Date.now() / 1000);
  if (body.aud !== PROJECT || body.iss !== `https://securetoken.google.com/${PROJECT}`) return null;
  if (typeof body.sub !== 'string' || !body.sub || body.sub.length > 128) return null;
  if (!(body.exp > now) || !(body.iat <= now + 300)) return null;
  let pem;
  try {
    pem = (await googleCerts())[head.kid];
  } catch {
    return null;
  }
  if (!pem) return null;
  const ok = crypto.verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), pem, unb64url(parts[2]));
  return ok ? { uid: body.sub, email: typeof body.email === 'string' ? body.email : null } : null;
}

/** The signed-in person behind a request (Firebase ID token in Authorization: Bearer), or null. */
export async function caller(req) {
  const m = /^Bearer (\S+)$/.exec(req.headers.authorization || '');
  return m ? checkIdToken(m[1]) : null;
}

// ---------- Razorpay ----------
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

/** Constant-time compare of two signatures. */
export function sameSig(a, b) {
  const x = Buffer.from(String(a || ''), 'utf8');
  const y = Buffer.from(String(b || ''), 'utf8');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export const hmac = (secret, text) => crypto.createHmac('sha256', secret).update(text).digest('hex');

// ---------- Signed receipts ----------
function signingKey() {
  return crypto.createPrivateKey({ key: Buffer.from(keys().signing, 'base64'), format: 'der', type: 'pkcs8' });
}

/**
 * When Pro ends for these payments ({ id, plan, at: seconds }): each gives its days once, from the day it was paid or
 * from the end of what was left then. So an old order sent in again can never give new days.
 */
function endOf(pays) {
  return [...pays].sort((a, b) => a.at - b.at).reduce((until, p) => Math.max(p.at * 1000, until) + (PLANS[p.plan]?.days ?? 0) * DAY, 0);
}

/** Signs { uid, until, pays } into a receipt the page can check with the public key. */
export function signReceipt(data, key = signingKey()) {
  const body = b64url(JSON.stringify({ uid: data.uid, until: data.until, pays: data.pays }));
  const sig = crypto.sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' });
  return `${body}.${b64url(sig)}`;
}

/** Reads a receipt this server signed. Returns its data, or null if it is not one or was changed. */
export function readReceipt(receipt, key = signingKey()) {
  const m = /^([\w-]{10,4000})\.([\w-]{40,200})$/.exec(String(receipt || ''));
  if (!m) return null;
  const pub = crypto.createPublicKey(key);
  if (!crypto.verify('sha256', Buffer.from(m[1]), { key: pub, dsaEncoding: 'ieee-p1363' }, unb64url(m[2]))) return null;
  try {
    const d = JSON.parse(unb64url(m[1]).toString('utf8'));
    if (typeof d.uid !== 'string' || typeof d.until !== 'number' || !Array.isArray(d.pays)) return null;
    return d;
  } catch {
    return null;
  }
}

/**
 * The receipt for a paid order. The order is read back from Razorpay, so who it is for, which plan and how much
 * was paid come from Razorpay and this file, never from the page. A payment already in `prev` is not counted again.
 */
export async function receiptFor(orderId, who, prevReceipt) {
  const order = await razorpay(`orders/${encodeURIComponent(orderId)}`);
  const planName = order?.notes?.plan;
  const plan = PLANS[planName];
  if (!order?.notes?.uid || !plan) throw Object.assign(new Error('This order was not made by OnePieceIt.'), { code: 400 });
  if (order.notes.uid !== who.uid) throw Object.assign(new Error('This payment was made from a different Google account.'), { code: 403 });
  if (order.amount !== plan.paise || order.currency !== 'INR') throw Object.assign(new Error('The order amount does not match the plan.'), { code: 400 });
  const list = await razorpay(`orders/${encodeURIComponent(orderId)}/payments`);
  const items = Array.isArray(list?.items) ? list.items : [];
  let payment = items.find((p) => p.status === 'captured') || items.find((p) => p.status === 'authorized');
  if (!payment) throw Object.assign(new Error('No payment has gone through for this order yet.'), { code: 409 });
  if (payment.amount_refunded > 0) throw Object.assign(new Error('This payment was refunded.'), { code: 409 });
  if (payment.amount !== plan.paise) throw Object.assign(new Error('The amount paid does not match the plan.'), { code: 400 });
  // Only money actually collected counts. An approved but uncollected payment is collected here; left alone,
  // Razorpay would hand it back after a few days while Pro stayed on.
  if (payment.status === 'authorized') {
    payment = await razorpay(`payments/${encodeURIComponent(payment.id)}/capture`, {
      method: 'POST',
      body: JSON.stringify({ amount: plan.paise, currency: 'INR' }),
    });
  }
  if (payment.status !== 'captured') throw Object.assign(new Error(`The payment is ${payment.status}.`), { code: 409 });

  const prev = readReceipt(prevReceipt);
  const base = prev && prev.uid === who.uid ? prev : { uid: who.uid, until: 0, pays: [] };
  if (base.pays.some((p) => p.id === payment.id)) return { receipt: signReceipt(base), until: base.until };
  // Receipts made before 2027-01-02 do not say when each payment was made: ask Razorpay.
  const before = await Promise.all(
    base.pays.map(async (p) => (p.at ? p : { ...p, at: (await razorpay(`payments/${encodeURIComponent(p.id)}`)).created_at })),
  );
  // The newest 30: Firestore keeps receipts under 3000 characters (firestore.rules)
  const pays = [...before, { id: payment.id, plan: planName, at: payment.created_at }].sort((a, b) => a.at - b.at).slice(-30);
  const until = endOf(pays);
  return { receipt: signReceipt({ uid: who.uid, until, pays }), until };
}

/** Takes refunded payments out of a receipt, with their days. Returns { receipt, until, changed }. */
export async function recheckReceipt(receipt) {
  const d = readReceipt(receipt);
  if (!d) throw Object.assign(new Error('That receipt is not valid.'), { code: 400 });
  const pays = [];
  for (const p of d.pays) {
    const pay = await razorpay(`payments/${encodeURIComponent(p.id)}`);
    if (pay.status !== 'refunded' && !(pay.amount_refunded > 0)) pays.push({ ...p, at: pay.created_at });
  }
  if (pays.length === d.pays.length) return { receipt, until: d.until, changed: false };
  const next = { uid: d.uid, until: endOf(pays), pays };
  return { receipt: signReceipt(next), until: next.until, changed: true };
}
