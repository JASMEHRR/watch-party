// Downloads page: the list of saved movies, deleting one, several or all, the Keep setting, and the folder.
// Usage: node tests/downloads.mjs [siteUrl] [video] [secondVideo]
import { launch, person, join, sleep, waitFor, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const videoA = process.argv[3] || 'E:/imp/scratch/watch-party/test.mp4';
const videoB = process.argv[4] || 'E:/imp/scratch/watch-party/test2.mp4';
const { check, state } = makeChecker();

// A test can't click through the system folder picker, so the friend's "folder" is a folder in the browser's
// own storage, handed out by a stand-in picker. Everything after the pick is the real code path.
const fakeFolderPicker = () => {
  window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('picked-folder', { create: true });
};

const browser = await launch();
try {
  const cap = await person(browser, 'cap');
  await join(cap, 'Cap', siteUrl, { cam: false, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('captain')));
  const friend = await person(browser, 'friend', { pro: false, init: fakeFolderPicker });
  friend.on('dialog', (d) => d.accept());
  await join(friend, 'Sam', cap.url(), { cam: false, mic: false });
  await waitFor(() => cap.$$eval('.tile', (t) => t.length === 2), 30000);

  const rows = (p, list = 'downloads-list') =>
    p.$$eval(`#${list} .download-row`, (r) => r.map((x) => x.querySelector('.download-text').textContent));
  const openDownloads = async (p) => {
    await p.evaluate(() => {
      document.getElementById('settings').open = true;
      document.getElementById('downloads-btn').click();
    });
    await waitFor(() => p.$eval('#downloads-sheet', (d) => d.open && !!document.getElementById('downloads-total').textContent));
  };
  const closeDownloads = (p) => p.evaluate(() => document.getElementById('downloads-sheet').close());

  // Empty to start, turn Keep on and pick a folder
  await openDownloads(friend);
  check('Downloads opens from Settings and starts empty', /No movies are saved/.test(await friend.$eval('#downloads-list', (e) => e.textContent)));
  check('Keep downloaded movies starts off', !(await friend.$eval('#keep-check', (e) => e.checked)));
  await friend.evaluate(() => {
    const k = document.getElementById('keep-check');
    k.checked = true;
    k.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await friend.click('#folder-pick-btn');
  const picked = await waitFor(() => friend.$eval('#folder-hint', (e) => (/picked-folder/.test(e.textContent) ? e.textContent : null)), 5000);
  check('a folder can be chosen', !!picked, picked || (await friend.$eval('#folder-hint', (e) => e.textContent)));
  await closeDownloads(friend);

  // Two movies, one after the other
  for (const [i, file] of [videoA, videoB].entries()) {
    await cap.setInputFiles('#file-input', file);
    const name = file.split('/').pop();
    const whole = await waitFor(() => friend.evaluate((n) => document.getElementById('movie-name').textContent.includes(n) && /Saved on this device/.test(document.getElementById('movie-sub').textContent), name), 120000, 500);
    check(`movie ${i + 1} arrives whole`, !!whole, await friend.$eval('#movie-sub', (e) => e.textContent));
  }
  await openDownloads(friend);
  let list = await rows(friend);
  check('with Keep on, both movies are listed', list.length === 2, list.join(' | '));
  check('each shows its size and that it is whole', list.every((t) => /MB · whole movie/.test(t)), list.join(' | '));
  check('the one playing says so', list.some((t) => /open now/.test(t)), list.join(' | '));
  const total = await friend.$eval('#downloads-total', (e) => e.textContent);
  check('the total space used is shown', /^2 movies, [\d.]+ MB in all\./.test(total), total);
  const copied = await waitFor(async () => {
    const f = await rows(friend, 'folder-list');
    return f.length === 2 ? f : null;
  }, 20000, 500).catch(() => null);
  check('finished movies are copied into the folder', !!copied, (copied || (await rows(friend, 'folder-list'))).join(' | '));
  await closeDownloads(friend);
  await openDownloads(friend);
  list = await rows(friend);
  check('the list says they are in the folder too', list.every((t) => /also in your folder/.test(t)), list.join(' | '));
  await sleep(700);
  await friend.screenshot({ path: 'E:/imp/scratch/watch-party/downloads-room.png' });

  // Remove one from the folder
  await friend.evaluate(() => document.querySelector('#folder-list input[type=checkbox]').click());
  check('selecting a folder video enables bulk remove', await friend.$eval('#folder-delete-selected', (b) => !b.disabled && /\(1\)/.test(b.textContent)));
  await friend.click('#folder-delete-selected');
  const folderLeft = await waitFor(async () => ((await rows(friend, 'folder-list')).length === 1 ? true : null), 5000);
  check('it is removed from the folder', !!folderLeft, (await rows(friend, 'folder-list')).join(' | '));
  await closeDownloads(friend);

  // Leaving keeps them (Keep is on); the lobby has its own Downloads button
  await friend.click('#leave-btn');
  await waitFor(() => friend.$eval('#lobby', (e) => !e.hidden), 20000);
  await sleep(1500);
  await friend.click('#lobby-downloads-btn');
  await waitFor(() => friend.$eval('#downloads-sheet', (d) => d.open && !!document.getElementById('downloads-total').textContent));
  list = await rows(friend);
  check('after leaving, both are still there (opened from the lobby)', list.length === 2, list.join(' | '));
  check('the folder is remembered after a reload', (await friend.$$eval('#downloads-list .download-tools .btn:not(.icon)', (x) => x.length)) === 2);
  await sleep(700);
  await friend.screenshot({ path: 'E:/imp/scratch/watch-party/downloads-lobby.png' });
  await friend.setViewportSize({ width: 390, height: 844 });
  await sleep(400);
  await friend.screenshot({ path: 'E:/imp/scratch/watch-party/downloads-phone.png' });
  await friend.setViewportSize({ width: 1280, height: 800 });

  // Delete one, then all
  await friend.evaluate(() => document.querySelector('#downloads-list input[type=checkbox]').click());
  await friend.click('#downloads-delete-selected');
  await waitFor(async () => ((await rows(friend)).length === 1 ? true : null), 5000);
  list = await rows(friend);
  check('deleting a selected movie leaves the other', list.length === 1, list.join(' | '));
  await friend.click('#downloads-delete-all');
  const empty = await waitFor(() => friend.$eval('#downloads-list', (e) => (/No movies are saved/.test(e.textContent) ? true : null)), 5000);
  check('Delete all empties it', !!empty);
  const files = await friend.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('movies', { create: true });
    const out = [];
    for await (const k of dir.keys()) out.push(k);
    return out;
  });
  check('the files are really gone from storage', files.length === 0, files.join(', '));
} catch (e) {
  console.log('test crashed:', e.message.split('\n')[0]);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
