// A made-up room for testing one game page: each person has their own storage, and what the game sends passes through
// here, so no call is needed. sit() opens the page for one person; the others hear about it as they would in a room.
import { waitFor } from './helpers.mjs';

/** lag: how many milliseconds a message takes, a new number for each. They still arrive in order. */
/** deck: the room's private deck once unlocked (null while it is put away). */
export function gameRoom(browser, siteUrl, page, lag = null, { deck = null } = {}) {
  const due = new Map();
  const people = new Map();
  const errors = [];
  const HARNESS = `<!doctype html><body style="margin:0"><script>
    let here = false;
    addEventListener('message', (e) => {
      if (e.source === window || !e.data) return;
      if (e.data.opi === 'game-hello') { here = true; window.hello(); }
      else if (e.data.opi === 'game-send') window.out(JSON.stringify(e.data.d), e.data.to ?? '');
    });
    window.into = (m) => here && document.querySelector('iframe').contentWindow.postMessage(m, location.origin);
  </script><iframe src="/${page}" style="border:0;width:100vw;height:100vh"></iframe></body>`;
  const mates = (id) => [...people.values()].filter((p) => p.id !== id).map((p) => ({ id: p.id, name: p.name }));
  const tell = () => {
    for (const p of people.values()) void p.page.evaluate((m) => window.into(m), { opi: 'game-mates', mates: mates(p.id) }).catch(() => undefined);
  };
  /** ctx: sit again with the storage of an earlier visit (the context of a page that left). */
  async function sit(id, name, viewport = { width: 1100, height: 700 }, ctx = null) {
    const p = await (ctx ?? (await browser.newContext({ viewport }))).newPage();
    p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    const me = {
      id,
      name,
      page: p,
      f: () => p.frames().find((x) => x.url().includes(page)),
      state: () => me.f().evaluate(() => window.opiGame.state()),
      click: (sel) => me.f().click(sel, { timeout: 5000 }),
      text: (sel) => me.f().textContent(sel),
      sees: (sel) => me.f().isVisible(sel),
      send: (d, to = '') => p.evaluate(([x, t]) => window.out(JSON.stringify(x), t), [d, to]),
    };
    await p.exposeFunction('hello', () => {
      people.set(id, me);
      tell();
      return p.evaluate((m) => window.into(m), { opi: 'game-ready', self: { id, name }, mates: mates(id), invite: null, deck });
    });
    await p.exposeFunction('out', async (d, to) => {
      if (lag) {
        const at = Math.max(due.get(id) ?? 0, performance.now() + lag());
        due.set(id, at);
        await new Promise((ok) => setTimeout(ok, at - performance.now()));
      }
      for (const o of people.values())
        if (o.id !== id && (!to || o.id === to)) void o.page.evaluate((m) => window.into(m), { opi: 'game-msg', from: id, d: JSON.parse(d) }).catch(() => undefined);
    });
    await p.route('**/harness.html', (r) => r.fulfill({ contentType: 'text/html', body: HARNESS }));
    await p.goto(siteUrl.replace(/\/?$/, '/') + 'harness.html');
    await waitFor(() => people.has(id), 8000, 40);
    await waitFor(() => me.f().evaluate(() => !!window.opiGame?.room()), 5000, 40);
    return me;
  }
  async function leave(who) {
    people.delete(who.id);
    await who.page.close();
    tell();
  }
  /** Closes everyone's page, so a long test does not pile them up. */
  async function close() {
    for (const p of [...people.values()]) await p.page.context().close();
    people.clear();
  }
  /** Turns the hidden games on or off. */
  async function setDeck(d) {
    deck = d;
    for (const p of people.values()) await p.page.evaluate((m) => window.into(m), { opi: 'game-deck', deck: d }).catch(() => undefined);
  }
  return { sit, leave, close, setDeck, errors };
}
