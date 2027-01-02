// What a local link says when the browser cannot read it. Usage: node tests/link-message.mjs
import { makeChecker } from './helpers.mjs';
import { load } from './bundle.mjs';
const { check, state } = makeChecker();
let perms = {};
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { permissions: { query: async ({ name }) => { if (!(name in perms)) throw new TypeError('unknown'); return { state: perms[name] }; } } } });
globalThis.location = { protocol: 'https:', hostname: 'onepieceit.vercel.app' };
globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
const { LinkSource } = await load('sources.ts');
const says = async (p) => { perms = p; return LinkSource.open('http://127.0.0.1:11470/abc/0?').then(() => 'opened', (e) => e.message); };
check('Chrome refusing is named', /^Chrome is blocking/.test(await says({ 'local-network-access': 'denied' })));
check('also when only the newer name is refused', /^Chrome is blocking/.test(await says({ 'local-network-access': 'prompt', 'loopback-network': 'denied' })));
const other = await says({ 'local-network-access': 'granted' });
check('otherwise the permission comes before the helper', other.indexOf('Local network access') > 0 && other.indexOf('Local network access') < other.indexOf('link helper.bat'), other);
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
