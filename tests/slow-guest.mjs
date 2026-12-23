// A guest whose connection takes long finds the room "empty" and becomes captain of it. When they finally meet the
// others, the real captain must still be captain. Handing the wheel over on purpose must keep working.
//   node tests/slow-guest.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker, sleep, openPeople } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const [b1, b2] = await Promise.all([launch(), launch()]);
const status = (p) => p.$eval('#status', (e) => e.textContent);
const captain = async (p) => (await status(p)).includes('you are the captain');
const errors = [];

try {
  const kai = await person(b1, 'Kai');
  await join(kai, 'Kai', siteUrl, { cam: false, mic: false });
  await waitFor(() => captain(kai), 30000);
  await sleep(500);

  // Mei's way to the others is held shut, so she is alone at first
  const mei = await person(b2, 'Mei', { pro: false });
  for (const p of [kai, mei]) p.on('pageerror', (e) => errors.push(e.message));
  let open = () => undefined;
  const gate = new Promise((r) => (open = r));
  await mei.context().routeWebSocket(/^wss:/, async (ws) => {
    await gate;
    ws.connectToServer();
  });
  await join(mei, 'Mei', kai.url(), { cam: false, mic: false });
  check('alone, the slow guest first takes the wheel', !!(await waitFor(() => captain(mei), 15000)), await status(mei));
  open();
  check('then the two find each other', !!(await waitFor(async () => (await status(mei)).includes('2 aboard') && (await status(kai)).includes('2 aboard'), 45000)), `${await status(kai)} / ${await status(mei)}`);
  await sleep(4000);
  check('the real captain is still captain', (await captain(kai)) && !(await captain(mei)), `${await status(kai)} / ${await status(mei)}`);
  check('and the guest knows it', (await status(mei)).includes('captain: Kai'), await status(mei));

  // On purpose it still goes over, and stays there
  await openPeople(kai);
  kai.once('dialog', (d) => d.accept().catch(() => undefined));
  await kai.click('#people-list button:has-text("Make captain")', { timeout: 8000 });
  check('handing it over still works', !!(await waitFor(() => captain(mei), 8000)), await status(mei));
  await sleep(3000);
  check('and it stays with them', (await captain(mei)) && !(await captain(kai)));
  check('no page errors', !errors.length, errors.join(' | '));
} catch (e) {
  check('no crash', false, e.message.slice(0, 400));
} finally {
  await Promise.all([b1.close(), b2.close()]);
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
