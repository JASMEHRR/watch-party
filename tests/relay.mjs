// The relay really carries a connection: two ends in one browser that may only meet through it. Prints no logins.
// Usage: node tests/relay.mjs [siteUrl]   (needs the live site, where the relay is set up)
import { launch, makeChecker } from './helpers.mjs';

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
await browser.close();
console.log(`\n${state.passed ?? ''} passed, ${state.failed ?? 0} failed`);
process.exit(state.failed ? 1 : 0);
