// The Razorpay routes without real keys or a real payment. Switched off, they say so. Switched on (a throwaway
// signing key), they refuse requests without sign-in, fake sign-ins, bad order ids and forged webhooks before
// anything reaches Razorpay. Receipts sign and check in Node and in the browser's WebCrypto; changed ones fail.
// node tests/pay-api.mjs
import crypto from 'node:crypto';
import { makeChecker } from './helpers.mjs';

const { check, state } = makeChecker();
function call(handler, { method = 'POST', headers = {}, body, raw } = {}) {
  return new Promise((resolve) => {
    const chunks = raw !== undefined ? [Buffer.from(raw)] : [];
    const req = { method, headers, body, async *[Symbol.asyncIterator]() { yield* chunks; } };
    const res = {
      code: 200,
      setHeader() {},
      status(c) { this.code = c; return this; },
      json(j) { resolve({ code: this.code, json: j }); return this; },
      end() { resolve({ code: this.code }); return this; },
    };
    handler(req, res);
  });
}
const fetchCalls = [];
globalThis.fetch = async (url) => { fetchCalls.push(String(url)); return new Response('{}', { status: 500 }); };

const pay = await import('../api/_pay.js');
const order = (await import('../api/razorpay-order.js')).default;
const verify = (await import('../api/razorpay-verify.js')).default;
const proCheck = (await import('../api/pro-check.js')).default;
const hook = (await import('../api/razorpay-webhook.js')).default;

for (const k of ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'PRO_SIGNING_KEY']) delete process.env[k];
let r = await call(order, { method: 'GET' });
check('switched off, the page is told payments are not live', r.code === 200 && r.json.live === false);
r = await call(order, { body: { plan: 'month' } });
check('switched off, an order is refused with 503', r.code === 503);
r = await call(verify, { body: {} });
check('switched off, a confirm is refused with 503', r.code === 503);
r = await call(proCheck, { body: {} });
check('switched off, a receipt check is refused with 503', r.code === 503);
r = await call(hook, { raw: '{}' });
check('switched off, the webhook is refused with 503', r.code === 503);

const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
Object.assign(process.env, {
  RAZORPAY_KEY_ID: 'rzp_test_x',
  RAZORPAY_KEY_SECRET: 'sek',
  RAZORPAY_WEBHOOK_SECRET: 'whsek',
  PRO_SIGNING_KEY: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
});
r = await call(order, { method: 'GET' });
check('switched on, the page is told payments are live', r.json.live === true);
r = await call(order, { body: { plan: 'month' } });
check('an order without sign-in is refused', r.code === 401);
r = await call(order, { headers: { authorization: 'Bearer not-a-token' }, body: { plan: 'month' } });
check('an order with a fake sign-in is refused', r.code === 401);
// A token signed by someone else, shaped like a real Firebase one: refused (Google's certificates are asked for,
// and the fake answer here has no matching key).
const fakeJwt = [{ alg: 'RS256', kid: 'abc' }, { aud: 'project-c9a32ca6-3478-4eeb-b36', iss: 'https://securetoken.google.com/project-c9a32ca6-3478-4eeb-b36', sub: 'u1', exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000) }]
  .map((o) => Buffer.from(JSON.stringify(o)).toString('base64url')).join('.') + '.' + Buffer.from('sig').toString('base64url');
check('a forged Firebase token is refused', (await pay.checkIdToken(fakeJwt)) === null);
check('a token for another Firebase project is refused before any network call', await (async () => {
  const n = fetchCalls.length;
  const other = fakeJwt.replace(/^[^.]+\.[^.]+/, (m) => m.split('.')[0] + '.' + Buffer.from(JSON.stringify({ aud: 'other', sub: 'u1', exp: 9e9, iat: 1 })).toString('base64url'));
  return (await pay.checkIdToken(other)) === null && fetchCalls.length === n;
})());
const before = fetchCalls.length;
r = await call(verify, { headers: { authorization: 'Bearer x' }, body: { orderId: 'not-an-order' } });
check('a confirm with a bad order id is refused before Razorpay', r.code === 400 && fetchCalls.length === before);
r = await call(verify, { body: { orderId: 'order_abcdefgh' } });
check('a confirm without sign-in is refused', r.code === 401);
r = await call(proCheck, { body: { receipt: 'abc.def' } });
check('a receipt check with a fake receipt is refused', r.code === 400);
r = await call(hook, { raw: '{"event":"payment.captured"}', headers: { 'x-razorpay-signature': 'bad' } });
check('a webhook with a wrong signature is refused', r.code === 400);
const body = JSON.stringify({ event: 'payment.captured', payload: {} });
r = await call(hook, { raw: body, headers: { 'x-razorpay-signature': crypto.createHmac('sha256', 'whsek').update(body).digest('hex') } });
check('a properly signed webhook is thanked', r.code === 200 && r.json.ok === true);
check('nothing above reached Razorpay', !fetchCalls.some((u) => u.includes('razorpay.com')), fetchCalls.join(', '));

// Receipts.
const rec = pay.signReceipt({ uid: 'u1', until: 1234567890000, pays: [{ id: 'pay_x', plan: 'month' }] });
const back = pay.readReceipt(rec);
check('a receipt reads back as signed', back && back.uid === 'u1' && back.until === 1234567890000 && back.pays[0].id === 'pay_x');
const [b64, sig] = rec.split('.');
const changed = Buffer.from(Buffer.from(b64, 'base64url').toString().replace('1234567890000', '9234567890000')).toString('base64url') + '.' + sig;
check('a receipt with a changed end date fails', pay.readReceipt(changed) === null);
const other = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
check('a receipt signed with another key fails', pay.readReceipt(pay.signReceipt({ uid: 'u1', until: 1, pays: [] }, other)) === null);
// The page checks with WebCrypto (as src/pro.ts does), using the public key in SPKI form.
const spki = publicKey.export({ type: 'spki', format: 'der' });
const key = await crypto.webcrypto.subtle.importKey('spki', spki, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
const okWeb = await crypto.webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(sig, 'base64url'), new TextEncoder().encode(b64));
check('the browser way of checking accepts a real receipt', okWeb);
const badWeb = await crypto.webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(sig, 'base64url'), new TextEncoder().encode(changed.split('.')[0]));
check('the browser way of checking rejects a changed one', !badWeb);

console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
