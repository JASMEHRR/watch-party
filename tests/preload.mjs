// Preloading you can see: the movie bar shows how much is on this device, and People shows each
// person's share of the movie, rising until they have all of it.
//   node tests/preload.mjs [siteUrl] [bigVideoPath]
import fs from 'node:fs';
import { launch, person, join, sleep, waitFor, makeChecker, openPeople } from './helpers.mjs';

const siteUrl = process.argv[2] || 'http://localhost:4173/';
const videoPath = process.argv[3] || 'E:/imp/scratch/watch-party/moov-end.mp4';
const { check, state } = makeChecker();
const small = fs.readFileSync(process.argv[4] || 'E:/imp/scratch/watch-party/test.mp4');
/** A web video that lets other sites read it in pieces. */
const serveWeb = (ctx) =>
  ctx.route('https://videos.example.com/**', (r) => {
    const m = /bytes=(\d+)-(\d*)/.exec(r.request().headers().range || '');
    const start = m ? +m[1] : 0;
    const end = m && m[2] ? Math.min(+m[2], small.length - 1) : small.length - 1;
    const headers = { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${small.length}` };
    Object.assign(headers, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range, Content-Length' });
    return r.fulfill({ status: m ? 206 : 200, headers, body: small.subarray(start, end + 1) });
  });
const browser = await launch();
const haveText = (p, name) =>
  p.evaluate((n) => [...document.querySelectorAll('#people-list .person')].find((r) => r.dataset.name === n)?.querySelector('.person-have')?.textContent ?? '', name);
try {
  const cap = await person(browser, 'cap');
  await join(cap, 'Cap', siteUrl, { cam: false, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('captain')));
  const friend = await person(browser, 'friend', { pro: false });
  await join(friend, 'Sam', cap.url(), { cam: false, mic: false });
  await waitFor(() => cap.$$eval('.tile', (t) => t.length === 2), 30000);
  await openPeople(cap);
  await openPeople(friend);

  await cap.setInputFiles('#file-input', videoPath);
  const partial = await waitFor(async () => {
    const t = await haveText(cap, 'Sam');
    const m = /Has (\d+)% of the movie/.exec(t);
    return m && +m[1] > 0 && +m[1] < 100 ? t : null;
  }, 60000, 200);
  check("the captain sees the friend's share rising", !!partial, partial || (await haveText(cap, 'Sam')));
  await cap.screenshot({ path: 'E:/imp/scratch/watch-party/preload-cap.png' });
  check('the friend sees the captain sending it', /Sending the movie/.test(await haveText(friend, 'Cap')), await haveText(friend, 'Cap'));
  const bar = await friend.$eval('#movie-sub', (e) => e.textContent);
  check("the friend's movie bar shows a percentage", /Downloaded \d+%|Saved on this device/.test(bar), bar);
  const chip = await friend.$eval('#mc-pre', (e) => (e.hidden ? '' : e.textContent));
  check('the movie itself shows how much is here', /^\d+% here$/.test(chip), chip);
  check('the captain, who sends it, gets no chip', await cap.$eval('#mc-pre', (e) => e.hidden));
  await friend.screenshot({ path: 'E:/imp/scratch/watch-party/preload-friend.png' });
  const whole = await waitFor(async () => /Has the whole movie/.test(await haveText(cap, 'Sam')), 120000, 500);
  check('it reaches the whole movie', !!whole, await haveText(cap, 'Sam'));
  check('the chip goes away once it is all here', !!(await waitFor(() => friend.$eval('#mc-pre', (e) => e.hidden), 5000)));

  // A web video link the site lets other sites read in pieces is sent ahead like a file.
  // (A test server can't refuse cross-site reads, so the fallback, streaming from the web, isn't covered here.)
  for (const p of [cap, friend]) await serveWeb(p.context());
  const pasteLink = async (url) => {
    await cap.evaluate((u) => {
      document.getElementById('link-input').value = u;
      document.getElementById('link-form').requestSubmit();
    }, url);
  };
  await pasteLink('https://videos.example.com/open.mp4');
  const openAhead = await waitFor(() => friend.evaluate(() => document.getElementById('movie-name').textContent.includes('open.mp4') && /Downloaded|Saved on this device/.test(document.getElementById('movie-sub').textContent)), 40000);
  check('a web video that allows it is sent ahead in pieces', !!openAhead, (await friend.$eval('#movie-sub', (e) => e.textContent)) + ' | cap toasts: ' + (await cap.$$eval('.toast', (t) => t.map((x) => x.textContent).join(' / '))));
  check('the captain reads it and sends it', /Playing from this device/.test(await cap.$eval('#movie-sub', (e) => e.textContent)), await cap.$eval('#movie-sub', (e) => e.textContent));
} catch (e) {
  console.log('test crashed:', e.message.split('\n')[0]);
  state.failed++;
} finally {
  await browser.close();
}
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
