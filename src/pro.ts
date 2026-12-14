// OnePieceIt Pro: unlocked by codes JasMehr makes with tools/pro-codes.mjs. No payments happen here.
// The site only holds slow hashes of valid codes (public/pro-codes.json), never the codes.
// This is a friendly lock, not DRM: someone who edits the site in their own browser can get
// around it. Whoever has Pro covers the whole party they are in.
// With sign-in turned on (src/firebase-config.ts), a code also belongs to one Google account.
import { accountsOn, claimCode } from './account';

export const PRO_SALT = 'onepieceit-pro-v1';
export const PRO_ITERATIONS = 100_000;
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32: no I, L, O, U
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
}

/** Turns what someone typed into the 12-character code body, or null if it can't be a code. */
export function normalizeCode(raw: string): string | null {
  // Crockford reads I and L as 1 and O as 0, so "OPI" becomes "0P1".
  const s = raw
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0');
  const body = s.length === 15 && s.startsWith('0P1') ? s.slice(3) : s;
  if (body.length !== 12) return null;
  for (const ch of body) if (!ALPHABET.includes(ch)) return null;
  return body;
}

export function formatCode(body: string): string {
  return `OPI-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
}

export async function hashCode(body: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(body), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(PRO_SALT), iterations: PRO_ITERATIONS },
    key,
    128,
  );
  return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
}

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

export function proState(): ProState {
  if (!saved) return { active: false, until: null, code: null, expired: false, pending: false };
  const until = endOf(saved.terms, saved.since);
  const expired = until !== null && until <= Date.now();
  const pending = accountsOn() && claimed !== saved.code;
  return { active: !expired && !pending, until, code: saved.code, expired, pending };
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
  saved = null;
  setClaimed(null);
  persist();
}
