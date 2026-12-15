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
          current = u ? { uid: u.uid, email: u.email, name: u.displayName } : null;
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
