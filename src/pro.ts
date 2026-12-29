// OnePieceIt Pro: unlocked by codes JasMehr makes with tools/pro-codes.mjs. No payments happen here.
// The site only holds slow hashes of valid codes (public/pro-codes.json), never the codes.
// This is a friendly lock, not DRM: someone who edits the site in their own browser can get
// around it. Whoever has Pro covers the whole party they are in.
// With sign-in turned on (src/firebase-config.ts), a code also belongs to one Google account.
import { accountNow, accountReceipt, accountsOn, accountTrialStart, claimCode, claimGift, giftBody, isOwner, onAccountChange, saveAccountReceipt } from './account';
import { hashCode, normalizeCode } from './procode';

export { formatCode, hashCode, normalizeCode, PRO_ITERATIONS, PRO_SALT } from './procode';

const SAVED_KEY = 'opi-pro';
const SEEN_KEY = 'opi-pro-seen'; // when each code was first used here, so re-entering it can't restart its days
const DAY = 86_400_000;

/** How long a code lasts: a number of days from first use, until a date, or (neither) for good. */
export interface ProTerms {
  days?: number;
  until?: string; // YYYY-MM-DD, the last day it works
}
interface ProEntry extends ProTerms {
  h: string;
}
interface ProList {
  v: number;
  codes: ProEntry[];
}
interface Saved {
  code: string;
  since: number;
  terms: ProTerms;
}

export interface ProState {
  active: boolean;
  until: number | null; // ms; null means it does not run out
  code: string | null; // the 12-character body, when this device has one
  expired: boolean;
  /** Sign-in is on and this code has not been confirmed for the signed-in account yet. */
  pending: boolean;
  /** Where Pro comes from: a code, a gift from the owner, or being the owner. */
  from?: 'code' | 'gift' | 'owner' | 'trial' | 'paid';
}

/** A gift the signed-in account claimed: the code body, when it was claimed, and for how many days (0: for good). */
interface SavedGift {
  body: string;
  since: number;
  days: number;
  uid: string;
}
const GIFT_KEY = 'opi-pro-gift';

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function loadSaved(): Saved | null {
  const s = readJson<Saved>(SAVED_KEY);
  if (!s || typeof s.code !== 'string' || !normalizeCode(s.code) || typeof s.since !== 'number') return null;
  return { code: s.code, since: s.since, terms: s.terms && typeof s.terms === 'object' ? s.terms : {} };
}

let saved: Saved | null = loadSaved();
/** The code last confirmed as the signed-in Google account's own. Kept on the device so Pro still works offline. */
const CLAIMED_KEY = 'opi-pro-claimed';
let claimed: string | null = readJson<string>(CLAIMED_KEY);
function setClaimed(code: string | null): void {
  claimed = code;
  try {
    if (code) localStorage.setItem(CLAIMED_KEY, JSON.stringify(code));
    else localStorage.removeItem(CLAIMED_KEY);
  } catch {
    // Storage full or blocked: the claim is remembered until the tab closes.
  }
}
const listeners = new Set<() => void>();

function persist(): void {
  try {
    if (saved) localStorage.setItem(SAVED_KEY, JSON.stringify(saved));
    else localStorage.removeItem(SAVED_KEY);
  } catch {
    // Private mode or full storage: Pro still works until the tab closes.
  }
  listeners.forEach((fn) => fn());
}

function endOf(terms: ProTerms, since: number): number | null {
  if (terms.until && /^\d{4}-\d{2}-\d{2}$/.test(terms.until)) {
    const [y, m, d] = terms.until.split('-').map(Number);
    return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
  }
  if (typeof terms.days === 'number' && terms.days > 0) return since + terms.days * DAY;
  return null;
}

let gift: SavedGift | null = readJson<SavedGift>(GIFT_KEY);
function setGift(g: SavedGift | null): void {
  gift = g;
  try {
    if (g) localStorage.setItem(GIFT_KEY, JSON.stringify(g));
    else localStorage.removeItem(GIFT_KEY);
  } catch {
    // Remembered until the tab closes.
  }
  listeners.forEach((fn) => fn());
}

function giftState(): ProState | null {
  const me = accountNow();
  if (!gift || !me || gift.uid !== me.uid) return null;
  const until = gift.days > 0 ? gift.since + gift.days * DAY : null;
  const expired = until !== null && until <= Date.now();
  return { active: !expired, until, code: null, expired, pending: false, from: 'gift' };
}

// ---------- 3-day free trial ----------
// Starts the first time this device joins a room. Signed in, the account's own start (one per Google account,
// kept in Firestore) wins when it is earlier, so a new device does not start a fresh trial for the same account.
export const TRIAL_DAYS = 3;
const TRIAL_KEY = 'opi-trial';
const TRIAL_ACCOUNT_KEY = 'opi-trial-account';
let trialStart: number | null = readJson<{ start: number }>(TRIAL_KEY)?.start ?? null;

function saveTrial(start: number): void {
  trialStart = start;
  try {
    localStorage.setItem(TRIAL_KEY, JSON.stringify({ start }));
  } catch {
    // Kept until the tab closes.
  }
  listeners.forEach((fn) => fn());
}

/** Starts the trial if this device never had one. Returns true when it just started. */
export function startTrialIfNew(): boolean {
  if (trialStart !== null) return false;
  saveTrial(Date.now());
  void syncAccountTrial();
  return true;
}

/** Signed in: line the trial up with the account's, so it is one trial per Google account. */
export async function syncAccountTrial(): Promise<void> {
  const me = accountNow();
  if (trialStart === null || !me) return;
  // The account's start never changes, so it is asked for once per device: every ask counts against a daily limit
  const known = readJson<{ uid: string; at: number }>(TRIAL_ACCOUNT_KEY);
  const at = known?.uid === me.uid && Number.isFinite(known.at) ? known.at : await accountTrialStart();
  if (at === null) return;
  if (at < trialStart) saveTrial(at);
  try {
    localStorage.setItem(TRIAL_ACCOUNT_KEY, JSON.stringify({ uid: me.uid, at }));
  } catch {
    // Asked again next time.
  }
}

// ---------- Paid Pro (Razorpay) ----------
// The server signs a receipt { uid, until, pays } after a payment (api/_pay.js). It is kept on this device and on
// the Google account (Firestore paid/{uid}), and checked here with the public key, so it cannot be changed.
const PAID_KEY = 'opi-paid-r';
const PAID_CHECKED_KEY = 'opi-paid-checked';
const RECEIPT_PUBLIC_KEY =
  'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEARexMSbuvGddM5S3eP2V45L68eCSLBG3bmpDQMsxbE/ShQDUExZzof+/1ouFJ0DDsENTcmQ0M9gOwQQg0BdFbg==';
export interface Receipt {
  uid: string;
  until: number;
  pays: { id: string; plan: string }[];
  raw: string;
}
let paid: Receipt | null = null;
let publicKey: Promise<CryptoKey> | null = null;

const fromB64url = (s: string): Uint8Array<ArrayBuffer> => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

/** Checks a receipt's signature. Returns its data, or null if it is not a real one. */
export async function readReceipt(raw: string | null | undefined): Promise<Receipt | null> {
  const m = /^([\w-]{10,4000})\.([\w-]{40,200})$/.exec(raw ?? '');
  if (!m || !globalThis.crypto?.subtle) return null;
  try {
    publicKey ??= crypto.subtle.importKey('spki', fromB64url(RECEIPT_PUBLIC_KEY.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await publicKey, fromB64url(m[2]), new TextEncoder().encode(m[1]));
    if (!ok) return null;
    const d = JSON.parse(new TextDecoder().decode(fromB64url(m[1]))) as Partial<Receipt>;
    if (typeof d.uid !== 'string' || typeof d.until !== 'number' || !Array.isArray(d.pays)) return null;
    return { uid: d.uid, until: d.until, pays: d.pays, raw: raw! };
  } catch {
    return null;
  }
}

function keepReceipt(r: Receipt | null): void {
  if (paid?.raw === r?.raw) return;
  paid = r;
  try {
    if (r) localStorage.setItem(PAID_KEY, r.raw);
    else localStorage.removeItem(PAID_KEY);
  } catch {
    // Kept until the tab closes.
  }
  listeners.forEach((fn) => fn());
}

/** The receipt this device holds for the signed-in account, for adding a new payment to it. */
export function currentReceipt(): string | null {
  const me = accountNow();
  return paid && me && paid.uid === me.uid ? paid.raw : null;
}

/** Takes a receipt from the server (after a payment or a check) and saves it on the account too. */
export async function useReceipt(raw: string, replace = false): Promise<boolean> {
  const r = await readReceipt(raw);
  const me = accountNow();
  if (!r || !me || r.uid !== me.uid) return false;
  if (!replace && paid && paid.uid === r.uid && paid.until > r.until) return false;
  keepReceipt(r);
  await saveAccountReceipt(r.raw);
  return true;
}

/** Lines up this device and the account (after signing in, on load), and asks about refunds once a day. */
export async function recheckPaid(): Promise<void> {
  const me = accountNow();
  if (!me) return;
  let local = await readReceipt(readLocal(PAID_KEY));
  if (local && local.uid !== me.uid) local = null;
  const remoteRaw = await accountReceipt();
  let remote = remoteRaw === null ? null : await readReceipt(remoteRaw);
  if (remote && remote.uid !== me.uid) remote = null;
  const best = [local, remote].filter((r): r is Receipt => !!r).sort((x, y) => y.until - x.until)[0] ?? null;
  if (best) keepReceipt(best);
  if (best && remoteRaw !== null && best.raw !== remoteRaw) await saveAccountReceipt(best.raw);
  if (!best || best.until <= Date.now()) return;
  const last = Number(readLocal(PAID_CHECKED_KEY) || 0);
  if (Date.now() - last < 86_400_000) return;
  try {
    const r = await fetch('/api/pro-check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ receipt: best.raw }) });
    if (!r.ok) return;
    const j = (await r.json()) as { receipt?: string; changed?: boolean };
    localStorage.setItem(PAID_CHECKED_KEY, String(Date.now()));
    if (j.changed && j.receipt) await useReceipt(j.receipt, true);
  } catch {
    // Asked again next time.
  }
}

function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

void readReceipt(readLocal(PAID_KEY)).then((r) => {
  if (r && !paid) {
    paid = r;
    listeners.forEach((fn) => fn());
  }
});

function paidState(): ProState | null {
  const me = accountNow();
  if (!paid || !me || paid.uid !== me.uid) return null;
  const expired = paid.until <= Date.now();
  return { active: !expired, until: paid.until, code: null, expired, pending: false, from: 'paid' };
}

function trialState(): ProState | null {
  if (trialStart === null) return null;
  const until = trialStart + TRIAL_DAYS * DAY;
  const expired = until <= Date.now();
  return { active: !expired, until, code: null, expired, pending: false, from: 'trial' };
}

export function proState(): ProState {
  if (isOwner(accountNow())) return { active: true, until: null, code: saved?.code ?? null, expired: false, pending: false, from: 'owner' };
  const p = paidState();
  if (p?.active) return p;
  const g = giftState();
  if (g?.active || (!saved && g)) return g!;
  // A paid code or gift wins; the trial covers only people who have neither.
  const t = trialState();
  if (!saved) return t?.active ? t : { active: false, until: null, code: null, expired: false, pending: false };
  const until = endOf(saved.terms, saved.since);
  const expired = until !== null && until <= Date.now();
  const pending = accountsOn() && claimed !== saved.code;
  return { active: !expired && !pending, until, code: saved.code, expired, pending, from: 'code' };
}

// Signing in or out changes who is Pro (the owner, or the account a gift belongs to).
onAccountChange(() => {
  listeners.forEach((fn) => fn());
  void syncAccountTrial();
  void recheckPaid();
});

/** Unlocks a gift for the signed-in account. Returns a problem to show, or null. */
export async function redeemGift(raw: string): Promise<string | null> {
  const body = giftBody(raw);
  if (!body) return "That doesn't look like a Pro gift code.";
  if (!accountsOn()) return 'Gifts need Google sign-in, which is off on this copy of the site.';
  const r = await claimGift(body);
  if (!r.ok) {
    if (r.why === 'signin') return 'Sign in with Google first, then your gift turns on.';
    if (r.why === 'taken') return 'This gift already belongs to another Google account.';
    if (r.why === 'invalid') return "That gift isn't valid, or it was taken back.";
    return "Couldn't reach the gift check. Check your internet and try again.";
  }
  if (r.days > 0 && r.since + r.days * DAY <= Date.now()) return 'That gift has run out.';
  setGift({ body, since: r.since, days: r.days, uid: accountNow()!.uid });
  return null;
}

/** Checks the saved gift still exists and is ours: a gift the owner took back stops working. */
export async function recheckGift(): Promise<'none' | 'ok' | 'revoked' | 'offline'> {
  if (!gift || !accountNow()) return 'none';
  const r = await claimGift(gift.body);
  if (r.ok) {
    setGift({ ...gift, since: r.since, days: r.days });
    return 'ok';
  }
  if (r.why === 'offline' || r.why === 'signin') return 'offline';
  setGift(null);
  return 'revoked';
}

export function onProChange(fn: () => void): void {
  listeners.add(fn);
}

async function fetchList(): Promise<ProList> {
  const res = await fetch(new URL('pro-codes.json', document.baseURI), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as ProList;
  if (!data || !Array.isArray(data.codes)) throw new Error('The code list is damaged.');
  return data;
}

function firstUse(hash: string): number {
  const seen = readJson<Record<string, number>>(SEEN_KEY) ?? {};
  if (typeof seen[hash] === 'number') return seen[hash];
  seen[hash] = Date.now();
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // Not remembered; the days count from now.
  }
  return seen[hash];
}

/** Checks a code against the list and keeps it on this device. Returns a problem to show, or null. */
export async function redeemCode(raw: string): Promise<string | null> {
  const body = normalizeCode(raw);
  if (!body) return "That doesn't look like a code. Codes look like OPI-XXXX-XXXX-XXXX.";
  if (!globalThis.crypto?.subtle) return 'Codes only work on the https address of OnePieceIt.';
  let list: ProList;
  try {
    list = await fetchList();
  } catch {
    return "Couldn't check the code. Check your internet and try again.";
  }
  const hash = await hashCode(body);
  const entry = list.codes.find((e) => e.h === hash);
  if (!entry) return "That code isn't valid. Check it and try again.";
  const terms: ProTerms = { days: entry.days, until: entry.until };
  let since = firstUse(hash);
  if (accountsOn()) {
    const c = await claimCode(body);
    if (!c.ok) {
      if (c.why === 'taken') return 'This code already belongs to another Google account.';
      if (c.why === 'signin') return 'Sign in with Google first, then unlock.';
      return "Couldn't reach the code check. Check your internet and try again.";
    }
    since = c.since;
  }
  const until = endOf(terms, since);
  if (until !== null && until <= Date.now()) return 'That code has run out.';
  saved = { code: body, since, terms };
  setClaimed(body);
  persist();
  return null;
}

/**
 * Checks the saved code against the latest list: a code that was taken back stops working.
 * Offline, the saved code keeps working. Returns 'revoked' when the code was dropped.
 */
export async function recheckCode(): Promise<'none' | 'ok' | 'revoked' | 'offline' | 'signin' | 'taken'> {
  if (!saved || !globalThis.crypto?.subtle) return 'none';
  const code = saved.code;
  let list: ProList;
  try {
    list = await fetchList();
  } catch {
    return 'offline';
  }
  const hash = await hashCode(code);
  if (!saved || saved.code !== code) return 'none';
  const entry = list.codes.find((e) => e.h === hash);
  if (!entry) {
    saved = null;
    persist();
    return 'revoked';
  }
  const terms: ProTerms = { days: entry.days, until: entry.until };
  if (accountsOn()) {
    const c = await claimCode(code);
    if (!saved || saved.code !== code) return 'none';
    if (!c.ok) {
      // Offline keeps the last confirmed claim; another owner or no sign-in ends it.
      if (c.why === 'offline') return 'offline';
      if (c.why === 'taken') saved = null;
      setClaimed(null);
      persist();
      return c.why;
    }
    setClaimed(code);
    saved = { ...saved, since: c.since, terms };
    persist();
    return 'ok';
  }
  saved = { ...saved, terms };
  persist();
  return 'ok';
}

export function removeCode(): void {
  if (gift) setGift(null);
  saved = null;
  setClaimed(null);
  persist();
}
