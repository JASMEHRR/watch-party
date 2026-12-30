// Glow Worms, the page: alone against the computer, on a phone, then three people in a made-up room in one pond,
// someone late, and people leaving.
// Usage: node tests/worms.mjs [siteUrl]
import { launch, makeChecker, sleep, waitFor } from './helpers.mjs';
import { gameRoom } from './gameroom.mjs';

const siteUrl = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const local = /localhost|127\.0\.0\.1/.test(siteUrl);
const { check, state } = makeChecker();
const browser = await launch();
const shots = 'E:/imp/scratch/watch-party/shots';
const st = (f) => f.evaluate(() => window.opiGame.state());
const errors = [];

async function alone() {
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(siteUrl + 'worms.html');
  await sleep(800);
  await p.screenshot({ path: `${shots}/worms-card.png` });
  await p.click('[data-level="easy"]');
  await p.click('#vs-computer');
  const a = await st(p);
  check('ten worms start, and the pond is full of dots', a.sides.length === 10 && a.sides.every((s) => s.alive) && a.food > 500, `${a.sides.length} worms, ${a.food} dots`);
  await p.mouse.move(1200, 360);
  await sleep(900);
  const c = await st(p);
  check('the worm goes where the mouse is', Math.abs(c.sides[0].a) < 0.35 || !c.sides[0].alive, String(c.sides[0].a));
  const len0 = c.sides[0].len;
  await p.mouse.down();
  await sleep(600);
  const fast = await st(p);
  await p.mouse.up();
  check('holding the button goes fast only when long enough', !fast.sides[0].fast || len0 > 16, `${len0} long, fast ${fast.sides[0].fast}`);
  if (local) {
    await p.evaluate(() => window.opiGame.hurry(50));
    await sleep(700);
    const grown = await st(p);
    check('worms grow by eating', grown.sides.some((s) => s.len > 40), grown.sides.map((s) => Math.round(s.len)).join());
    await p.screenshot({ path: `${shots}/worms-play.png` });
    const pace = await p.evaluate(() => new Promise((done) => {
      const t = [];
      const f = (n) => (t.push(n), t.length < 150 ? requestAnimationFrame(f) : done(t.slice(1).map((x, i) => x - t[i]).sort((x, y) => x - y)));
      requestAnimationFrame(f);
    }));
    check('it stays smooth', pace[Math.floor(pace.length * 0.95)] < 40, `middle ${pace[75].toFixed(1)} ms, slow ones ${pace[Math.floor(pace.length * 0.95)].toFixed(1)} ms`);
    await p.evaluate(() => window.opiGame.hurry(200));
    await p.waitForSelector('#card:not([hidden])');
    await sleep(300);
    await p.screenshot({ path: `${shots}/worms-end.png` });
    check('the end shows everyone in order', (await p.locator('#results li').count()) === 10 && /won/.test(await p.textContent('#card-title')));
    check('the longest you got is kept', (await p.evaluate(() => Number(localStorage.getItem('worms-best')))) > 0);
    check('and it counts against the computer', /worms\.html/.test(await p.evaluate(() => localStorage.getItem('opi-tally') ?? '')));
  }
  await p.context().close();
}
async function phone() {
  const p = await (await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(siteUrl + 'worms.html');
  await sleep(400);
  await p.screenshot({ path: `${shots}/worms-phone-card.png` });
  await p.tap('#vs-computer');
  await sleep(300);
  check('a phone gets a Fast button', await p.isVisible('#rush'));
  const cdp = await p.context().newCDPSession(p);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await touch('touchStart', 200, 600);
  await touch('touchMove', 200, 540);
  await sleep(600);
  const s = await st(p);
  check('a dragged finger steers', Math.abs(s.sides[0].a + Math.PI / 2) < 0.25 || !s.sides[0].alive, String(s.sides[0].a));
  await p.screenshot({ path: `${shots}/worms-phone.png` });
  await touch('touchEnd');
  check('the stick goes when the finger lifts', !(await p.isVisible('#stick')));
  await p.context().close();
}
async function room() {
  const r = gameRoom(browser, siteUrl, 'worms.html');
  const ann = await r.sit('ann', 'Ann');
  const ben = await r.sit('ben', 'Ben');
  await ann.f().click('#vs-room');
  await ben.f().waitForSelector('#join-room:not([hidden])');
  check('an invite says who it is from', /Ann/.test(await ben.f().textContent('#join-room')));
  await ben.f().click('#join-room');
  await ann.f().waitForSelector('#start-room:not([hidden])');
  await ann.f().click('#start-room');
  await waitFor(async () => (await st(ben.f()))?.seq > 5, 8000);
  const [a, b] = [await st(ann.f()), await st(ben.f())];
  check('both are in one pond, one screen runs it', a.runs && !b.runs && a.me === 0 && b.me === 1 && b.sides[0].name === 'Ann' && b.sides[1].name === 'You', JSON.stringify(b.sides.map((s) => s.name)));
  check('the guest sees the dots too', b.food > 500, String(b.food));
  const cy = await r.sit('cy', 'Cy');
  await cy.f().waitForSelector('#join-room:not([hidden])');
  await cy.f().click('#join-room');
  await waitFor(async () => (await st(cy.f()))?.seq > 0, 8000);
  const c = await st(cy.f());
  check('someone late takes over a worm', c?.me > 1 && c.sides.filter((s) => s.id).length === 3, JSON.stringify(c?.sides.map((s) => s.name)));
  await ben.f().evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown', bubbles: true })));
  const went = await waitFor(async () => { const s = (await st(ann.f())).sides[1]; return !s.alive || Math.abs(s.a - Math.PI / 2) < 0.3; }, 4000, 40);
  check('a guest steers their worm on every screen', !!went, JSON.stringify((await st(ann.f())).sides[1]));
  const same = () => waitFor(async () => {
    const [x, y, z] = await Promise.all([ann, ben, cy].map((q) => st(q.f())));
    const heads = (s) => s.sides.map((w) => (w.alive ? `${Math.round(w.x / 6)},${Math.round(w.y / 6)}` : '-')).join();
    return Math.abs(x.food - y.food) < 8 && Math.abs(y.food - z.food) < 8 && heads(x) === heads(y) && heads(y) === heads(z);
  }, 12000, 60);
  check('the pond is the same on all three screens', !!(await same()));
  if (local) {
    await ann.f().evaluate(() => window.opiGame.hurry(30));
    check('and still is a while later', !!(await same()));
  }
  await r.leave(cy);
  const back = await waitFor(async () => (await st(ann.f())).sides.filter((s) => s.id).length === 2, 5000);
  check('who leaves gives the worm back to the computer', !!back);
  if (local) {
    await ann.f().evaluate(() => window.opiGame.hurry(200));
    const over = await waitFor(async () => (await st(ben.f())).over && (await st(ann.f())).over, 6000);
    check('it ends on both screens', !!over);
    const list = (q) => q.f().$$eval('#results li', (l) => l.map((x) => x.querySelector('span').textContent).join());
    check('with the same result', (await list(ann)) === (await list(ben)), `${await list(ann)} | ${await list(ben)}`);
    await ann.f().click('#vs-room');
    await ben.f().waitForSelector('#join-room:not([hidden])');
    await ben.f().click('#join-room');
    await ann.f().waitForSelector('#start-room:not([hidden])');
    await ann.f().click('#start-room');
    await waitFor(async () => (await st(ben.f()))?.seq > 3, 8000);
  }
  await r.leave(ann);
  const told = await waitFor(async () => /left/.test(await ben.f().textContent('#card-text')), 5000);
  check('when the starter leaves the others are told', !!told);
  errors.push(...(r.errors ?? []));
}
try {
  await alone();
  await phone();
  await room();
  check('no errors on the page', !errors.length, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('the test ran to the end', false, e.stack);
}
await browser.close();
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
