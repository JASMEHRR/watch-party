// The Razorpay routes without real keys or a real payment: switched off they say so, and switched on (fake keys)
// they refuse requests without sign-in, bad signatures and unknown plans before anything reaches Razorpay.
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
      headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(c) { this.code = c; return this; },
      json(j) { resolve({ code: this.code, json: j }); return this; },
      end() { resolve({ code: this.code }); return this; },
    };
    handler(req, res);
  });
}
const fetchCalls = [];
globalThis.fetch = async (url) => { fetchCalls.push(String(url)); return new Response('{}', { status: 500 }); };

const order = (await import('../api/razorpay-order.js')).default;
const verify = (await import('../api/razorpay-verify.js')).default;
const hook = (await import('../api/razorpay-webhook.js')).default;

for (const k of ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'FIREBASE_SERVICE_ACCOUNT']) delete process.env[k];
let r = await call(order, { method: 'GET' });
check('switched off, the page is told payments are not live', r.code === 200 && r.json.live === false);
r = await call(order, { body: { plan: 'month' } });
check('switched off, an order is refused with 503', r.code === 503);
r = await call(verify, { body: {} });
check('switched off, a confirm is refused with 503', r.code === 503);
r = await call(hook, { raw: '{}' });
check('switched off, the webhook is refused with 503', r.code === 503);

Object.assign(process.env, { RAZORPAY_KEY_ID: 'rzp_test_x', RAZORPAY_KEY_SECRET: 'sek', RAZORPAY_WEBHOOK_SECRET: 'whsek', FIREBASE_SERVICE_ACCOUNT: '{}' });
r = await call(order, { method: 'GET' });
check('switched on, the page is told payments are live', r.json.live === true);
r = await call(order, { body: { plan: 'month' } });
check('an order without sign-in is refused', r.code === 401);
r = await call(order, { headers: { authorization: 'Bearer not-a-token' }, body: { plan: 'month' } });
check('an order with a fake sign-in is refused', r.code === 401);
r = await call(verify, { headers: { authorization: 'Bearer not-a-token' }, body: {} });
check('a confirm with a fake sign-in is refused', r.code === 401);
r = await call(hook, { raw: '{"event":"payment.captured"}', headers: { 'x-razorpay-signature': 'bad' } });
check('a webhook with a wrong signature is refused', r.code === 400);
const body = JSON.stringify({ event: 'refund.created', payload: {} });
r = await call(hook, { raw: body, headers: { 'x-razorpay-signature': crypto.createHmac('sha256', 'whsek').update(body).digest('hex') } });
check('a signed webhook for another event is ignored', r.code === 200 && r.json.ignored === 'refund.created');
const forged = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_abcdefgh', order_id: 'order_abcdefgh' } } } });
r = await call(hook, { raw: forged, headers: { 'x-razorpay-signature': crypto.createHmac('sha256', 'sek-wrong').update(forged).digest('hex') } });
check('a webhook signed with the wrong secret is refused', r.code === 400);
check('nothing above reached Razorpay', fetchCalls.length === 0, fetchCalls.join(', '));
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
