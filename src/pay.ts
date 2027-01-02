// Paying for Pro with Razorpay Checkout (UPI, cards, netbanking). The server routes in api/ make the order at the
// plan's set price, read the payment back from Razorpay and answer with a signed receipt, kept on the account.
// An order whose tab closed mid-payment is remembered and picked up next time (recoverPayment). Until the keys are set in
// Vercel, paymentsLive() is false and the plans fall back to email.
import { accountNow, accountToken, signIn } from './account';
import { currentReceipt, useReceipt } from './pro';

const PENDING_KEY = 'opi-pending-order';
/** A slow UPI payment can arrive long after checkout closed, so an unconfirmed order is asked about for this long. */
const PENDING_MS = 3 * 86_400_000;
interface PendingOrder {
  id: string;
  at: number;
}
function pendingOrders(): PendingOrder[] {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    if (!raw) return [];
    if (raw.startsWith('order_')) return [{ id: raw, at: Date.now() }]; // how it was kept before
    const list = JSON.parse(raw) as PendingOrder[];
    return Array.isArray(list) ? list.filter((o) => typeof o?.id === 'string' && Date.now() - o.at < PENDING_MS) : [];
  } catch {
    return [];
  }
}
function keepOrders(list: PendingOrder[]): void {
  try {
    if (list.length) localStorage.setItem(PENDING_KEY, JSON.stringify(list.slice(-3)));
    else localStorage.removeItem(PENDING_KEY);
  } catch {
    // Without storage a closed tab is not picked up later; the payment still works.
  }
}
const forgetOrder = (id: string): void => keepOrders(pendingOrders().filter((o) => o.id !== id));

export type Plan = 'month' | 'year';

interface RazorpayResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}
interface RazorpayCheckout {
  open(): void;
  on(event: 'payment.failed', fn: (r: { error?: { description?: string } }) => void): void;
}
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayCheckout;
  }
}

let live: Promise<boolean> | null = null;
/** Whether payments are switched on (asked once per page). */
export function paymentsLive(): Promise<boolean> {
  live ??= fetch('/api/razorpay-order', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : { live: false }))
    .then((j: { live?: boolean }) => j.live === true)
    .catch(() => false);
  return live;
}

let script: Promise<void> | null = null;
function loadCheckout(): Promise<void> {
  script ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve();
    s.onerror = () => {
      script = null;
      reject(new Error('Razorpay did not load. Check your connection and try again.'));
    };
    document.head.append(s);
  });
  return script;
}

async function post<T>(path: string, token: string, body: unknown): Promise<T> {
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw Object.assign(new Error(j.error || `The server answered ${r.status}.`), { status: r.status });
  return j;
}

/**
 * Buys a plan. Signs in first if needed (Pro is saved to the Google account). Resolves with the new end date, or
 * null if the buyer closed checkout. Throws with a message fit to show.
 */
export async function buy(plan: Plan): Promise<number | null> {
  if (!accountNow() && !(await signIn())) throw new Error('Sign in with Google to buy Pro, so it is saved to your account.');
  const token = await accountToken();
  if (!token) throw new Error('Sign in with Google to buy Pro.');
  const [order] = await Promise.all([
    post<{ orderId: string; keyId: string; amount: number; label: string; email: string | null }>('/api/razorpay-order', token, { plan }),
    loadCheckout(),
  ]);
  if (!window.Razorpay) throw new Error('Razorpay did not load. Try again.');
  keepOrders([...pendingOrders(), { id: order.orderId, at: Date.now() }]);
  return new Promise<number | null>((resolve, reject) => {
    const rzp = new window.Razorpay!({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: 'INR',
      name: 'OnePieceIt',
      description: `Pro, ${order.label}`,
      prefill: order.email ? { email: order.email } : {},
      theme: { color: '#3a8fb7' },
      handler: (resp: RazorpayResponse) => {
        void (async () => {
          try {
            resolve(await confirm(resp.razorpay_order_id));
          } catch (err) {
            reject(new Error(`Paid, but confirming it failed: ${(err as Error).message} Open OnePieceIt again later and your Pro switches on by itself.`));
          }
        })();
      },
      modal: { ondismiss: () => resolve(null) },
    });
    rzp.on('payment.failed', (r) => reject(new Error(r.error?.description || 'The payment did not go through. Nothing was charged.')));
    rzp.open();
  });
}

/** Asks the server for the receipt of a paid order and keeps it. Returns the new end date. */
async function confirm(orderId: string): Promise<number> {
  const token = await accountToken();
  if (!token) throw new Error('Sign in with Google first.');
  const done = await post<{ receipt: string; until: number }>('/api/razorpay-verify', token, { orderId, receipt: currentReceipt() });
  await useReceipt(done.receipt);
  forgetOrder(orderId);
  return done.until;
}

/**
 * Payments started on this device that were never confirmed (the tab closed, or the money came later): asks about them
 * on load and after signing in. Returns the new end date when Pro was switched on.
 */
export async function recoverPayment(): Promise<number | null> {
  const orders = pendingOrders();
  if (!orders.length || !accountNow() || !(await paymentsLive())) return null;
  keepOrders(orders);
  let until: number | null = null;
  for (const { id } of orders) {
    try {
      until = await confirm(id);
    } catch (err) {
      // Only an order that can never work is forgotten. Not paid yet, another account signed in, offline: ask again next time.
      if ((err as { status?: number }).status === 400) forgetOrder(id);
    }
  }
  return until;
}
