// Land Grab, the page: alone against the computer, then three people in a made-up room on one sheet, someone late, a lost
// message, and people leaving.
// Usage: node tests/land.mjs [siteUrl]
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
  await p.goto(siteUrl + 'land.html');
  await sleep(500);
  await p.click('#full');
  check('opened on its own it has a full screen button', !!(await waitFor(() => p.evaluate(() => !!document.fullscreenElement), 3000)));
  await p.click('#full');
  await waitFor(() => p.evaluate(() => !document.fullscreenElement), 3000);
  await p.screenshot({ path: `${shots}/land-card.png` });
  await p.click('[data-level="easy"]');
  await p.click('#vs-computer');
  const a = await st(p);
  check('eight boats start, each with some land', a.sides.length === 8 && a.sides.every((s) => s.alive), JSON.stringify(a.sides[0]));
  // Keys, then the mouse
  const from = a.sides[0];
  for (const [k, ms] of [['ArrowLeft', 650], ['ArrowUp', 650], ['ArrowRight', 650], ['ArrowDown', 900]]) {
    await p.keyboard.down(k);
    await sleep(ms);
    await p.keyboard.up(k);
  }
  const b = await st(p);
  check('the keys steer the boat', Math.hypot(b.sides[0].x - from.x, b.sides[0].y - from.y) > 1);
  await p.mouse.move(1200, 360);
  await sleep(700);
  const c = await st(p);
  check('the boat goes where the mouse is', Math.abs(c.sides[0].a) < 0.35 || !c.sides[0].alive, String(c.sides[0].a));
  if (local) {
    await p.evaluate(() => window.opiGame.hurry(60));
    await sleep(700);
    await p.screenshot({ path: `${shots}/land-play.png` });
    const pace = await p.evaluate(() => new Promise((done) => {
      const t = [];
      const f = (n) => (t.push(n), t.length < 150 ? requestAnimationFrame(f) : done(t.slice(1).map((x, i) => x - t[i]).sort((x, y) => x - y)));
      requestAnimationFrame(f);
    }));
    check('it stays smooth', pace[Math.floor(pace.length * 0.95)] < 40, `middle ${pace[75].toFixed(1)} ms, slow ones ${pace[Math.floor(pace.length * 0.95)].toFixed(1)} ms`);
    await p.evaluate(() => window.opiGame.hurry(200));
    await p.waitForSelector('#card:not([hidden])');
    await sleep(300);
    await p.screenshot({ path: `${shots}/land-end.png` });
    check('the end shows everyone in order', (await p.locator('#results li').count()) === 8 && /won/.test(await p.textContent('#card-title')));
    check('the best share is kept', (await p.evaluate(() => Number(localStorage.getItem('land-best')))) > 0);
    check('and it counts against the computer', /Computer/.test(await p.evaluate(() => localStorage.getItem('opi-tally') ?? '')));
  }
  await p.context().close();
}
async function phone() {
  const p = await (await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(siteUrl + 'land.html');
  await sleep(400);
  await p.screenshot({ path: `${shots}/land-phone-card.png` });
  await p.tap('#vs-computer');
  const cdp = await p.context().newCDPSession(p);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await touch('touchStart', 200, 600);
  await touch('touchMove', 200, 540);
  await sleep(500);
  const s = await st(p);
  check('a dragged finger steers', Math.abs(s.sides[0].a + Math.PI / 2) < 0.2, String(s.sides[0].a));
  check('the stick shows under the finger', await p.isVisible('#stick'));
  await p.screenshot({ path: `${shots}/land-phone.png` });
  await touch('touchEnd');
  check('and goes when it lifts', !(await p.isVisible('#stick')));
  await p.context().close();
}
/** On a slow, uneven connection the one who joined still steers without delay and sees steady boats. */
async function slow() {
  const r = gameRoom(browser, siteUrl, 'land.html', () => 60 + Math.random() * (Math.random() < 0.1 ? 260 : 70));
  const [ann, ben] = [await r.sit('ann', 'Ann'), await r.sit('ben', 'Ben')];
  await ann.f().click('#vs-room');
  await ben.f().click('#join-room', { timeout: 8000 });
  await ann.f().click('#start-room', { timeout: 8000 });
  await waitFor(async () => (await st(ben.f()))?.seq > 8, 8000);
  const got = await ben.f().evaluate(() => new Promise((done) => {
    const t0 = performance.now();
    const from = window.opiGame.state().sides[1].a;
    let turned = 0;
    const v = [];
    let was = null;
    dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: innerWidth / 2 + Math.cos(from + 1.5) * 200, clientY: innerHeight / 2 + Math.sin(from + 1.5) * 200 }));
    const f = (n) => {
      const s = window.opiGame.state().sides;
      if (!turned && Math.abs(Math.sin(s[1].a - from)) > 0.3) turned = performance.now() - t0;
      if (was) for (const i of [2, 3, 4]) if (s[i].alive && was.s[i].alive) v.push(Math.hypot(s[i].x - was.s[i].x, s[i].y - was.s[i].y) / ((n - was.n) / 1000));
      was = { n, s };
      if (n - t0 < 5000) requestAnimationFrame(f);
      else done({ turned, v: v.sort((a, b) => a - b) });
    };
    requestAnimationFrame(f);
  }));
  const at = (x) => got.v[Math.floor(got.v.length * x)];
  check('a slow connection: your boat turns at once', got.turned > 0 && got.turned < 160, `${Math.round(got.turned)} ms`);
  check('a slow connection: the others sail steadily', at(0.1) > 6 && at(0.9) < 22, `${at(0.1).toFixed(0)} to ${at(0.9).toFixed(0)}`);
  await r.close();
  errors.push(...r.errors);
}
async function room() {
  const r = gameRoom(browser, siteUrl, 'land.html');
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
  check('both are on one sheet, one screen runs it', a.runs && !b.runs && a.me === 0 && b.me === 1 && b.sides[0].name === 'Ann' && b.sides[1].name === 'You', JSON.stringify(b.sides.map((s) => s.name)));
  // Ben steers from his own screen
  const cy = await r.sit('cy', 'Cy');
  await cy.f().waitForSelector('#join-room:not([hidden])');
  await cy.f().click('#join-room');
  await waitFor(async () => (await st(cy.f()))?.seq > 0, 8000);
  const c = await st(cy.f());
  check('someone late takes over a boat', c?.me > 1 && c.sides.filter((s) => s.id).length === 3, JSON.stringify(c?.sides.map((s) => s.name)));
  await waitFor(async () => (await st(ann.f())).sides.some((s) => s.name === 'Cy') && (await st(ben.f())).sides.some((s) => s.name === 'Cy'), 4000);
  check('everyone sees their name', (await st(ben.f())).sides.some((s) => s.name === 'Cy'));
  await ben.f().evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown', bubbles: true })));
  const went = await waitFor(async () => Math.abs((await st(ann.f())).sides[1].a - Math.PI / 2) < 0.25, 4000, 40);
  check('a guest steers their boat on every screen', !!went, JSON.stringify((await st(ann.f())).sides[1]));
  // The same land everywhere. Messages are on the way all the time, so look until the three agree.
  const same = () => waitFor(async () => {
    const [x, y, z] = await Promise.all([ann, ben, cy].map((q) => st(q.f())));
    return x.grid === y.grid && y.grid === z.grid;
  }, 12000, 60);
  check('the land is the same on all three screens', !!(await same()));
  if (local) {
    await ann.f().evaluate(() => window.opiGame.hurry(30));
    check('and still is a while later', !!(await same()));
  }
  await r.leave(cy);
  const back = await waitFor(async () => (await st(ann.f())).sides.filter((s) => s.id).length === 2, 5000);
  check('who leaves gives the boat back to the computer', !!back);
  if (local) {
    await ann.f().evaluate(() => window.opiGame.hurry(200));
    const over = await waitFor(async () => (await st(ben.f())).over && (await st(ann.f())).over, 6000);
    check('it ends on both screens', !!over);
    const list = (q) => q.f().$$eval('#results li', (l) => l.map((x) => x.querySelector('span').textContent).join());
    check('with the same result', (await list(ann)) === (await list(ben)), `${await list(ann)} | ${await list(ben)}`);
    const tally = await ben.f().evaluate(() => localStorage.getItem('opi-tally') ?? '');
    check('it counts in the running score', /land\.html/.test(tally), tally);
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
  await slow();
  await room();
  check('no errors on the page', !errors.length, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('the test ran to the end', false, e.stack);
}
await browser.close();
console.log(`\n${state.passed} passed, ${state.failed} failed`);
process.exit(state.failed ? 1 : 0);
