// A network that blocks direct links (strict mobile data, some office and college Wi-Fi): Ben's browser may only use
// the relay. The room must still join, carry chat both ways and keep the call up for a while. Prints no logins.
// Usage: node tests/relay-only.mjs [siteUrl]   (needs a site where the relay is set up, like the live one)
import { launch, person, join, waitFor, sleep, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'https://onepieceit.vercel.app/';
const holdFor = Number(process.env.HOLD_MS ?? 60000);
const { check, state } = makeChecker();

// Every connection in this browser may only go through a relay, and is kept in a list to read later
const relayOnly = () => {
  window.links = [];
  const Plain = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Plain {
    constructor(c = {}) {
      super({ ...c, iceTransportPolicy: 'relay' });
      window.links.push(this);
    }
  };
};
const ways = (page) =>
  page.evaluate(async () => {
    const out = [];
    for (const pc of window.links ?? []) {
      if (pc.connectionState !== 'connected') continue;
      const s = await pc.getStats();
      for (const v of s.values()) if (v.type === 'transport') { const p = s.get(v.selectedCandidatePairId); if (p) out.push(`${s.get(p.localCandidateId)?.candidateType}/${s.get(p.remoteCandidateId)?.candidateType}`); }
    }
    return out;
  });
const aboard = (page) => page.$eval('#status', (e) => e.textContent).catch(() => '');

const [b1, b2] = await Promise.all([launch(), launch()]);
try {
  const ann = await person(b1, 'ro-ann');
  const ben = await person(b2, 'ro-ben', { init: relayOnly });
  await join(ann, 'Ann', siteUrl, { cam: false, mic: false });
  await waitFor(async () => (await aboard(ann)).includes('captain'), 30000);
  const t0 = Date.now();
  await join(ben, 'Ben', ann.url(), { cam: false, mic: false });
  const met = await waitFor(async () => (await aboard(ann)).includes('2 aboard') && (await aboard(ben)).includes('2 aboard'), 45000).catch(() => false);
  check('someone who can only use the relay still joins', !!met, met ? `${Math.round((Date.now() - t0) / 1000)} s` : `Ann: ${await aboard(ann)} | Ben: ${await aboard(ben)}`);
  const w = await ways(ben);
  check('and their link really goes through the relay', w.length > 0 && w.every((x) => x.includes('relay')), w.join(' ') || 'no open link');
  // Chat both ways
  const say = async (page, text) => {
    if (!(await page.isVisible('#chat-input'))) await page.click('#chat-fab').catch(() => undefined);
    await page.fill('#chat-input', text);
    await page.click('#chat-form button');
  };
  const heard = (page, text) => waitFor(() => page.$eval('#messages', (e, t) => e.textContent.includes(t), text), 15000).catch(() => false);
  await say(ben, 'from ben 71');
  check('a message from them arrives', !!(await heard(ann, 'from ben 71')));
  await say(ann, 'from ann 72');
  check('and one to them arrives', !!(await heard(ben, 'from ann 72')));
  // Stays up
  let drops = 0;
  let was = true;
  for (const end = Date.now() + holdFor; Date.now() < end; ) {
    await sleep(2000);
    const up = (await aboard(ann)).includes('2 aboard') && (await aboard(ben)).includes('2 aboard');
    if (was && !up) drops++;
    was = up;
  }
  check(`the call stays up for ${holdFor / 1000} s`, drops === 0 && was, `${drops} drops`);
} catch (e) {
  check('the test ran to the end', false, e.message.split('\n')[0]);
} finally {
  await Promise.all([b1.close(), b2.close()]);
}
console.log(`\n${state.passed ?? ''} passed, ${state.failed ?? 0} failed`);
process.exit(state.failed ? 1 : 0);
