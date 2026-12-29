// Eight Ball against someone in the room: the host invites, the friend gets a Join toast, both tables start from the
// same rack, shots go across and both tables end up the same, only the shooter can shoot, a third person can
// watch, and when one player leaves the other is told.
// Usage: node tests/pool-room.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browser = await launch();
const shots = 'E:/imp/scratch/watch-party';
const status = (p) => p.$eval('#status', (e) => e.textContent).catch(() => '');
const pool = (p) => p.frames().find((f) => f.url().includes('pool.html'));
const poolState = (p) => pool(p)?.evaluate(() => window.opiPool.state()).catch(() => null) ?? null;
const roomState = (p) => pool(p)?.evaluate(() => window.opiPool.room()).catch(() => null) ?? null;
const atRest = async (p) => {
  const s = await poolState(p);
  return s && s.phase !== 'rolling' ? s : null;
};
const sameTable = (a, b) => a.balls.every((x, i) => Math.abs(x[0] - b.balls[i][0]) < 0.01 && Math.abs(x[1] - b.balls[i][1]) < 0.01 && x[2] === b.balls[i][2]);

try {
  const host = await person(browser, 'host', { cam: false });
  await host.goto(siteUrl);
  await host.fill('#name-input', 'Ann');
  await host.click('#lobby-btn');
  await host.waitForSelector('#app:not([hidden])');
  await waitFor(() => status(host).then((s) => s.includes('you are the captain')), 30000);
  const friend = await person(browser, 'friend');
  await join(friend, 'Ben', host.url(), { cam: false, mic: false });
  await waitFor(() => status(host).then((s) => s.includes('2 aboard')), 30000);

  // Ann opens Eight Ball and invites.
  await host.evaluate(() => document.getElementById('games-btn').click());
  await host.click('.game-card[data-game="pool.html"]');
  await waitFor(async () => (await roomState(host))?.mates === 1, 15000);
  const card = (p, sel) => pool(p).locator(sel);
  check('Eight Ball offers to play someone in the room', await card(host, '#vs-room').isVisible());
  await card(host, '#vs-room').click();
  check('the host waits for someone to join', (await card(host, '#card-text').textContent()).includes('Waiting'));

  // The game is on Ben's big screen too, and its card offers to join Ann.
  await waitFor(() => pool(friend)?.locator('#join-room').isVisible(), 15000);
  const toast = card(friend, '#join-room');
  check('the friend is invited by name', (await toast.textContent()).includes('Join Ann'), await toast.textContent());
  await friend.screenshot({ path: `${shots}/pool-room-invite.png` });
  await toast.click();
  const started = await waitFor(async () => {
    const a = await poolState(host);
    const b = await poolState(friend);
    return a?.mode === 'room' && b?.mode === 'room' ? { a, b } : null;
  }, 20000);
  check('Join opens Eight Ball and both sit down', !!started);
  check('the host is seat 1 and the friend seat 2', started?.a.seat === 0 && started?.b.seat === 1, JSON.stringify([started?.a.seat, started?.b.seat]));
  check('both tables start from the same rack', !!started && sameTable(started.a, started.b));
  // Either player changes the table, and it changes on every screen
  const lookOf = async (p) => (await poolState(p))?.table;
  await card(friend, '#table-btn').click();
  await card(friend, '[data-table="midnight"]').click();
  check('the friend picks a table and the host gets it too', !!(await waitFor(async () => (await lookOf(host)) === 'midnight' && (await lookOf(friend)) === 'midnight', 5000)));
  await card(host, '#table-btn').click();
  await card(host, '[data-table="lagoon"]').click();
  check('and the other way round', !!(await waitFor(async () => (await lookOf(host)) === 'lagoon' && (await lookOf(friend)) === 'lagoon', 5000)));
  await card(host, '[data-table="midnight"]').click();
  await card(host, '#table-btn').click();
  check('it is not the friend\'s turn to break', (await pool(friend).evaluate(() => window.opiPool.shoot(0, 0.5))) === false);

  // Ann breaks.
  check('the host can break', await pool(host).evaluate(() => window.opiPool.shoot(0, 0.95)));
  const moved = await waitFor(async () => (await poolState(friend))?.phase === 'rolling' || !sameTable(await poolState(friend), started.b), 5000);
  check('the break rolls on the friend\'s table too', !!moved);
  const rest = await waitFor(async () => {
    const a = await atRest(host);
    const b = await atRest(friend);
    return a && b && sameTable(a, b) && a.turn === b.turn ? { a, b } : null;
  }, 20000);
  check('after the break both tables match exactly', !!rest);
  await host.screenshot({ path: `${shots}/pool-room-host.png` });
  await friend.screenshot({ path: `${shots}/pool-room-friend.png` });

  // Whoever is up shoots next; the other cannot.
  const upNext = rest?.a.turn === 0 ? host : friend;
  const waiting = upNext === host ? friend : host;
  check('only the player whose turn it is can shoot', (await pool(waiting).evaluate(() => window.opiPool.shoot(1, 0.5))) === false);
  if (rest?.a.ballInHand) await sleep(300);
  check('the next shot goes', await pool(upNext).evaluate(() => window.opiPool.shoot(Math.PI, 0.6)));
  const rest2 = await waitFor(async () => {
    const a = await atRest(host);
    const b = await atRest(friend);
    return a && b && sameTable(a, b) && a.turn === b.turn && a.message ? { a, b } : null;
  }, 20000);
  check('after the second shot both tables still match', !!rest2);

  // The clock: when the shooter's time runs out both see the other player get the white.
  const upNow = (await poolState(host))?.turn === 0 ? host : friend;
  const turnWas = (await poolState(host))?.turn;
  await pool(upNow).evaluate(() => window.opiPool.clock(0));
  const passed = await waitFor(async () => {
    const x = await poolState(host);
    const y = await poolState(friend);
    return x?.turn !== turnWas && y?.turn === x?.turn && x.ballInHand === 'anywhere' && y.ballInHand === 'anywhere';
  }, 8000);
  check('out of time passes the turn on both screens', !!passed);

  // A third person can watch.
  const third = await person(browser, 'third');
  await join(third, 'Cal', host.url(), { cam: false, mic: false });
  await waitFor(() => status(host).then((s) => s.includes('3 aboard')), 30000);
  const watching = await waitFor(async () => {
    const c = await atRest(third);
    const a = await atRest(host);
    return c?.mode === 'room' && c.seat === -1 && a && sameTable(a, c) ? c : null;
  }, 15000);
  check('someone who arrives later sees the match on the big screen by itself', !!watching);
  check('and on the same table', (await lookOf(third)) === 'midnight', await lookOf(third));
  check('the watcher cannot shoot', (await pool(third).evaluate(() => window.opiPool.shoot(0, 0.5))) === false);

  // Ben hides the game: Ann is told, and her Escape does not take the game away.
  await friend.click('#stage-game-close');
  const left = await waitFor(async () => {
    const t = await card(host, '#card-title').textContent().catch(() => '');
    return t.includes('Ben left') ? t : null;
  }, 15000);
  check('when one player leaves the other is told', !!left);
  await host.keyboard.press('Escape');
  check('Escape does not close the game for everyone', await host.isVisible('#stage-game'));
  await host.screenshot({ path: `${shots}/pool-room-left.png` });

  // Outside a room the game still works on its own.
  const solo = await person(browser, 'solo');
  await solo.goto(siteUrl.replace(/\/$/, '') + '/pool.html');
  await solo.waitForTimeout(2000);
  const s = await solo.evaluate(() => ({ room: window.opiPool.room(), hidden: document.getElementById('vs-room').hidden }));
  check('opened on its own there is no room button', !s.room.linked && s.hidden);
} catch (e) {
  console.log('FAIL (error)', e.message);
  state.failed++;
} finally {
  await browser.close();
  console.log(`${state.passed}/${state.passed + state.failed} passed`);
  process.exit(state.failed ? 1 : 0);
}
