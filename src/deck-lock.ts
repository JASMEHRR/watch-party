// The private deck: one sealed file (d.bin) that only the right code opens. The words in it are not in this repo.
// File: "OPD1", 16 bytes of salt, 12 bytes of iv, then AES-GCM of the gzipped JSON. The key is PBKDF2 of the code.
// tools/seal-deck.mjs makes the file with the same numbers.
export const ROUNDS = 400000;
const enc = new TextEncoder();
const b64 = (u: Uint8Array): string => btoa(String.fromCharCode(...u));
const unb64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

let file: Promise<Uint8Array> | null = null;
function sealed(): Promise<Uint8Array> {
  file ??= fetch(new URL('d.bin', document.baseURI), { cache: 'no-cache' })
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`d.bin ${r.status}`))))
    .then((b) => new Uint8Array(b))
    .catch((e) => {
      file = null;
      throw e;
    });
  return file;
}
async function open(raw: Uint8Array): Promise<unknown> {
  const f = await sealed();
  if (new TextDecoder().decode(f.slice(0, 4)) !== 'OPD1') throw new Error('not a deck');
  const key = await crypto.subtle.importKey('raw', raw as BufferSource, 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: f.slice(20, 32) }, key, f.slice(32));
  const text = await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(text);
}
/** Opens the deck with a typed code. Null when the code is wrong. key is what the others in the room need. */
export async function openWithCode(code: string): Promise<{ deck: unknown; key: string } | null> {
  const f = await sealed();
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const raw = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: f.slice(4, 20), iterations: ROUNDS }, base, 256));
  try {
    return { deck: await open(raw), key: b64(raw) };
  } catch {
    return null;
  }
}
/** Opens the deck with a key someone in the room shared. */
export async function openWithKey(key: string): Promise<unknown> {
  try {
    return await open(unb64(key));
  } catch {
    return null;
  }
}
