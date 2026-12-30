// A link that breaks mid-call (a phone changing networks, Wi-Fi dropping for a moment). The two must find each other
// again by themselves, quickly, without anyone reloading. Ben's links are cut from his side; the page stays open.
// Usage: node tests/link-break.mjs [siteUrl]
import { launch, person, join, waitFor, sleep, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'https://onepieceit.vercel.app/';
const { check, state } = makeChecker();
const spy = () => {
  window.links = [];
  const Plain = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Plain {
    constructor(c) {
      super(c);
      window.links.push(this);
    }
  };
};
const aboard = (page) => page.$eval('#status', (e) => e.textContent).catch(() => '');
const both = async (a, b) => (await aboard(a)).includes('2 aboard') && (await aboard(b)).includes('2 aboard');
const [b1, b2] = await Promise.all([launch(), launch()]);
try {
  const ann = await person(b1, 'lb-ann', { init: spy });
  const ben = await person(b2, 'lb-ben', { init: spy });
  await join(ann, 'Ann', siteUrl, { cam: false, mic: false });
  await waitFor(async () => (await aboard(ann)).includes('captain'), 30000);
  await join(ben, 'Ben', ann.url(), { cam: false, mic: false });
  check('the two meet', !!(await waitFor(() => both(ann, ben), 45000).catch(() => false)));
  await sleep(3000);
  for (let round = 1; round <= 2; round++) {
    // How a dead path looks from inside: every link of Ben's stops carrying anything at once
    await ben.evaluate(() => window.links.forEach((pc) => pc.connectionState !== 'closed' && pc.close()));
    const t0 = Date.now();
    const gone = await waitFor(async () => !(await both(ann, ben)), 20000, 200).catch(() => false);
    const back = await waitFor(() => both(ann, ben), 90000, 500).catch(() => false);
    const s = Math.round((Date.now() - t0) / 1000);
    check(`break ${round}: they find each other again within 20 s`, !!back && s <= 20, back ? `${s} s${gone ? '' : ', the drop was not even seen'}` : `not back in 90 s. Ann: ${await aboard(ann)} | Ben: ${await aboard(ben)}`);
    await sleep(3000);
  }
} catch (e) {
  check('the test ran to the end', false, e.message.split('\n')[0]);
} finally {
  await Promise.all([b1.close(), b2.close()]);
}
console.log(`\n${state.passed ?? ''} passed, ${state.failed ?? 0} failed`);
process.exit(state.failed ? 1 : 0);
