// A practice market: made-up companies whose prices move a day at a time from a seed, and an account with pretend money.
// No drawing and no real prices, so tests can run it in Node.

export interface Company {
  id: string;
  name: string;
  does: string;
  sector: string;
  start: number;
  /** How strongly it follows the whole market. */
  beta: number;
  /** How much it moves by itself, a day. */
  own: number;
  drift: number;
}
export const COMPANIES: Company[] = [
  { id: 'MARI', name: 'Marigold Foods', does: 'Biscuits and noodles', sector: 'Food', start: 240, beta: 0.6, own: 0.007, drift: 0.0001 },
  { id: 'BANY', name: 'Banyan Bank', does: 'Loans and savings', sector: 'Banks', start: 620, beta: 1.2, own: 0.009, drift: 0.0001 },
  { id: 'MONS', name: 'Monsoon Power', does: 'Wind and solar parks', sector: 'Energy', start: 180, beta: 0.9, own: 0.012, drift: 0.0001 },
  { id: 'SPAR', name: 'Sparrow Telecom', does: 'Phone and internet', sector: 'Telecom', start: 410, beta: 0.8, own: 0.009, drift: 0 },
  { id: 'PEAC', name: 'Peacock Motors', does: 'Scooters and cars', sector: 'Cars', start: 890, beta: 1.3, own: 0.012, drift: 0 },
  { id: 'SAFF', name: 'Saffron Software', does: 'Apps for shops', sector: 'Tech', start: 1350, beta: 1.2, own: 0.014, drift: 0.0002 },
  { id: 'NEEM', name: 'Neem Medicines', does: 'Everyday medicines', sector: 'Health', start: 520, beta: 0.5, own: 0.01, drift: 0.0001 },
  { id: 'FIRE', name: 'Firefly Toys', does: 'A tiny toy maker everyone has a tip about', sector: 'Toys', start: 42, beta: 1.1, own: 0.032, drift: -0.0014 },
];
/** One share of the fund holds a little of all eight. */
export const FUND = 'ALL8';
export const FEE = 0.001;
export const CASH = 100000;
/** Days of prices before you arrive. */
export const BEFORE = 90;
const GOOD = ['sold more than anyone expected', 'opened a big new factory', 'won a large order', 'has a new product people queue for'];
const BAD = ['sold less than hoped', 'has to call back a product', 'lost its biggest customer', 'lost its boss overnight'];

export interface News {
  day: number;
  id: string;
  text: string;
  up: boolean;
}
export interface Order {
  id: string;
  side: 'buy' | 'sell';
  n: number;
  limit: number;
}
export interface Saved {
  seed: number;
  day: number;
  cash: number;
  held: Record<string, { n: number; paid: number }>;
  orders: Order[];
}
const cents = (v: number) => Math.round(v * 100) / 100;

export class Market {
  readonly prices: Record<string, number[]> = {};
  news: News[] = [];
  day = -BEFORE;
  cash = CASH;
  /** Shares held, and what they cost in all. */
  held: Record<string, { n: number; paid: number }> = {};
  orders: Order[] = [];
  private s: number;

  readonly seed: number;
  constructor(seed: number, saved?: Saved) {
    this.seed = seed;
    this.s = seed | 0;
    for (const c of COMPANIES) this.prices[c.id] = [c.start];
    this.prices[FUND] = [this.fund()];
    const to = saved ? saved.day : 0;
    while (this.day < to) this.move();
    if (saved) {
      this.cash = saved.cash;
      this.held = structuredClone(saved.held);
      this.orders = structuredClone(saved.orders);
    }
  }
  save(): Saved {
    return { seed: this.seed, day: this.day, cash: this.cash, held: this.held, orders: this.orders };
  }
  private random(): number {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  private bell(): number {
    return (this.random() + this.random() + this.random() + this.random() - 2) * 1.73;
  }
  private fund(): number {
    return cents(COMPANIES.reduce((s, c) => s + (this.price(c.id) / c.start) * 12.5, 0));
  }
  price(id: string): number {
    const p = this.prices[id];
    return p[p.length - 1];
  }
  /** Change since the day before, as a part. */
  change(id: string): number {
    const p = this.prices[id];
    return p.length < 2 ? 0 : p[p.length - 1] / p[p.length - 2] - 1;
  }
  private move(): void {
    this.day++;
    const all = 0.00035 + this.bell() * 0.0085;
    for (const c of COMPANIES) {
      let r = c.drift + c.beta * all + c.own * this.bell();
      const luck = this.random();
      if (luck < 0.012) {
        const up = this.random() < 0.5;
        const list = up ? GOOD : BAD;
        r += (up ? 1 : -1) * (0.035 + this.random() * 0.085);
        this.news.unshift({ day: this.day, id: c.id, text: `${c.name} ${list[Math.floor(this.random() * list.length)]}.`, up });
      }
      this.prices[c.id].push(Math.max(1, cents(this.price(c.id) * (1 + r))));
    }
    this.news.length = Math.min(this.news.length, 30);
    this.prices[FUND].push(this.fund());
  }
  /** A day goes by. Returns the waiting orders that went through. */
  next(): Order[] {
    this.move();
    const done: Order[] = [];
    this.orders = this.orders.filter((o) => {
      const p = this.price(o.id);
      if (o.side === 'buy' ? p > o.limit : p < o.limit) return true;
      if (this.trade(o.id, o.side, o.n) !== null) return true; // not enough money or shares: it keeps waiting
      done.push(o);
      return false;
    });
    return done;
  }
  /** The most shares the cash pays for. */
  most(id: string): number {
    return Math.max(0, Math.floor(this.cash / (this.price(id) * (1 + FEE)) + 1e-9));
  }
  /** Buys or sells at today's price. Returns why not, or null. */
  trade(id: string, side: 'buy' | 'sell', n: number): string | null {
    if (!(id in this.prices) || !Number.isInteger(n) || n < 1) return 'Choose how many first.';
    const sum = n * this.price(id);
    const fee = sum * FEE;
    const h = this.held[id] ?? { n: 0, paid: 0 };
    if (side === 'buy') {
      if (sum + fee > this.cash + 0.005) return 'Not enough money for that many.';
      this.cash = cents(this.cash - sum - fee);
      this.held[id] = { n: h.n + n, paid: cents(h.paid + sum + fee) };
    } else {
      if (n > h.n) return h.n ? `You have only ${h.n}.` : 'You have none to sell.';
      this.cash = cents(this.cash + sum - fee);
      if (n === h.n) delete this.held[id];
      else this.held[id] = { n: h.n - n, paid: cents(h.paid * (1 - n / h.n)) };
    }
    return null;
  }
  wait(o: Order): string | null {
    if (!Number.isInteger(o.n) || o.n < 1) return 'Choose how many first.';
    if (!(o.limit > 0)) return 'Set your price first.';
    if (o.side === 'sell' && (this.held[o.id]?.n ?? 0) < o.n) return 'You cannot sell more than you have.';
    if (this.orders.length >= 8) return 'Eight orders can wait at once.';
    this.orders.push(o);
    return null;
  }
  worth(): number {
    return cents(this.cash + Object.entries(this.held).reduce((s, [id, h]) => s + h.n * this.price(id), 0));
  }
  /** Mine and the fund's change since day 0, as parts. */
  result(): { me: number; fund: number } {
    return { me: this.worth() / CASH - 1, fund: this.price(FUND) / this.prices[FUND][BEFORE] - 1 };
  }
}
/** Whether something read from storage is an account. */
export function isSaved(v: unknown): v is Saved {
  const s = v as Saved | null;
  const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;
  const known = (id: string) => id === FUND || COMPANIES.some((c) => c.id === id);
  return (
    !!s &&
    Number.isInteger(s.seed) &&
    Number.isInteger(s.day) &&
    num(s.day) &&
    s.day < 20000 &&
    num(s.cash) &&
    !!s.held &&
    Object.entries(s.held).every(([id, h]) => known(id) && Number.isInteger(h?.n) && h.n > 0 && num(h.paid)) &&
    Array.isArray(s.orders) &&
    s.orders.every((o) => known(o?.id) && (o.side === 'buy' || o.side === 'sell') && Number.isInteger(o.n) && o.n > 0 && num(o.limit))
  );
}
