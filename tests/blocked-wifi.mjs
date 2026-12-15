// Wi-Fi that blocks two people from reaching each other: Asha and Bilal cannot connect directly, but both reach
// Bridge. They should still see each other in the room and chat, carried through Bridge.
// Usage: node tests/blocked-wifi.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, sleep, tileVideoState } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browser = await launch();

// Runs in Asha's and Bilal's browsers. Each tags its own connection offers, and any connection whose other end
// carries the tag gets no network routes, so it can never connect. Connections to Bridge are untouched.
const blockEachOther = () => {
  const P = RTCPeerConnection.prototype;
  const getLocal = Object.getOwnPropertyDescriptor(P, 'localDescription').get;
  const tag = (d) => (d ? { type: d.type, sdp: d.sdp.replace(/^s=.*$/m, 's=blocked-wifi'), toJSON() { return { type: this.type, sdp: this.sdp }; } } : d);
  Object.defineProperty(P, 'localDescription', { get() { return tag(getLocal.call(this)); }, configurable: true });
  const setRemote = P.setRemoteDescription;
  P.setRemoteDescription = function (desc, ...rest) {
    if (desc?.sdp && /^s=blocked-wifi$/m.test(desc.sdp)) {
      this.__blocked = true;
      (window.__blockedPcs ||= []).push(this);
      desc = { type: desc.type, sdp: desc.sdp.split(/\r?\n/).filter((l) => !l.startsWith('a=candidate')).join('\r\n') };
    }
    return setRemote.call(this, desc, ...rest);
  };
  const addCand = P.addIceCandidate;
  P.addIceCandidate = function (...args) {
    if (this.__blocked) return Promise.resolve();
    return addCand.apply(this, args);
  };
};

const status = (p) => p.$eval('#status', (e) => e.textContent).catch(() => '');
const peopleNames = (p) => p.$$eval('#people-list li', (els) => els.map((e) => e.textContent)).catch(() => []);
const messages = (p) => p.$$eval('#messages li', (els) => els.map((e) => e.textContent)).catch(() => []);

try {
  const bridge = await person(browser, 'bridge');
  await bridge.goto(siteUrl);
  await bridge.fill('#name-input', 'Bridge');
  await bridge.click('#lobby-btn');
  await bridge.waitForSelector('#app:not([hidden])');
  await waitFor(() => status(bridge).then((s) => s.includes('you are the captain')), 30000);
  const roomUrl = bridge.url();

  const asha = await person(browser, 'asha', { init: blockEachOther });
  await join(asha, 'Asha', roomUrl, { cam: true, mic: false });
  await waitFor(() => status(bridge).then((s) => s.includes('2 aboard')), 30000);
  const bilal = await person(browser, 'bilal', { init: blockEachOther });
  await join(bilal, 'Bilal', roomUrl, { cam: true, mic: false });
  check('Bridge sees all three', !!(await waitFor(() => status(bridge).then((s) => s.includes('3 aboard')), 30000)), await status(bridge));

  // The direct link between Asha and Bilal really is blocked
  await sleep(8000);
  const direct = await asha.evaluate(() => (window.__blockedPcs || []).map((pc) => pc.connectionState));
  check('Asha and Bilal tried to connect directly', direct.length > 0, direct.join(','));
  check('and that direct link never connected', !direct.includes('connected'), direct.join(','));

  check('Asha still sees 3 aboard', !!(await waitFor(() => status(asha).then((s) => s.includes('3 aboard')), 30000)), await status(asha));
  check('Bilal still sees 3 aboard', !!(await waitFor(() => status(bilal).then((s) => s.includes('3 aboard')), 30000)), await status(bilal));

  await asha.fill('#chat-input', 'hello from asha').catch(async () => {
    await asha.keyboard.press('Enter');
    await asha.fill('#chat-input', 'hello from asha');
  });
  await asha.press('#chat-input', 'Enter');
  const got = await waitFor(async () => (await messages(bilal)).some((m) => m.includes('hello from asha')), 20000);
  check('Bilal gets Asha\'s chat through Bridge', !!got, (await messages(bilal)).slice(-3).join(' | '));

  await bilal.fill('#chat-input', 'hi asha').catch(async () => {
    await bilal.keyboard.press('Enter');
    await bilal.fill('#chat-input', 'hi asha');
  });
  await bilal.press('#chat-input', 'Enter');
  const back = await waitFor(async () => (await messages(asha)).some((m) => m.includes('hi asha')), 20000);
  check('Asha gets Bilal\'s reply', !!back, (await messages(asha)).slice(-3).join(' | '));
  const camOf = (p, who) => waitFor(async () => { const v = await tileVideoState(p, who); return v && v.w > 0 && v.ready >= 2 ? v : null; }, 40000);
  const ab = await camOf(asha, 'Bilal');
  check('Asha sees Bilal\'s camera, sent on by Bridge', !!ab, JSON.stringify(ab ?? (await tileVideoState(asha, 'Bilal'))));
  const ba = await camOf(bilal, 'Asha');
  check('Bilal sees Asha\'s camera, sent on by Bridge', !!ba, JSON.stringify(ba ?? (await tileVideoState(bilal, 'Asha'))));
  await asha.screenshot({ path: 'E:/imp/scratch/watch-party/blocked-asha.png' });
  console.log('people seen by Asha:', (await peopleNames(asha)).join(' | '));
} catch (e) {
  console.log('FAIL (error)', e.message);
  state.failed++;
} finally {
  await browser.close();
  console.log(`${state.passed}/${state.passed + state.failed} passed`);
  process.exit(state.failed ? 1 : 0);
}
