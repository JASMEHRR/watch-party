// Names from the Google account, changing them, the captain's account names switch, and scheduling a watch party.
// Google is a stand-in: a saved session is put in the browser and Google's answers are made here.
//   node tests/names.mjs [siteUrl]
import { readFileSync } from 'node:fs';
import { launch, person, join, waitFor, openPeople, makeChecker } from './helpers.mjs';
const siteUrl = process.argv[2] || 'http://localhost:4173/';
const shots = 'E:/imp/scratch/watch-party/shots';
const { check, state } = makeChecker();
const apiKey = /apiKey: '([^']+)'/.exec(readFileSync(new URL('../src/firebase-config.ts', import.meta.url), 'utf8'))[1];
async function signedIn(p, { name, email }) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = `${b64({ alg: 'none' })}.${b64({ sub: email, exp, iat: exp - 3600 })}.x`;
  const user = { uid: email, email, emailVerified: true, displayName: name, isAnonymous: false, providerData: [], stsTokenManager: { refreshToken: 'r', accessToken: token, expirationTime: exp * 1000 }, createdAt: '1', lastLoginAt: '1', apiKey, appName: '[DEFAULT]' };
  const c = p.context();
  await c.addInitScript(([k, u]) => { try { localStorage.setItem(k, u); } catch {} }, [`firebase:authUser:${apiKey}:[DEFAULT]`, JSON.stringify(user)]);
  await c.route('**/identitytoolkit.googleapis.com/**', (r) => r.fulfill({ json: { users: [{ localId: email, email, emailVerified: true, displayName: name, providerUserInfo: [] }] } }));
  await c.route('**/securetoken.googleapis.com/**', (r) => r.abort());
  await c.route('**/firestore.googleapis.com/**', (r) => r.abort());
}
const b = await launch();
const quiet = { cam: false, mic: false };
const tag = (p, who) => p.$$eval('.person', (l, n) => l.find((x) => x.dataset.name === n)?.textContent ?? '', who);
try {
  const cap = await person(b, 'cap', { pro: false });
  await signedIn(cap, { name: 'Asha Rao', email: 'asha@example.com' });
  await cap.goto(siteUrl);
  check('signed in, the name box fills in by itself', !!(await waitFor(() => cap.$eval('#name-input', (e) => e.value === 'Asha Rao'), 10000)), await cap.inputValue('#name-input'));

  // Schedule
  await cap.screenshot({ path: `${shots}/plan-lobby.png` });
  await cap.click('#plan-btn');
  await cap.fill('#plan-name', 'Friday pirates');
  await cap.fill('#plan-when', '2020-01-01T20:00');
  await cap.$eval('#plan-form', (f) => { f.noValidate = true; });
  await cap.click('#plan-form button[type=submit]');
  check('a time in the past is refused', (await cap.textContent('#plan-note')).includes('ahead'));
  const d = new Date(Date.now() + 2 * 86400000);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  await cap.fill('#plan-when', `${day}T20:00`);
  await cap.screenshot({ path: `${shots}/plan-sheet.png` });
  await cap.click('#plan-form button[type=submit]');
  const link = await cap.inputValue('#plan-link');
  check('it makes a room link with the time in it', /#room=friday-pirates-\w{3}&at=\d{13}$/.test(link), link);
  const dates = new URL(await cap.getAttribute('#plan-gcal', 'href')).searchParams.get('dates');
  const stamp = (h) => new Date(`${day}T${h}:00`).toISOString().replace(/[-:]|\.\d{3}/g, '');
  check('Google Calendar gets the right two hours', dates === `${stamp('20:00')}/${stamp('22:00')}`, dates);
  const [dl] = await Promise.all([cap.waitForEvent('download'), cap.click('#plan-ics')]);
  const ics = readFileSync(await dl.path(), 'utf8');
  check('the calendar file has the time, the link and a reminder', ics.includes(`DTSTART:${stamp('20:00')}`) && ics.includes(link) && ics.includes('TRIGGER:-PT10M'));
  await cap.screenshot({ path: `${shots}/plan-made.png` });
  await cap.keyboard.press('Escape');
  check('it is listed under Coming up', (await cap.textContent('#planned-list')).includes('Friday pirates'));
  await cap.screenshot({ path: `${shots}/plan-list.png` });

  const guest = await person(b, 'guest', { pro: false });
  await signedIn(guest, { name: null, email: 'dev.mehta42@example.com' });
  await guest.goto(link);
  check('the link tells a guest when it starts', /^Starts .*8:00\sPM/i.test(await guest.textContent('#lobby-lead')), await guest.textContent('#lobby-lead'));
  check('no name on the account: it comes from the email', !!(await waitFor(() => guest.$eval('#name-input', (e) => e.value === 'Dev Mehta'), 10000)), await guest.inputValue('#name-input'));

  // The room: whoever planned it is captain, names can be changed
  await cap.click('#planned-list .recent-room');
  await cap.waitForSelector('#lobby-form');
  await waitFor(() => cap.$eval('#lobby-btn', (e) => e.textContent === 'Join the crew'), 8000);
  await join(cap, 'Asha', link, quiet);
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('you are the captain')), 30000);
  await join(guest, 'Shadow King', link, quiet);
  const plain = await person(b, 'plain');
  await join(plain, 'Zed', link, quiet);
  await openPeople(cap);
  check('the name you typed is what they see', !!(await waitFor(async () => (await tag(cap, 'Shadow King')) && (await tag(cap, 'Zed')), 40000)));
  await guest.click('#profile-btn');
  await guest.fill('#profile-name-input', 'Captain Dev');
  await guest.press('#profile-name-input', 'Enter');
  check('changed in the room, everyone sees the new one', !!(await waitFor(() => tag(cap, 'Captain Dev'), 8000)));
  await guest.screenshot({ path: `${shots}/profile-name.png` });

  await cap.click('#account-names-check');
  check('the captain asks for account names: the special name goes', !!(await waitFor(async () => (await tag(cap, 'Dev Mehta')) && !(await tag(cap, 'Captain Dev')), 8000)));
  check('the captain too', !!(await tag(cap, 'Asha Rao')));
  check('someone not signed in keeps theirs, marked', !!(await waitFor(async () => (await tag(cap, 'Zed')).includes('Typed name'), 5000)) && !(await tag(cap, 'Dev Mehta')).includes('Typed name'));
  check('and the guest is told', !!(await waitFor(() => guest.$$eval('.toast', (t) => t.some((x) => x.textContent.includes('account names'))), 4000)));
  check('their name box is locked for now', await guest.isDisabled('#profile-name-input'));
  await cap.screenshot({ path: `${shots}/account-names.png` });
  await cap.click('#account-names-check');
  check('off again, their own name is back', !!(await waitFor(() => tag(cap, 'Captain Dev'), 8000)));
} catch (e) {
  check('the test ran to the end', false, e.message.split('\n')[0]);
} finally {
  await b.close();
  console.log(`\n${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
