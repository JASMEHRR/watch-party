// Pro: what is locked without a code, codes (wrong shape, wrong, right, from a link, taken back,
// run out, removed), one person's Pro covering the whole room, and the 4 person limit of free rooms.
// Needs the test code in private/pro-codes.csv (node tools/pro-codes.mjs new 1 --lifetime --note test).
// Usage: node tests/pro.mjs <siteUrl>
import { pbkdf2Sync } from 'node:crypto';
import { launch, person, join, waitFor, makeChecker, testProCode } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const code = testProCode();
if (!code) {
  console.log('No test code. Make one: node tools/pro-codes.mjs new 1 --lifetime --note test');
  process.exit(1);
}
const body = code.replace(/^OPI-/, '').replace(/-/g, '');
const hash = pbkdf2Sync(body, 'onepieceit-pro-v1', 100000, 16, 'sha256').toString('hex');
const { check, state } = makeChecker();
const browser = await launch();

const sheetOpen = (p) => p.evaluate(() => document.getElementById('pro-sheet').open);
const sheetWhy = (p) => p.$eval('#pro-why', (e) => (e.hidden ? '' : e.textContent));
const closeSheet = (p) => p.evaluate(() => document.getElementById('pro-sheet').close());
const hasPro = (p) => p.evaluate(() => document.body.classList.contains('has-pro'));
const layout = (p) => p.$eval('#app', (e) => e.dataset.layout);
const status = (p) => p.$eval('#status', (e) => e.textContent);
const systemSaid = (p, text) => p.$$eval('#messages .system', (m, t) => m.some((x) => x.textContent.includes(t)), text);
const serveList = (p, codes) =>
  p.route('**/pro-codes.json', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ v: 1, codes }) }));

try {
  // ----- Free: what is locked -----
  const host = await person(browser, 'host', { pro: false });
  await join(host, 'Host', siteUrl, { cam: false, mic: false });
  await waitFor(() => host.$eval('#status', (e) => e.textContent.includes('captain')));
  check('a free room shows its 4 person limit', (await status(host)).startsWith('1 of 4 aboard'), await status(host));
  check('the top button says Get Pro', (await host.textContent('#pro-btn-label')) === 'Get Pro');

  await host.click('#share-btn');
  check('screen share opens the Pro sheet', (await sheetOpen(host)) && (await sheetWhy(host)).includes('Screen share'));
  await closeSheet(host);

  await host.click('#popout-btn');
  check('pop out opens the Pro sheet', (await sheetOpen(host)) && !(await host.evaluate(() => !!window.documentPictureInPicture?.window)));
  await closeSheet(host);

  await host.selectOption('#layout-select', 'classic');
  check('a Pro layout stays locked', (await sheetOpen(host)) && (await layout(host)) !== 'classic');
  await closeSheet(host);
  await host.selectOption('#layout-select', 'meet');
  check('Cameras only is free', (await layout(host)) === 'meet' && !(await sheetOpen(host)));
  await host.selectOption('#layout-select', 'big');

  await host.fill('#link-input', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ');
  await host.click('#link-form button[type=submit]');
  check('links open the Pro sheet', (await sheetOpen(host)) && (await sheetWhy(host)).includes('link'));
  await closeSheet(host);

  await host.click('#react-menu summary');
  const locked = await host.$$eval('.react-btn.locked', (b) => b.length);
  check('4 reactions are free and 4 are locked', locked === 4, `${locked} locked`);
  await host.click('.react-btn.locked');
  check('a locked reaction opens the Pro sheet', await sheetOpen(host));
  await closeSheet(host);

  await host.click('#settings summary');
  await host.click('#duck-check');
  check('a Pro switch flips back off and opens the sheet', (await sheetOpen(host)) && !(await host.isChecked('#duck-check')));
  await closeSheet(host);

  // ----- Codes -----
  await host.click('#pro-btn');
  await host.fill('#pro-input', 'hello');
  await host.click('#pro-unlock-btn');
  check(
    'a code with the wrong shape is refused',
    !!(await waitFor(() => host.$eval('#pro-error', (e) => !e.hidden && e.textContent.includes("doesn't look like a code")), 5000)),
  );
  await host.fill('#pro-input', 'OPI-2222-3333-4444');
  await host.click('#pro-unlock-btn');
  check('a wrong code is refused', !!(await waitFor(() => host.$eval('#pro-error', (e) => !e.hidden && e.textContent.includes("isn't valid")), 8000)));
  await host.fill('#pro-input', ` ${code.toLowerCase().replace(/-/g, ' ')} `);
  await host.click('#pro-unlock-btn');
  check('the real code unlocks Pro, even typed loosely', !!(await waitFor(() => hasPro(host), 8000)));
  check('the sheet says Pro is on', await host.$eval('#pro-status-text', (e) => e.textContent.includes('Pro is on for this device')));
  check('the room drops the 4 person limit', !!(await waitFor(async () => (await status(host)).startsWith('1 aboard'), 5000)));
  await closeSheet(host);

  // ----- One person's Pro covers the room -----
  const friend = await person(browser, 'friend', { pro: false });
  await join(friend, 'Friend', host.url(), { cam: false, mic: false });
  check("the host's Pro covers a friend with no code", !!(await waitFor(() => hasPro(friend), 45000)));
  check('the friend sees PRO on the host', !!(await waitFor(() => friend.$$eval('.tile .pro-pill', (p) => p.length === 1), 5000)));
  await friend.selectOption('#layout-select', 'classic');
  check('the friend can use a Pro layout', (await layout(friend)) === 'classic' && !(await sheetOpen(friend)));
  await friend.context().close();
  await host.context().close();

  // ----- A #pro= link, then removing the code -----
  const linked = await person(browser, 'linked', { pro: false });
  await linked.goto(`${siteUrl}#pro=${code}`);
  check('a #pro= link unlocks Pro', !!(await waitFor(() => hasPro(linked), 8000)));
  check('the code leaves the address bar', !(await linked.evaluate(() => location.hash.includes('pro='))));
  await linked.click('#pro-remove-btn');
  check(
    'removing the code asks for a second tap',
    (await hasPro(linked)) && (await linked.textContent('#pro-remove-btn')).includes('again'),
  );
  await linked.click('#pro-remove-btn');
  check(
    'the second tap removes it',
    !!(await waitFor(() => linked.evaluate(() => !document.body.classList.contains('has-pro') && !localStorage.getItem('opi-pro')), 3000)),
  );
  await linked.context().close();

  // ----- A code that was taken back, and one that ran out -----
  const revoked = await person(browser, 'revoked'); // starts with the test code saved
  await serveList(revoked, []);
  await revoked.goto(siteUrl);
  check(
    'a code that was taken back stops working',
    !!(await waitFor(() => revoked.evaluate(() => !localStorage.getItem('opi-pro') && !document.body.classList.contains('has-pro')), 8000)),
  );
  await revoked.context().close();

  const old = await person(browser, 'old', {
    pro: false,
    init: `localStorage.setItem('opi-pro-seen', JSON.stringify({ '${hash}': Date.now() - 2 * 86400000 }))`,
  });
  await serveList(old, [{ h: hash, days: 1 }]);
  await old.goto(siteUrl);
  await old.click('#lobby-pro-btn');
  await old.fill('#pro-input', code);
  await old.click('#pro-unlock-btn');
  check(
    'a 1 day code used 2 days ago has run out',
    !!(await waitFor(() => old.$eval('#pro-error', (e) => !e.hidden && e.textContent.includes('run out')), 8000)),
  );
  await old.context().close();

  // ----- Seats: a free room fits 4 -----
  const a = await person(browser, 'A', { pro: false });
  await join(a, 'A', siteUrl, { cam: false, mic: false });
  await waitFor(() => a.$eval('#status', (e) => e.textContent.includes('captain')));
  const room = a.url();
  for (const name of ['B', 'C', 'D']) {
    const p = await person(browser, name, { pro: false });
    await join(p, name, room, { cam: false, mic: false });
  }
  const allSeated = await waitFor(
    async () => (await systemSaid(a, 'B joined')) && (await systemSaid(a, 'C joined')) && (await systemSaid(a, 'D joined')),
    90000,
  );
  check('4 people fit in a free room', !!allSeated && (await status(a)).startsWith('4 of 4 aboard'), await status(a));

  const e = await person(browser, 'E', { pro: false });
  await join(e, 'E', room, { cam: false, mic: false });
  const away = await waitFor(
    () => e.evaluate(() => !document.getElementById('lobby').hidden && document.getElementById('lobby-title').textContent === 'This room is full'),
    60000,
  );
  check('a 5th person is turned away from a free room', !!away);
  check('the room is told why', !!(await waitFor(() => systemSaid(a, "E couldn't join"), 10000)));
  check('the 4 who were there keep their seats', !!(await waitFor(async () => (await status(a)).startsWith('4 of 4'), 15000)), await status(a));

  const f = await person(browser, 'F'); // has the test code
  await join(f, 'F', room, { cam: false, mic: false });
  check('someone with Pro gets in, and the room fits 12', !!(await waitFor(() => systemSaid(a, 'F joined'), 60000)));
  check('the room shows Pro for everyone', !!(await waitFor(async () => (await hasPro(a)) && (await status(a)).startsWith('5 aboard'), 10000)));
} catch (err) {
  console.log('test crashed:', err);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`\n${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
