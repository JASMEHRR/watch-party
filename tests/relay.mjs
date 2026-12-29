// The relay really carries a connection: two ends in one browser that may only meet through it. Prints no logins.
// Usage: node tests/relay.mjs [siteUrl]   (needs the live site, where the relay is set up)
import { launch, person, join, waitFor, sleep, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'https://onepieceit.vercel.app/';
const { check, state } = makeChecker();
const browser = await launch();
const page = await (await browser.newContext()).newPage();
await page.goto(siteUrl, { waitUntil: 'domcontentloaded' });
const list = await page.evaluate(async () => {
  const r = await fetch('/api/turn');
  const servers = await r.json();
  return { status: r.status, error: servers.error, urls: Array.isArray(servers) ? servers.flatMap((s) => s.urls) : [] };
});
check('the site hands out relay servers', list.status === 200 && list.urls.length > 0, list.error ?? list.urls.join(' '));
for (const way of ['udp', 'tcp']) {
  const got = await page.evaluate(async (transport) => {
    const servers = (await (await fetch('/api/turn')).json()).map((s) => ({ ...s, urls: s.urls.filter((u) => u.includes(`transport=${transport}`)) })).filter((s) => s.urls.length);
    if (!servers.length) return { why: 'no address for it' };
    const config = { iceServers: servers, iceTransportPolicy: 'relay' };
    const [a, b] = [new RTCPeerConnection(config), new RTCPeerConnection(config)];
    let why = '';
    for (const [x, y] of [[a, b], [b, a]]) {
      x.onicecandidate = (e) => e.candidate && y.addIceCandidate(e.candidate).catch(() => undefined);
      x.onicecandidateerror = (e) => (why = `${e.errorCode} ${e.errorText}`);
    }
    const began = performance.now();
    const channel = a.createDataChannel('x');
    const said = new Promise((ok) => (b.ondatachannel = (e) => (e.channel.onmessage = (m) => ok(m.data))));
    channel.onopen = () => channel.send('ahoy');
    await a.setLocalDescription();
    await b.setRemoteDescription(a.localDescription);
    await b.setLocalDescription();
    await a.setRemoteDescription(b.localDescription);
    const text = await Promise.race([said, new Promise((ok) => setTimeout(ok, 15000, null))]);
    a.close();
    b.close();
    return { text, why, ms: Math.round(performance.now() - began) };
  }, way);
  check(`a message goes through the relay (${way})`, got.text === 'ahoy', got.text ? `${got.ms} ms` : got.why || 'nothing in 15 seconds');
}
// The relay is only a fallback: a call that began on it moves over as soon as a direct way turns up.
const moved = await page.evaluate(async () => {
  const servers = await (await fetch('/api/turn')).json();
  const [a, b] = [new RTCPeerConnection({ iceServers: servers }), new RTCPeerConnection({ iceServers: servers })];
  const direct = [];
  let late = false;
  for (const [x, y] of [[a, b], [b, a]])
    x.onicecandidate = (e) => {
      if (!e.candidate) return;
      const add = () => y.addIceCandidate(e.candidate).catch(() => undefined);
      if (e.candidate.type === 'relay' || late) add();
      else direct.push(add);
    };
  const way = async () => {
    const s = await a.getStats();
    const t = [...s.values()].find((v) => v.type === 'transport');
    const p = t && s.get(t.selectedCandidatePairId);
    return p ? [s.get(p.localCandidateId)?.candidateType, s.get(p.remoteCandidateId)?.candidateType].join('/') : 'none';
  };
  a.createDataChannel('x');
  const bare = (d) => ({ type: d.type, sdp: d.sdp.replace(/a=candidate:.*\r\n/g, '') });
  await a.setLocalDescription();
  await b.setRemoteDescription(bare(a.localDescription));
  await b.setLocalDescription();
  await a.setRemoteDescription(bare(b.localDescription));
  const till = async (ok, ms) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (await ok()) return Math.round(performance.now() - t0); await new Promise((r) => setTimeout(r, 100)); } return -1; };
  await till(() => a.connectionState === 'connected', 12000);
  const first = await way();
  late = true;
  direct.forEach((add) => add());
  const took = await till(async () => !(await way()).includes('relay'), 12000);
  const last = await way();
  a.close();
  b.close();
  return { first, last, took };
});
check('a call that begins on the relay leaves it when a direct way turns up', moved.first.includes('relay') && moved.took >= 0, `${moved.first} to ${moved.last}, ${moved.took} ms`);
await browser.close();

// A real room, with the relay on offer: two people who can reach each other do not use it.
{
  const [b1, b2] = await Promise.all([launch(), launch()]);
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
  const ann = await person(b1, 'relay-ann');
  const ben = await person(b2, 'relay-ben');
  await ann.addInitScript(spy);
  await ben.addInitScript(spy);
  await join(ann, 'Ann', siteUrl);
  await waitFor(() => ann.$eval('#status', (e) => e.textContent.includes('captain')).catch(() => false), 30000);
  await join(ben, 'Ben', ann.url());
  await waitFor(() => ann.$eval('#status', (e) => e.textContent.includes('2 aboard')).catch(() => false), 30000);
  await sleep(8000);
  const use = await ann.evaluate(async () => {
    const out = { ways: [], offered: false, relayBytes: 0, directBytes: 0 };
    for (const pc of window.links) {
      if (pc.connectionState !== 'connected') continue;
      out.offered ||= pc.getConfiguration().iceServers.some((s) => [s.urls].flat().some((u) => u.startsWith('turn')));
      const s = await pc.getStats();
      for (const v of s.values()) {
        if (v.type === 'transport') { const p = s.get(v.selectedCandidatePairId); if (p) out.ways.push(`${s.get(p.localCandidateId)?.candidateType}/${s.get(p.remoteCandidateId)?.candidateType}`); }
        if (v.type === 'candidate-pair') {
          const relayed = [v.localCandidateId, v.remoteCandidateId].some((i) => s.get(i)?.candidateType === 'relay');
          out[relayed ? 'relayBytes' : 'directBytes'] += (v.bytesSent ?? 0) + (v.bytesReceived ?? 0);
        }
      }
    }
    return out;
  });
  check('a room with the relay on offer goes direct', use.offered && use.ways.length > 0 && use.ways.every((w) => !w.includes('relay')), JSON.stringify(use));
  check('and next to nothing went through the relay', use.directBytes > 100000 && use.relayBytes < use.directBytes / 50);
  await Promise.all([b1.close(), b2.close()]);
}
console.log(`\n${state.passed ?? ''} passed, ${state.failed ?? 0} failed`);
process.exit(state.failed ? 1 : 0);
