// Paying for Pro with Razorpay Checkout (UPI, cards, netbanking). The server routes in api/ make the order at the
// plan's set price, check Razorpay's signature and save Pro on the Google account. Until the keys are set in
// Vercel, paymentsLive() is false and the plans fall back to email.
import { accountNow, accountToken, signIn } from './account';
import { recheckPaid } from './pro';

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
  if (!r.ok) throw new Error(j.error || `The server answered ${r.status}.`);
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
            const fresh = (await accountToken()) ?? token;
            const done = await post<{ until: number }>('/api/razorpay-verify', fresh, resp);
            await recheckPaid();
            resolve(done.until);
          } catch (err) {
            reject(new Error(`Paid, but confirming it failed: ${(err as Error).message} Your Pro will still switch on within a few minutes.`));
          }
        })();
      },
      modal: { ondismiss: () => resolve(null) },
    });
    rzp.on('payment.failed', (r) => reject(new Error(r.error?.description || 'The payment did not go through. Nothing was charged.')));
    rzp.open();
  });
}
