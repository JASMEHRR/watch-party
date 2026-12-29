// Pinch Shot race with the room: the host starts a race, the friend joins from a toast, both play the same level at
// once with a live score board, the standings show when both are done, the host takes everyone to the next level,
// and someone leaving drops off the board.
// Usage: node tests/sling-room.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browser = await launch();
const shots = 'E:/imp/scratch/watch-party';
const init = () => localStorage.setItem('opi-test', 'sling');
const status = (p) => p.$eval('#status', (e) => e.textContent).catch(() => '');
const frame = (p) => p.frames().find((f) => f.url().includes('play.html'));
const st = (p) => frame(p)?.evaluate(() => window.opiSling.state()).catch(() => null) ?? null;
const race = (p) => frame(p)?.evaluate(() => window.opiSling.race()).catch(() => null) ?? null;
const openPinch = async (p) => {
  await p.evaluate(() => document.getElementById('games-btn').click());
  await p.click('.game-card[data-game="play.html"]');
  await waitFor(() => frame(p)?.evaluate(() => !!window.opiSling?.linked()).catch(() => false), 15000);
};
/** Lets every orb go with a weak pull until the level ends (out of orbs, or cleared by luck). */
async function useUpOrbs(p) {
  for (let i = 0; i < 8; i++) {
    const s = await waitFor(async () => {
      const x = await st(p);
      return x && x.phase !== 'flying' && x.phase !== 'pulling' ? x : null;
    }, 15000);
    if (!s || s.phase !== 'aim') return s;
    await frame(p).evaluate(async () => {
      const o = window.opiSling.state().orb;
      if (!o) return;
      window.opiSling.pointer('down', o.x, o.y);
      for (let k = 1; k <= 6; k++) {
        window.opiSling.pointer('move', o.x - k * 8, o.y + k * 2);
        await new Promise((r) => setTimeout(r, 30));
      }
      window.opiSling.pointer('up', o.x - 48, o.y + 12);
    });
    await sleep(400);
  }
  return st(p);
}

try {
  const host = await person(browser, 'host', { init });
  await host.goto(siteUrl);
  await host.fill('#name-input', 'Ann');
  await host.uncheck('#cam-check');
  await host.click('#lobby-btn');
  await host.waitForSelector('#app:not([hidden])');
  await waitFor(() => status(host).then((s) => s.includes('you are the captain')), 30000);
  const friend = await person(browser, 'friend', { init });
  await join(friend, 'Ben', host.url(), { cam: false, mic: false });
  await waitFor(() => status(host).then((s) => s.includes('2 aboard')), 30000);

  await openPinch(host);
  const hf = frame(host);
  await waitFor(() => hf.locator('#race-btn').isVisible(), 10000);
  check('Pinch Shot offers a race with the room', await hf.locator('#race-btn').isVisible());
  await hf.locator('#race-btn').click();
  check('the host gathers players', (await hf.locator('#card-text').textContent()).includes('Waiting for someone'));
  check('the race cannot start alone', await hf.locator('#race-start').isDisabled());

  await waitFor(() => frame(friend)?.locator('#race-join').isVisible(), 15000);
  const invite = frame(friend).locator('#race-join');
  check('the friend is invited by name', (await invite.textContent()).includes('Ann'), await invite.textContent());
  await invite.click();
  const joined = await waitFor(async () => ((await hf.locator('#card-text').textContent()) || '').includes('Ben joined') && (await race(friend))?.ids?.length === 2, 20000);
  check('the friend joins and the host sees it', !!joined);
  await host.screenshot({ path: `${shots}/race-gather.png` });

  await hf.locator('#race-start').click();
  const both = await waitFor(async () => {
    const a = await race(host);
    const b = await race(friend);
    return a?.on && b?.on && a.level === b.level ? { a, b } : null;
  }, 15000);
  check('both start the same level at once', !!both);
  check('the score board lists both', both?.a.board.length === 2 && both?.b.board.length === 2, JSON.stringify(both?.a.board));
  check('restart is blocked during a race level', await frame(host).evaluate(() => (document.getElementById('restart').click(), window.opiSling.state().shotsLeft)) === 4);

  // Both play out the level.
  const [ea, eb] = await Promise.all([useUpOrbs(host), useUpOrbs(friend)]);
  check('both finish the level', ['lost', 'won', 'done'].includes(ea?.phase) && ['lost', 'won', 'done'].includes(eb?.phase), `${ea?.phase} ${eb?.phase}`);
  const standings = await waitFor(async () => {
    const a = await race(host);
    const b = await race(friend);
    return a && b && !a.on && !b.on ? { a, b } : null;
  }, 15000);
  check('when both are done the standings show', !!standings);
  const tallies = await Promise.all([host, friend].map((x) => x.evaluate(() => Object.values(JSON.parse(localStorage.getItem('opi-tally') ?? '{}')).map((r) => r.games['play.html'])[0])));
  check('the tower goes in the running score of both, opposite ways round', !!tallies[0] && !!tallies[1] && tallies[0].reduce((a, b) => a + b) === 1 && [tallies[0][1], tallies[0][0], tallies[0][2]].join() === tallies[1].join(), JSON.stringify(tallies));
  check('the host can start the next level', await hf.locator('#race-start').isVisible() && (await hf.locator('#race-start').textContent()) === 'Next level');
  check('the friend waits for the host', ((await frame(friend).locator('#card-text').textContent()) || '').includes('Ann starts the next one'), await frame(friend).locator('#card-text').textContent());
  await friend.screenshot({ path: `${shots}/race-standings.png` });

  await hf.locator('#race-start').click();
  const next = await waitFor(async () => {
    const a = await race(host);
    const b = await race(friend);
    return a?.on && b?.on && a.level === 1 && b.level === 1 ? true : null;
  }, 15000);
  check('the next level starts for both', !!next);
  await host.screenshot({ path: `${shots}/race-level2.png` });

  // Ben closes the game: Ann's board drops him.
  await friend.click('#stage-game-close');
  const dropped = await waitFor(async () => (await race(host))?.ids.length === 1, 15000);
  check('when someone leaves they drop off the board', !!dropped);

  const solo = await person(browser, 'solo', { init });
  await solo.goto(siteUrl.replace(/\/$/, '') + '/play.html');
  await solo.waitForTimeout(2000);
  check('opened on its own there is no race button', await solo.evaluate(() => !window.opiSling.linked() && document.getElementById('race-btn').hidden));
} catch (e) {
  console.log('FAIL (error)', e.message);
  state.failed++;
} finally {
  await browser.close();
  console.log(`${state.passed}/${state.passed + state.failed} passed`);
  process.exit(state.failed ? 1 : 0);
}
