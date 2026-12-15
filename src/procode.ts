// Pro code helpers with no other dependencies, shared by the site and the browser extension.

export const PRO_SALT = 'onepieceit-pro-v1';
export const PRO_ITERATIONS = 100_000;
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32: no I, L, O, U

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
