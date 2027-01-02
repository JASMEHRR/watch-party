// A payment that was made but not confirmed is never forgotten while it could still be good: not for a slow UPI
// payment, and not because another Google account was signed in. Usage: node tests/pay-recover.mjs
import { makeChecker } from './helpers.mjs';
import { load } from './bundle.mjs';

const { check, state } = makeChecker();
const kept = new Map();
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, String(v)), removeItem: (k) => void kept.delete(k) };
let answer;
const asked = [];
globalThis.fetch = async (url, init) => {
  if (String(url).endsWith('razorpay-order')) return Response.json({ live: true });
  const { orderId } = JSON.parse(init.body);
  asked.push(orderId);
  return answer(orderId);
};
const no = (status, error) => () => Response.json({ error }, { status });
const yes = () => Response.json({ receipt: 'r', until: 123 });
const { recoverPayment } = await load('pay.ts', {
  './account': 'export const accountNow = () => ({ uid: "u1" }); export const accountToken = async () => "t"; export const signIn = async () => true;',
  './pro': 'export const currentReceipt = () => null; export const useReceipt = async () => true;',
});
const KEY = 'opi-pending-order';
const start = () => { kept.clear(); kept.set(KEY, 'order_waiting1'); asked.length = 0; };

start();
answer = no(409, 'No payment has gone through for this order yet.');
check('a payment still on its way is not Pro yet', (await recoverPayment()) === null);
answer = yes;
check('it switches on once the money arrives', (await recoverPayment()) === 123);
check('and is then done with', (await recoverPayment()) === null);

start();
answer = no(403, 'This payment was made from a different Google account.');
await recoverPayment();
answer = yes;
check('signed in to the wrong account first, it still works from the right one', (await recoverPayment()) === 123);

start();
answer = no(401, 'Sign in with Google first.');
await recoverPayment();
answer = yes;
check('a sign-in that ran out does not lose it', (await recoverPayment()) === 123);

start();
answer = no(400, 'This order was not made by OnePieceIt.');
await recoverPayment();
asked.length = 0;
await recoverPayment();
check('an order that can never work is dropped', asked.length === 0);

console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
