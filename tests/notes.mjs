// Notes in the room: your own stay on your device, notes for everyone reach everyone (also people who come later),
// only the writer changes them, they remember the moment in the film, and they are still there after a reload.
//   node tests/notes.mjs [siteUrl] [videoPath]
import fs from 'node:fs';
import { launch, person, join, sleep, waitFor, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const videoPath = process.argv[3] || 'E:/imp/scratch/watch-party/test.mp4';
const shots = 'E:/imp/scratch/watch-party/shots';
const { check, state } = makeChecker();
const browsers = await Promise.all([launch(), launch(), launch()]);
const list = (p) => p.$$eval('#notes-list .note p', (e) => e.map((x) => x.textContent));
const has = (p, text, ms = 8000) => waitFor(async () => (await list(p)).includes(text), ms, 100).catch(() => false);
const write = async (p, text) => {
  await p.fill('#notes-input', text);
  await p.press('#notes-input', 'Enter');
};
const openFromMenu = async (p) => {
  await p.click('#more-menu > summary');
  await p.click('#notes-btn');
};

try {
  const [mei, kai] = await Promise.all([person(browsers[0], 'mei', { viewport: { width: 1366, height: 700 } }), person(browsers[1], 'kai', { viewport: { width: 390, height: 844 }, pro: false })]);
  await join(mei, 'Mei', siteUrl, { mic: false });
  await join(kai, 'Kai', mei.url(), { mic: false });
  await waitFor(() => mei.$eval('#status', (e) => e.textContent.includes('2 aboard')), 20000);

  await openFromMenu(mei);
  check('Notes opens from More', await mei.isVisible('#notes-panel'));
  await write(mei, 'buy popcorn');
  check('a note for myself is in the list', !!(await has(mei, 'buy popcorn')));
  await mei.click('#notes-panel [data-side="all"]');
  await write(mei, 'Watch part two on Friday\nat nine');
  check('a note for everyone, in two lines', !!(await has(mei, 'Watch part two on Friday\nat nine')));

  check('Kai is told about it', !!(await waitFor(() => kai.$$eval('.toast', (t) => t.some((x) => x.textContent.includes('Mei wrote a note'))), 8000).catch(() => false)));
  await openFromMenu(kai);
  await kai.click('#notes-panel [data-side="all"]');
  check('Kai can read it', !!(await has(kai, 'Watch part two on Friday\nat nine')));
  check('Kai cannot change it', (await kai.$$('.note .note-act')).length === 0);
  await kai.click('#notes-panel [data-side="mine"]');
  check("Kai never gets Mei's own note", !(await list(kai)).includes('buy popcorn') && !(await kai.evaluate(() => JSON.stringify(localStorage))).includes('buy popcorn'));
  await kai.click('#notes-panel [data-side="all"]');
  await write(kai, '<b>Bring</b> snacks & a "blanket"');
  check('Mei gets the note Kai writes, as plain text', !!(await has(mei, '<b>Bring</b> snacks & a "blanket"')));
  await sleep(300);
  await mei.screenshot({ path: `${shots}/notes-lap.png` });
  await kai.screenshot({ path: `${shots}/notes-phone.png` });

  // Change and delete
  await mei.click('.note:first-child .note-act >> text=Edit');
  await mei.fill('.note-edit', 'Part two on Saturday');
  await mei.press('.note-edit', 'Enter');
  check('a change reaches Kai', !!(await has(kai, 'Part two on Saturday')) && (await list(kai)).length === 2);
  await kai.click('.note:last-child .note-act >> text=Delete');
  check('a deleted note is gone for both', !!(await waitFor(async () => (await list(mei)).length === 1 && (await list(kai)).length === 1, 8000).catch(() => false)));

  // Someone later, and a dishonest copy
  const ana = await person(browsers[2], 'ana', { pro: false });
  await join(ana, 'Ana', mei.url(), { cam: false, mic: false });
  await sleep(500);
  await ana.keyboard.press('n');
  check('the N key opens it', await ana.isVisible('#notes-panel'));
  await ana.click('#notes-panel [data-side="all"]');
  check('someone who comes later has the notes, without the deleted one', !!(await has(ana, 'Part two on Saturday', 12000)) && (await list(ana)).length === 1, JSON.stringify(await list(ana)));

  // With a film: the moment
  await mei.setInputFiles('#file-input', videoPath);
  await waitFor(() => mei.evaluate(() => window.opiMedia().ready >= 2), 30000);
  await mei.evaluate(() => (document.getElementById('player').currentTime = 4));
  await sleep(600);
  check('it says which moment it marks', /Marks 0:0\d in the film/.test(await mei.waitForFunction(() => /Marks/.test(document.getElementById('notes-stamp').textContent) && document.getElementById('notes-stamp').textContent).then((h) => h.jsonValue())));
  await write(mei, 'who is that?');
  const chip = await mei.$eval('.note:last-child .note-at', (e) => e.textContent).catch(() => '');
  check('the note carries it', chip === '0:04', chip);
  await mei.evaluate(() => (document.getElementById('player').currentTime = 0));
  await mei.click('.note:last-child .note-at');
  check('and jumps back to it', !!(await waitFor(() => mei.evaluate(() => Math.abs(document.getElementById('player').currentTime - 4) < 1.5), 5000).catch(() => false)));

  // As a file
  const [file] = await Promise.all([mei.waitForEvent('download', { timeout: 8000 }), mei.click('#notes-save')]);
  const text = fs.readFileSync(await file.path(), 'utf8');
  check('saves as a file', /^Notes .*\.txt$/.test(file.suggestedFilename()) && text.includes('Part two on Saturday') && text.includes('0:04') && text.includes('Mei'), file.suggestedFilename());

  // A draft and the notes survive a reload
  await mei.fill('#notes-input', 'half a thou');
  await mei.reload();
  await mei.fill('#name-input', 'Mei').catch(() => undefined);
  if (await mei.isVisible('#lobby-btn')) await mei.click('#lobby-btn');
  await mei.waitForSelector('#app:not([hidden])');
  await sleep(500);
  await mei.keyboard.press('n');
  check('after a reload the notes and the half written one are there', !!(await has(mei, 'Part two on Saturday')) && (await mei.inputValue('#notes-input')) === 'half a thou');
  await mei.click('#notes-panel [data-side="mine"]');
  check('and my own', !!(await has(mei, 'buy popcorn')));
  await mei.press('#notes-input', 'Escape');
  check('Escape closes it', !(await mei.isVisible('#notes-panel')));
} catch (e) {
  check('no crash', false, e.message.split('\n').slice(0, 3).join(' '));
} finally {
  await Promise.all(browsers.map((b) => b.close()));
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
