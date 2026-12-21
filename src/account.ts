/**
 * Sign in with Google, so a Pro code belongs to one Google account and works on that person's devices only.
 * A claim is one Firestore document per code, named by a hash of the code (the code itself never leaves the
 * device). The first account to claim a code owns it; Firestore rules (firestore.rules) refuse any change after.
 * Everything here is off while src/firebase-config.ts is empty, and Firebase loads only when it is needed.
 */
import { firebaseConfig } from './firebase-config';

export interface Account {
  uid: string;
  email: string | null;
  name: string | null;
  verified: boolean;
}

export type ClaimResult = { ok: true; since: number } | { ok: false; why: 'taken' | 'offline' | 'signin' };

type AuthMod = typeof import('firebase/auth');
type StoreMod = typeof import('firebase/firestore/lite');
interface Loaded {
  auth: ReturnType<AuthMod['getAuth']>;
  authMod: AuthMod;
  db: ReturnType<StoreMod['getFirestore']>;
  storeMod: StoreMod;
}

const CLAIM_SALT = 'onepieceit-claim-v1:';
let loading: Promise<Loaded> | null = null;
let current: Account | null = null;
let ready = false;
const listeners = new Set<() => void>();

/** True once the Firebase config has been filled in. */
export function accountsOn(): boolean {
  // Test builds only (npm run build:test): browsers driven by tests cannot sign in to Google.
  // Set at build time, so the published site can never turn this off.
  if (import.meta.env.MODE === 'accounts-off') return false;
  return !!(firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId);
}

function load(): Promise<Loaded> {
  if (!loading) {
    loading = (async () => {
      const [{ initializeApp }, authMod, storeMod] = await Promise.all([
        import('firebase/app'),
        import('firebase/auth'),
        import('firebase/firestore/lite'),
      ]);
      const app = initializeApp(firebaseConfig);
      const auth = authMod.getAuth(app);
      await new Promise<void>((resolve) => {
        authMod.onAuthStateChanged(auth, (u) => {
          current = u ? { uid: u.uid, email: u.email, name: u.displayName, verified: u.emailVerified } : null;
          ready = true;
          listeners.forEach((fn) => fn());
          resolve();
        });
      });
      return { auth, authMod, db: storeMod.getFirestore(app), storeMod };
    })();
    loading.catch(() => {
      loading = null; // a failed load (offline) can be tried again later
    });
  }
  return loading;
}

/** The signed-in account, after the saved session has been restored. Null when signed out or off. */
export async function account(): Promise<Account | null> {
  if (!accountsOn()) return null;
  await load();
  return current;
}

/** What is known right now without waiting (null until the session is restored). */
export function accountNow(): Account | null {
  return ready ? current : null;
}

export function onAccountChange(fn: () => void): void {
  listeners.add(fn);
}

/** Opens Google's sign-in window. Falls back to a full-page redirect when the browser blocks the window. */
export async function signIn(): Promise<Account | null> {
  const { auth, authMod } = await load();
  const provider = new authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await authMod.signInWithPopup(auth, provider);
  } catch (err) {
    const code = (err as { code?: string }).code ?? '';
    if (code === 'auth/popup-blocked') {
      await authMod.signInWithRedirect(auth, provider);
      return null;
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return null;
    throw err;
  }
  return current;
}

export async function signOut(): Promise<void> {
  if (!accountsOn()) return;
  const { auth, authMod } = await load();
  await authMod.signOut(auth);
}

async function claimId(body: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(CLAIM_SALT + body));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Makes sure this code belongs to the signed-in account: claims it if nobody has, accepts it if it is
 * already ours, refuses it if another account has it. `since` is when it was first claimed, so a 30 day
 * code runs 30 days from its first use on any device.
 */
export async function claimCode(body: string): Promise<ClaimResult> {
  let loaded: Loaded;
  try {
    loaded = await load();
  } catch {
    return { ok: false, why: 'offline' };
  }
  const me = current;
  if (!me) return { ok: false, why: 'signin' };
  const { db, storeMod } = loaded;
  const ref = storeMod.doc(db, 'claims', await claimId(body));
  const read = async (): Promise<ClaimResult | null> => {
    const snap = await storeMod.getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data() as { uid?: unknown; at?: { toMillis?: () => number } };
    if (data.uid !== me.uid) return { ok: false, why: 'taken' };
    return { ok: true, since: data.at?.toMillis?.() ?? Date.now() };
  };
  try {
    const found = await read();
    if (found) return found;
    await storeMod.setDoc(ref, { uid: me.uid, at: storeMod.serverTimestamp() });
    return (await read()) ?? { ok: true, since: Date.now() };
  } catch (err) {
    // Someone else claimed it a moment earlier, so the rules refused our write: read who owns it.
    if ((err as { code?: string }).code === 'permission-denied') {
      try {
        return (await read()) ?? { ok: false, why: 'taken' };
      } catch {
        return { ok: false, why: 'offline' };
      }
    }
    return { ok: false, why: 'offline' };
  }
}

// ---------- Gifted Pro (only the site owner makes these) ----------
// A gift is one Firestore document named by a hash of its code, so the code itself is never stored and
// nobody can find gifts by listing. The owner makes it; the first Google account that opens it owns it.
// firestore.rules enforce both: the site only shows the owner's buttons, the rules are what stop others.

/** The one account that can make gifts (joined here so the address is not sitting in the page as text). */
export function ownerEmail(): string {
  return ['jasmehr2005', 'gmail.com'].join('@');
}

export function isOwner(a: Account | null = current): boolean {
  return !!a && a.verified && (a.email ?? '').toLowerCase() === ownerEmail();
}

const GIFT_SALT = 'onepieceit-gift-v1:';
const GIFT_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I/L to misread
const GIFT_LEN = 16;

/** The 16 letters of a gift code from anything that contains one (PRO-XXXX-XXXX-XXXX-XXXX, a link, spaces). */
export function giftBody(raw: string): string | null {
  const m = raw.toUpperCase().match(/PRO[-\s]*((?:[A-Z0-9][-\s]*){16})/);
  if (!m) return null;
  const body = m[1].replace(/[-\s]/g, '');
  return body.length === GIFT_LEN && [...body].every((c) => GIFT_ALPHABET.includes(c)) ? body : null;
}

export function formatGift(body: string): string {
  return `PRO-${body.match(/.{4}/g)!.join('-')}`;
}

export function giftLink(body: string): string {
  return `${location.origin}/#pro=${formatGift(body)}`;
}

function newGiftBody(): string {
  // Rejection sampling keeps every letter equally likely (31 letters do not divide 256).
  const out: string[] = [];
  while (out.length < GIFT_LEN) {
    for (const b of crypto.getRandomValues(new Uint8Array(32))) {
      if (b < 248 && out.length < GIFT_LEN) out.push(GIFT_ALPHABET[b % 31]);
    }
  }
  return out.join('');
}

export async function giftId(body: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(GIFT_SALT + body));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

export interface Gift {
  id: string;
  days: number; // 0 means for good
  note: string;
  at: number;
  email: string | null; // who claimed it, once someone has
  claimedAt: number | null;
}

type Stamp = { toMillis?: () => number } | null | undefined;
const ms = (t: Stamp): number | null => t?.toMillis?.() ?? null;

/** Makes a gift (owner only). Returns its code body; the code is shown once and never stored. */
export async function createGift(days: number, note: string): Promise<string> {
  const { db, storeMod } = await load();
  if (!isOwner()) throw new Error('Only the site owner can give Pro.');
  const body = newGiftBody();
  await storeMod.setDoc(storeMod.doc(db, 'gifts', await giftId(body)), {
    days: Math.max(0, Math.min(3650, Math.round(days))),
    note: note.slice(0, 60),
    at: storeMod.serverTimestamp(),
    by: current!.uid,
    uid: null,
    email: null,
    claimedAt: null,
  });
  return body;
}

/** Every gift, newest first (owner only). */
export async function listGifts(): Promise<Gift[]> {
  const { db, storeMod } = await load();
  if (!isOwner()) return [];
  const snap = await storeMod.getDocs(storeMod.collection(db, 'gifts'));
  const out: Gift[] = [];
  snap.forEach((d) => {
    const g = d.data() as { days?: number; note?: string; at?: Stamp; email?: string | null; claimedAt?: Stamp };
    out.push({ id: d.id, days: g.days ?? 0, note: g.note ?? '', at: ms(g.at) ?? 0, email: g.email ?? null, claimedAt: ms(g.claimedAt) });
  });
  return out.sort((a, b) => b.at - a.at);
}

/** Takes a gift back (owner only): whoever has it loses Pro at their next check. */
export async function revokeGift(id: string): Promise<void> {
  const { db, storeMod } = await load();
  await storeMod.deleteDoc(storeMod.doc(db, 'gifts', id));
}

export type GiftResult =
  | { ok: true; since: number; days: number }
  | { ok: false; why: 'invalid' | 'taken' | 'offline' | 'signin' };

/** Claims a gift for the signed-in account, or confirms it is already ours. */
export async function claimGift(body: string): Promise<GiftResult> {
  let loaded: Loaded;
  try {
    loaded = await load();
  } catch {
    return { ok: false, why: 'offline' };
  }
  const me = current;
  if (!me) return { ok: false, why: 'signin' };
  const { db, storeMod } = loaded;
  const ref = storeMod.doc(db, 'gifts', await giftId(body));
  const read = async (): Promise<GiftResult> => {
    const snap = await storeMod.getDoc(ref);
    if (!snap.exists()) return { ok: false, why: 'invalid' };
    const g = snap.data() as { days?: number; uid?: string | null; claimedAt?: Stamp };
    if (!g.uid) return { ok: false, why: 'invalid' }; // read before the claim below; not reported
    if (g.uid !== me.uid) return { ok: false, why: 'taken' };
    return { ok: true, since: ms(g.claimedAt) ?? Date.now(), days: g.days ?? 0 };
  };
  try {
    const snap = await storeMod.getDoc(ref);
    if (!snap.exists()) return { ok: false, why: 'invalid' };
    if (!(snap.data() as { uid?: string | null }).uid) {
      await storeMod.updateDoc(ref, { uid: me.uid, email: me.email, claimedAt: storeMod.serverTimestamp() });
    }
    return await read();
  } catch (err) {
    if ((err as { code?: string }).code === 'permission-denied') {
      try {
        return await read();
      } catch {
        return { ok: false, why: 'offline' };
      }
    }
    return { ok: false, why: 'offline' };
  }
}

// ---------- Free trial, one per Google account ----------
/**
 * When this account's free trial began (ms), recording now as its start if it never had one.
 * One document per account (trials/{uid}); firestore.rules let it be written once, stamped by the server.
 * Null when signed out or offline.
 */
export async function accountTrialStart(): Promise<number | null> {
  const me = current;
  if (!me) return null;
  let loaded: Loaded;
  try {
    loaded = await load();
  } catch {
    return null;
  }
  const { db, storeMod } = loaded;
  const ref = storeMod.doc(db, 'trials', me.uid);
  try {
    const snap = await storeMod.getDoc(ref);
    const at = snap.exists() ? (snap.data() as { at?: { toMillis?: () => number } }).at?.toMillis?.() : undefined;
    if (at) return at;
    await storeMod.setDoc(ref, { at: storeMod.serverTimestamp() });
    const again = await storeMod.getDoc(ref);
    return (again.data() as { at?: { toMillis?: () => number } } | undefined)?.at?.toMillis?.() ?? Date.now();
  } catch {
    return null;
  }
}

// ---------- Paid Pro (Razorpay), one record per Google account ----------
/** The signed-in person's Firebase ID token, for the payment routes. Null when signed out. */
export async function accountToken(): Promise<string | null> {
  if (!current) return null;
  try {
    const { auth } = await load();
    return (await auth.currentUser?.getIdToken()) ?? null;
  } catch {
    return null;
  }
}

/** This account's signed Pro receipt from Firestore (paid/{uid}.r), '' for none, null when signed out or offline. */
export async function accountReceipt(): Promise<string | null> {
  const me = current;
  if (!me) return null;
  try {
    const { db, storeMod } = await load();
    const snap = await storeMod.getDoc(storeMod.doc(db, 'paid', me.uid));
    const r = snap.exists() ? (snap.data() as { r?: unknown }).r : '';
    return typeof r === 'string' ? r : '';
  } catch {
    return null;
  }
}

/** Saves this account's Pro receipt to Firestore, so every device signed in to it has Pro. */
export async function saveAccountReceipt(receipt: string): Promise<boolean> {
  const me = current;
  if (!me) return false;
  try {
    const { db, storeMod } = await load();
    await storeMod.setDoc(storeMod.doc(db, 'paid', me.uid), { r: receipt });
    return true;
  } catch {
    return false;
  }
}
