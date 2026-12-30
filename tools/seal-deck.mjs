// Seals the private deck into public/d.bin. The deck's words and the code stay outside this repo.
// node tools/seal-deck.mjs [path to deck-source.mjs]   (the code is read from code.txt beside it)
import { pathToFileURL } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { webcrypto as crypto } from 'node:crypto';
import { dirname, join } from 'node:path';

const ROUNDS = 400000; // the same as src/deck-lock.ts
const src = process.argv[2] ?? 'E:/imp/private/watch-party/deck-source.mjs';
let code;
try {
  code = readFileSync(join(dirname(src), 'code.txt'), 'utf8').trim();
} catch (e) {
  console.error(`No code.txt beside ${src}: ${e.message}`);
  process.exit(1);
}
const deck = (await import(pathToFileURL(src).href)).default;
const kinds = new Set(['cards', 'dice', 'wheel', 'match', 'likely', 'pact', 'lead', 'rows', 'days', 'flow']);
for (const g of deck.games ?? []) if (!g.id || !kinds.has(g.type) || !g.title) throw new Error(`bad game ${JSON.stringify(g).slice(0, 80)}`);
const salt = crypto.getRandomValues(new Uint8Array(16));
const iv = crypto.getRandomValues(new Uint8Array(12));
const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
const raw = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, base, 256));
const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, gzipSync(Buffer.from(JSON.stringify(deck)))));
writeFileSync(new URL('../public/d.bin', import.meta.url), Buffer.concat([Buffer.from('OPD1'), salt, iv, body]));
console.log(`sealed ${deck.games.length} games, ${body.length} bytes`);
