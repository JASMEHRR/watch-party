// Record button: records the room to a file, everyone sees the badge and gets told when it starts and stops.
// Usage: node tests/record.mjs [siteUrl]
import { launch, person, join, sleep, waitFor, makeChecker } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const { check, state } = makeChecker();
// Stand-in folder picker (the system one can't be clicked in a test): a folder in the browser's own storage.
const fakeFolderPicker = () => {
  window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('picked-folder', { create: true });
};
const browser = await launch();
try {
  const cap = await person(browser, 'cap', { init: fakeFolderPicker });
  await join(cap, 'Cap', siteUrl, { cam: true, mic: true });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('captain')));
  const friend = await person(browser, 'friend', { pro: false });
  await join(friend, 'Sam', cap.url(), { cam: true, mic: false });
  await waitFor(() => cap.$$eval('.tile', (t) => t.length === 2), 30000);
  await sleep(1500);

  check('at first everyone sees Not recorded', await friend.$eval('#rec-badge', (e) => !e.hidden && e.classList.contains('off') && e.textContent === 'Not recorded'));
  await cap.click('#rec-btn');
  const capOn = await waitFor(() => cap.$eval('#rec-btn', (b) => b.getAttribute('aria-pressed') === 'true'), 10000);
  check('the captain starts recording', !!capOn);
  const badge = await waitFor(() => friend.$eval('#rec-badge', (e) => (!e.classList.contains('off') ? e.title : null)), 10000);
  check('the badge itself names who is recording', (await friend.textContent('#rec-badge')) === 'Recording: Cap');
  check('the friend sees the Recording badge', !!badge && /Cap is recording/.test(badge), badge || '');
  const said = await waitFor(() => friend.evaluate(() => [...document.querySelectorAll('.toast')].some((t) => /Cap is recording this room/.test(t.textContent))), 5000);
  check('the friend is told it started', !!said);
  check('the chat says so too', /Cap started recording this room/.test(await friend.$eval('#messages', (e) => e.textContent)));
  check('the captain sees the badge as well', await cap.$eval('#rec-badge', (e) => !e.hidden && /You are recording/.test(e.title)));
  await friend.screenshot({ path: 'E:/imp/scratch/watch-party/record-friend.png' });
  // Someone opening the invite link is warned before joining.
  const look = await person(browser, 'look');
  await look.goto(cap.url());
  const warn = await waitFor(() => look.$eval('#peek-rec', (e) => (!e.hidden ? e.textContent : null)), 30000);
  check('the invite page warns the room is being recorded', /Being recorded by Cap/.test(warn || ''), warn || '');
  await look.close();
  await sleep(5000);

  const download = cap.waitForEvent('download', { timeout: 20000 });
  await cap.click('#rec-btn');
  const file = await download.catch(() => null);
  check('stopping saves a file', !!file, file ? file.suggestedFilename() : 'no download');
  if (file) {
    const p = await file.path();
    const fs = await import('node:fs');
    const size = p ? fs.statSync(p).size : 0;
    check('the file has the recording in it', size > 50_000, `${Math.round(size / 1024)} KB, ${file.suggestedFilename()}`);
    // It plays as a video with sound
    const b64 = fs.readFileSync(p).toString('base64');
    const plays = await friend.evaluate(async (data) => {
      const v = document.createElement('video');
      v.muted = true;
      v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0))], { type: 'video/webm' }));
      await new Promise((r, j) => { v.onloadeddata = r; v.onerror = () => j(new Error('cannot play')); });
      await v.play().catch(() => undefined);
      await new Promise((r) => setTimeout(r, 800));
      return { w: v.videoWidth, h: v.videoHeight, t: v.currentTime, audio: v.mozHasAudio ?? (v.webkitAudioDecodedByteCount > 0 || v.audioTracks?.length > 0) };
    }, b64).catch((e) => ({ error: e.message }));
    check('it plays back as a video with sound', plays.w > 0 && plays.t > 0.3 && plays.audio, JSON.stringify(plays));
  }
  const off = await waitFor(() => friend.$eval('#rec-badge', (e) => e.classList.contains('off') && e.textContent === 'Not recorded'), 10000);
  check('the badge goes back to Not recorded for the friend', !!off);
  const told = await waitFor(() => friend.evaluate(() => [...document.querySelectorAll('.toast')].some((t) => /Cap stopped recording/.test(t.textContent))), 5000);
  check('the friend is told it stopped', !!told);

  // With a folder picked on the Downloads page, the recording goes straight into it
  await cap.evaluate(() => {
    document.getElementById('settings').open = true;
    document.getElementById('downloads-btn').click();
  });
  await cap.click('#folder-pick-btn');
  await waitFor(() => cap.$eval('#folder-hint', (e) => /picked-folder/.test(e.textContent)), 5000);
  await cap.evaluate(() => document.getElementById('downloads-sheet').close());
  await cap.click('#rec-btn');
  await waitFor(() => cap.$eval('#rec-btn', (b) => b.getAttribute('aria-pressed') === 'true'), 10000);
  await sleep(4000);
  await cap.click('#rec-btn');
  const inFolder = await waitFor(() =>
    cap.evaluate(async () => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('picked-folder');
      for await (const [name, h] of dir.entries()) {
        if (/^OnePieceIt .*\.(webm|mp4)$/.test(name)) {
          const f = await h.getFile();
          if (f.size > 20_000) return `${name} ${Math.round(f.size / 1024)} KB`;
        }
      }
      return null;
    }), 15000);
  check('with a folder, the recording is saved in it', !!inFolder, inFolder || 'nothing in the folder');
} catch (e) {
  console.log('test crashed:', e.message.split('\n')[0]);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
