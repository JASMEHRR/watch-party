// AI notes that listen: only people who said yes are ever heard, and only the one who asked gets their words.
//   node tests/ai-listen.mjs [siteUrl]
import { launch, person, join, waitFor, makeChecker } from './helpers.mjs';
import { shots, speech, asked, fakeAis, list, until, text, connect, KEY } from './ai-stand-ins.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
const browsers = await Promise.all([launch(), launch(), launch()]);

try {
  const [mei, kai, ana] = await Promise.all([
    person(browsers[0], 'mei', { viewport: { width: 1366, height: 768 }, init: speech, pro: false }),
    person(browsers[1], 'kai', { viewport: { width: 390, height: 844 }, init: speech, pro: false }),
    person(browsers[2], 'ana', { init: speech, pro: false }),
  ]);
  await fakeAis(mei);
  await join(mei, 'Mei', siteUrl);
  await Promise.all([join(kai, 'Kai', mei.url()), join(ana, 'Ana', mei.url())]);
  await waitFor(() => mei.$eval('#status', (e) => e.textContent.includes('3 aboard')), 25000);
  await mei.click('#more-menu > summary');
  await mei.click('#notes-btn');

  await mei.click('#notes-ai');
  await connect(mei, 'muse', KEY);
  await until(async () => (await text(mei, '#notes-ai')).trim() === 'Muse');
  await mei.fill('#notes-input', 'my secret plan');
  await mei.press('#notes-input', 'Enter');
  await mei.click('#notes-panel [data-side="all"]');
  await mei.fill('#notes-input', 'film night friday');
  await mei.press('#notes-input', 'Enter');

  // Listening: everyone is asked
  await mei.click('#notes-listen');
  check('Kai and Ana are asked', (await until(() => kai.isVisible('#scribe-ask'))) && (await until(() => ana.isVisible('#scribe-ask'))));
  await kai.evaluate(() => window.say('before yes'));
  check('nobody is heard before saying yes', (await kai.evaluate(() => window.ears.length)) === 0);
  await kai.screenshot({ path: `${shots}/ai-ask-phone.png` });
  const clear = (sel) => kai.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [...document.querySelectorAll('.toast')].every((t) => { const q = t.getBoundingClientRect(); return q.bottom <= r.top || q.top >= r.bottom; }) && r.left >= 0 && r.right <= innerWidth; }, sel);
  check('no message covers the question', await clear('#scribe-ask'));
  await kai.click('#scribe-yes');
  await ana.click('#scribe-no');
  check('Kai sees a line while written down', await until(() => kai.isVisible('#scribe-on')));
  check('Mei sees who said what', await until(async () => /Listening to you, Kai\..*Ana said no/.test(await text(mei, '#notes-heard'))), await text(mei, '#notes-heard'));
  check('it hears the call microphone, not a second one', await kai.evaluate(() => window.ears.length === 1 && window.ears[0].track));
  await kai.evaluate(() => window.say('I will bring popcorn'));
  await mei.evaluate(() => window.say('Friday at nine then'));
  check('Ana said no and is not heard', (await ana.evaluate(() => window.say('ana private words'))) === 0);
  check('no message covers the line', await clear('#scribe-on'));
  await kai.screenshot({ path: `${shots}/ai-on-phone.png` });
  check('both are heard', await until(async () => /2 things heard/.test(await text(mei, '#notes-heard'))));
  await kai.click('#mic-btn');
  check('a muted mic is not heard', await until(async () => (await kai.evaluate(() => window.say('muted words'))) === 0));
  await kai.click('#mic-btn');
  check('and is again after unmuting', await until(async () => (await kai.evaluate(() => window.ears.length)) === 1));
  // Someone who never said yes cannot be made to look like it
  await mei.screenshot({ path: `${shots}/ai-listening.png` });

  // Stop writes the notes, in the list that is open
  const before = asked.length;
  await mei.click('#notes-listen');
  check('Stop also stops Kai', await until(async () => !(await kai.isVisible('#scribe-on')) && (await kai.evaluate(() => window.ears.length)) === 0));
  check('Muse writes the notes', await until(async () => (await list(mei)).some((t) => t.includes('Kai brings popcorn'))));
  const sent = asked.slice(before).find((a) => a.path === '/v1/chat/completions');
  check('it was asked with the key, the notes and the talk', !!sent && sent.h.authorization === `Bearer ${KEY}` && /film night friday/.test(sent.body) && /Kai: I will bring popcorn/.test(sent.body) && /Mei: Friday at nine/.test(sent.body));
  check('the private list, a No and muted words were not sent', !!sent && !/secret plan|ana private|muted words|before yes/.test(sent.body));
  check('the note says Muse wrote it', /^Muse/.test(await text(mei, '.note.by-ai .note-head > span')));
  await mei.screenshot({ path: `${shots}/ai-written.png` });
  await kai.click('#more-menu > summary');
  await kai.click('#notes-btn');
  await kai.click('#notes-panel [data-side="all"]');
  check('Kai gets it too, marked as Muse for Mei', await until(async () => /^Muse for Mei/.test(await text(kai, '.note.by-ai .note-head > span'))));
  check('the key never reaches the room', !(await kai.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).includes(KEY));
  await kai.screenshot({ path: `${shots}/ai-notes-phone.png` });

  // Someone reloads in the middle: they are asked again; the one who asked reloads: everyone else stops
  await mei.click('#notes-listen');
  await kai.waitForSelector('#scribe-ask:not([hidden])');
  await kai.click('#scribe-yes');
  await until(() => kai.isVisible('#scribe-on'));
  await kai.reload();
  await kai.waitForSelector('#lobby-btn:visible, #app:not([hidden])');
  if (await kai.isVisible('#lobby-btn')) await kai.click('#lobby-btn');
  check('after a reload Kai is asked again, not assumed', await until(() => kai.isVisible('#scribe-ask'), 20000));
  await kai.click('#scribe-yes');
  await until(() => kai.isVisible('#scribe-on'));
  await mei.reload();
  await mei.waitForSelector('#lobby-btn:visible, #app:not([hidden])');
  if (await mei.isVisible('#lobby-btn')) await mei.click('#lobby-btn');
  check('when Mei reloads, Kai is not heard any more', await until(async () => !(await kai.isVisible('#scribe-on')) && (await kai.evaluate(() => window.ears.length)) === 0, 20000));
  await mei.waitForSelector('#app:not([hidden])');
  await waitFor(() => mei.$eval('#status', (e) => e.textContent.includes('3 aboard')), 20000);
  await mei.click('#more-menu > summary');
  await mei.click('#notes-btn');

  // The person who asked leaves
  await mei.click('#notes-listen');
  await kai.click('#scribe-yes');
  await until(() => kai.isVisible('#scribe-on'));
  await mei.close();
  check('when Mei leaves, Kai is not heard any more', await until(async () => !(await kai.isVisible('#scribe-on')) && (await kai.evaluate(() => window.ears.length)) === 0, 40000));
} catch (e) {
  check('the test ran to the end', false, e.message.split('\n')[0]);
} finally {
  await Promise.all(browsers.map((b) => b.close()));
  console.log(`\n${state.passed} passed, ${state.failed} failed`);
  process.exit(state.failed ? 1 : 0);
}
