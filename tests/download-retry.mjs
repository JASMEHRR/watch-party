// The movie keeps coming after a moment when every piece fails at once (a network blip), with nothing else
// happening in the room to wake the download up. Usage: node tests/download-retry.mjs
import { makeChecker, sleep } from './helpers.mjs';
import { load } from './bundle.mjs';

globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 };
const { Downloader } = await load('transfer.ts');
const { check, state } = makeChecker();
const have = new Set();
const store = { count: 6, meta: { chunkSize: 1 }, memoryOnly: false, has: (i) => have.has(i), get complete() { return have.size === 6; }, wants: () => true, put: async (i) => void have.add(i) };
let blip = true;
let asked = 0;
const d = new Downloader(store, () => [{ peerId: 'cap', full: true }], async () => {
  asked++;
  await sleep(20);
  if (blip) throw new Error('timed out');
  return new ArrayBuffer(1);
});
d.pump();
await sleep(700);
blip = false;
const failed = asked;
await sleep(6000);
check('pieces were lost in the blip', failed > 0, `${failed} asked for`);
check('the rest of the movie comes by itself afterwards', have.size === 6, `${have.size} of 6 pieces`);
d.stop();
const quiet = asked;
await sleep(4500);
check('a stopped download asks for nothing more', asked === quiet);
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
