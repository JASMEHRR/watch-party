// A shared screen reaches everyone and takes everyone's main screen: also people whose Wi-Fi blocks a direct link to
// the sharer, people who join later, a phone, and someone whose copy got lost. A film that was playing waits.
//   node tests/share-reach.mjs [siteUrl] [videoPath]
import { launch, person, join, sleep, waitFor, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const videoPath = process.argv[3] || 'E:/imp/scratch/watch-party/test.mp4';
const { check, state } = makeChecker();
const browsers = await Promise.all([launch(), launch(), launch(), launch()]);

// Asha's and Bilal's browsers cannot connect to each other (see blocked-wifi.mjs)
const blockEachOther = () => {
  const P = RTCPeerConnection.prototype;
  const getLocal = Object.getOwnPropertyDescriptor(P, 'localDescription').get;
  const tag = (d) => (d ? { type: d.type, sdp: d.sdp.replace(/^s=.*$/m, 's=blocked-wifi'), toJSON() { return { type: this.type, sdp: this.sdp }; } } : d);
  Object.defineProperty(P, 'localDescription', { get() { return tag(getLocal.call(this)); }, configurable: true });
  const setRemote = P.setRemoteDescription;
  P.setRemoteDescription = function (desc, ...rest) {
    if (desc?.sdp && /^s=blocked-wifi$/m.test(desc.sdp)) {
      this.__blocked = true;
      desc = { type: desc.type, sdp: desc.sdp.split(/\r?\n/).filter((l) => !l.startsWith('a=candidate')).join('\r\n') };
    }
    return setRemote.call(this, desc, ...rest);
  };
  const addCand = P.addIceCandidate;
  P.addIceCandidate = function (...args) {
    return this.__blocked ? Promise.resolve() : addCand.apply(this, args);
  };
};
/** The shared screen fills this person's main screen, with a moving picture. */
const onMain = (p) =>
  p.evaluate(() => {
    const v = document.querySelector('.stage > .screens .screen-tile:not([hidden]) video');
    return !!v && v.videoWidth > 0 && !v.paused && v.getBoundingClientRect().width > innerWidth * 0.6;
  });
const sees = async (p, ms) => {
  const t = Date.now();
  const ok = await waitFor(() => onMain(p), ms).catch(() => false);
  return [!!ok, `${((Date.now() - t) / 1000).toFixed(1)} s`];
};
const aboard = (p, n) => waitFor(() => p.$eval('#status', (e, k) => e.textContent.includes(`${k} aboard`), n), 30000);

try {
  const [bridge, asha, bilal] = await Promise.all([
    person(browsers[0], 'bridge'),
    person(browsers[1], 'asha', { init: blockEachOther }),
    person(browsers[2], 'bilal', { init: blockEachOther, pro: false, viewport: { width: 390, height: 844 } }),
  ]);
  await join(bridge, 'Bridge', siteUrl, { mic: false });
  await waitFor(() => bridge.$eval('#status', (e) => e.textContent.includes('captain')));
  await join(asha, 'Asha', bridge.url(), { mic: false });
  await aboard(bridge, 2);
  await join(bilal, 'Bilal', bridge.url(), { mic: false });
  await aboard(bilal, 3);

  await asha.click('#share-btn');
  check('the sharer has it on the main screen', ...(await sees(asha, 15000)));
  check('someone with a direct link sees it', ...(await sees(bridge, 15000)));
  check('someone whose Wi-Fi blocks the sharer sees it too, on a phone', ...(await sees(bilal, 30000)));
  await bilal.screenshot({ path: 'E:/imp/scratch/watch-party/shots/share-reach-phone.png' });

  const late = await person(browsers[3], 'late', { pro: false });
  await join(late, 'Dev', bridge.url(), { cam: false, mic: false });
  check('someone who joins later sees it', ...(await sees(late, 20000)));

  // The copy is lost on the way: it is asked for again, by itself
  await bridge.evaluate(() => document.querySelector('.screen-tile video').srcObject.getTracks().forEach((t) => t.stop()));
  await sleep(300);
  const again = await waitFor(() => bridge.evaluate(() => {
    const v = document.querySelector('.stage > .screens .screen-tile video');
    return !!v && v.videoWidth > 0 && v.srcObject.getVideoTracks()[0]?.readyState === 'live';
  }), 15000).catch(() => false);
  check('a lost picture comes back by itself', !!again);

  await asha.click('#share-btn');
  const over = await waitFor(async () => (await Promise.all([bridge, bilal, late].map((p) => p.$$eval('.screen-tile', (t) => t.length)))).every((n) => n === 0), 15000).catch(() => false);
  check('when it stops, it is gone for everyone', !!over);

  // Over a film
  await bridge.setInputFiles('#file-input', videoPath);
  await waitFor(() => bridge.evaluate(() => window.opiMedia().ready >= 2), 30000);
  await bridge.evaluate(() => document.getElementById('mc-play').click());
  await waitFor(() => late.evaluate(() => !!window.opiMedia().room?.playing), 15000);
  await asha.click('#share-btn');
  const all = await Promise.all([bridge, bilal, late].map((p) => sees(p, 30000)));
  check('a share started over a playing film takes the main screen for everyone', all.every(([ok]) => ok), all.map((x) => x.join(' ')).join(', '));
  check('and the film waits', !!(await waitFor(() => late.evaluate(() => window.opiMedia().room?.playing === false), 10000).catch(() => false)));
} catch (e) {
  check('no crash', false, e.message.split('\n')[0]);
} finally {
  await Promise.all(browsers.map((b) => b.close()));
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
