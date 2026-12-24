// Music visualizer: a song file puts it on everyone's screen, bars follow the real sound, lyrics come in, the captain
// turns it on and off for all, others can hide it for themselves, and the captain's Spotify song reaches everyone.
// Spotify and the lyrics site are stand-ins here. Usage: node tests/visualizer.mjs <siteUrl> <song.mp3>
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/', song = 'E:/imp/scratch/watch-party/Test Crew - Set The Sails.mp3'] = process.argv.slice(2);
const SHOTS = 'E:/imp/scratch/watch-party/shots/';
const { check, state } = makeChecker();
const browser = await launch();
const viz = (p) => p.evaluate(() => window.opiViz());
/** Earthrise's own window inside a person's page. */
const er = (p) => p.frames().find((f) => f.url().includes('/earthrise/'));
const inside = (p, fn) => er(p)?.evaluate(fn).catch(() => null);
const text = (p, sel) => er(p)?.$eval(sel, (e) => e.textContent).catch(() => null);
const shown = (p) => p.$eval('#viz', (e) => !e.hidden);
const lrc = Array.from({ length: 30 }, (_, i) => `[00:${String(i * 2).padStart(2, '0')}.00] We sail tonight across the silver water ${i}`).join('\n');
const cover = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#e0552b"/><circle cx="90" cy="110" r="70" fill="#ffd27a"/><rect y="200" width="300" height="100" fill="#17365c"/></svg>');
let sp = { is_playing: true, progress_ms: 6000, item: { id: 'track1', name: 'Harbour Lights', duration_ms: 180000, artists: [{ name: 'The Crew' }], album: { name: 'Voyage', images: [{ url: 'https://i.scdn.co/image/one' }] } } };
const asked = [];
const pressed = [];
async function stubs(p) {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await p.route('https://lrclib.net/**', (r) => { asked.push(r.request().url()); return r.fulfill({ json: r.request().url().includes('/search') ? [{ syncedLyrics: lrc, duration: 40 }] : { syncedLyrics: lrc }, headers: cors }); });
  await p.route('https://i.scdn.co/**', (r) => r.fulfill({ body: cover, contentType: 'image/svg+xml', headers: cors }));
  await p.route('https://api.spotify.com/**', (r) => {
    const u = r.request().url();
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-methods': '*' } });
    if (/\/(play|pause|next|previous)$/.test(u)) { pressed.push(u.split('/').pop()); return r.fulfill({ status: 204, headers: cors }); }
    if (u.endsWith('/queue')) return r.fulfill({ json: { queue: [{ name: 'Second Song', artists: [{ name: 'The Crew' }], album: { name: 'Voyage', images: [{ url: 'https://i.scdn.co/image/two' }] } }] }, headers: cors });
    return r.fulfill({ json: sp, headers: cors });
  });
  await p.route('https://accounts.spotify.com/**', (r) => r.fulfill({ json: { access_token: 'a', refresh_token: 'r', expires_in: 3600 }, headers: cors }));
  p.on('pageerror', (e) => check('no page error', false, e.message));
}
/** The most the picture changes: how many bright pixels sit in the ring of bars, sampled over a while. */
const motion = (p) => er(p).evaluate(async () => {
  const c = document.getElementById('scene');
  const t = document.createElement('canvas'); t.width = 160; t.height = 90;
  const g = t.getContext('2d', { willReadFrequently: true });
  const sums = [];
  for (let i = 0; i < 24; i++) { g.drawImage(c, 0, 0, 160, 90); const d = g.getImageData(0, 0, 160, 90).data; let s = 0; for (let k = 0; k < d.length; k += 4) s += d[k + 1]; sums.push(s / 14400); await new Promise((r) => setTimeout(r, 70)); }
  return Math.max(...sums) - Math.min(...sums);
});

try {
  const cap = await person(browser, 'cap');
  await stubs(cap);
  await join(cap, 'Cap', siteUrl, { cam: true, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('captain')));
  const sam = await person(browser, 'sam');
  await stubs(sam);
  await join(sam, 'Sam', cap.url(), { cam: true, mic: false });
  await waitFor(() => cap.$$eval('.tile', (t) => t.length === 2), 30000);
  check('it is off to begin with', !(await shown(cap)) && !(await shown(sam)));

  // The captain turns it on with nothing playing
  await cap.evaluate(() => document.getElementById('viz-btn').click());
  check('the captain turning it on shows it to everyone', !!(await waitFor(async () => (await shown(cap)) && (await shown(sam)), 10000)));
  check('with nothing playing it says what to do', !!(await waitFor(async () => /Search.*song.*file/i.test((await text(cap, '#lyrics')) ?? ''), 12000)));
  await sleep(900);
  await cap.screenshot({ path: `${SHOTS}viz-empty.png` });
  await sam.click('#viz-close');
  check('someone else can hide it just for themselves', !(await shown(sam)) && (await shown(cap)));
  await cap.click('#viz-close');
  await waitFor(async () => !(await shown(cap)), 5000);

  // A song file
  await cap.evaluate(() => document.getElementById('viz-btn').click());
  await waitFor(() => shown(sam), 8000);
  await cap.setInputFiles('#file-input', song);
  await waitFor(() => cap.evaluate(() => document.getElementById('player').readyState >= 1), 20000);
  await cap.evaluate(() => document.getElementById('mc-play').click());
  const real = await waitFor(async () => (await viz(cap)).from === 'music', 20000);
  check('the bars follow the real sound of the song', !!real, JSON.stringify(await viz(cap)));
  check('the friend hears it and their bars follow it too', !!(await waitFor(async () => (await viz(sam)).from === 'music', 30000)), JSON.stringify(await viz(sam)));
  const moved = await motion(cap);
  check('the picture moves', moved > 0.4, moved.toFixed(2));
  check('artist and title come from the file name', (await text(cap, '#iTitle')) === 'Set The Sails' && (await text(cap, '#iArtist')) === 'Test Crew');
  check('lyrics come in', !!(await waitFor(() => inside(sam, () => document.querySelectorAll('#lyrics .block:not(.out) .on').length > 3), 15000)));
  const quiet = await cap.evaluate(async () => { const p = document.getElementById('player'); p.muted = true; await new Promise((r) => setTimeout(r, 2500)); const f = window.opiViz().from; p.muted = false; return f; });
  check('muting it for yourself keeps the bars moving', quiet === 'music', quiet);
  check('the song still plays out loud', await cap.evaluate(() => { const p = document.getElementById('player'); return !p.paused && !p.muted && p.volume > 0 && p.currentTime > 1; }));
  await cap.mouse.move(500, 300);
  await sleep(400);
  await cap.screenshot({ path: `${SHOTS}viz-song.png` });
  await sleep(4200);
  const said = await cap.$$eval('.toast', (t) => t.map((x) => x.textContent).join(' | '));
  check('no false "no picture" warning for a song', !/picture format/.test(said), said);

  // Earthrise's own buttons run the room's song
  await er(cap).evaluate(() => document.getElementById('btnPlay').click());
  check("Earthrise's pause button pauses it for everyone", !!(await waitFor(async () => (await cap.$eval('#player', (v) => v.paused)) && (await sam.$eval('#player', (v) => v.paused)), 8000)));
  await er(cap).evaluate(() => document.getElementById('btnPlay').click());
  check('and its play button starts it again', !!(await waitFor(() => sam.$eval('#player', (v) => !v.paused), 8000)));

  // Off for all, then a song by itself (auto) in a fresh choice
  await cap.evaluate(() => document.getElementById('viz-close').click());
  check('the captain turning it off hides it for everyone', !!(await waitFor(async () => !(await shown(cap)) && !(await shown(sam)), 8000)));
  check('the song plays on after it is off', await cap.evaluate(async () => { const p = document.getElementById('player'); const a = p.currentTime; await new Promise((r) => setTimeout(r, 900)); return p.currentTime > a; }));

  // Spotify
  await cap.evaluate(() => { document.getElementById('player').pause(); localStorage.setItem('opi-spotify', JSON.stringify({ access: 'x', refresh: 'r', exp: Date.now() + 9e6 })); });
  await cap.reload();
  await join(cap, 'Cap', cap.url(), { cam: true, mic: false }).catch(() => undefined);
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  await cap.evaluate(() => document.getElementById('mc-play') && document.getElementById('player').pause());
  if (!(await shown(cap))) await cap.evaluate(() => document.getElementById('viz-btn').click());
  const got = await waitFor(async () => (await viz(sam))?.song?.title === 'Harbour Lights', 30000);
  check("the captain's Spotify song reaches the friend", !!got, JSON.stringify(await viz(sam)));
  check('its sound cannot be read, so a made-up beat moves the bars', !!(await waitFor(async () => (await viz(sam)).from === 'beat', 8000)));
  check('what Spotify plays next shows too', !!(await waitFor(async () => (await text(sam, '#iNextTitle')) === 'Second Song', 12000)));
  await er(cap).evaluate(() => document.getElementById('btnNext').click());
  check("the captain's skip goes to Spotify", !!(await waitFor(() => pressed.includes('next'), 5000)), pressed.join());
  pressed.length = 0;
  await er(sam).evaluate(() => document.getElementById('btnNext').click());
  check('a friend can skip it too', !!(await waitFor(() => pressed.includes('next'), 6000)), pressed.join());
  await sleep(2500);
  await sam.mouse.move(500, 300);
  await sam.screenshot({ path: `${SHOTS}viz-spotify.png` });
  sp = { ...sp, progress_ms: 1000, item: { ...sp.item, id: 'track2', name: 'Second Song' } };
  check('the next song shows by itself', !!(await waitFor(async () => (await viz(sam))?.song?.title === 'Second Song', 15000)));
  check('only the song name and artist are sent for lyrics', asked.length > 0 && asked.every((u) => !/Cap|Sam\b/.test(decodeURIComponent(u))), asked[0]);
  await cap.evaluate(() => document.getElementById('viz-spotify').click());
  check('disconnecting takes the song away', !!(await waitFor(async () => !/Song|Lights/.test((await viz(sam))?.song?.title ?? ''), 10000)));

  await sam.setViewportSize({ width: 390, height: 844 });
  await sleep(1500);
  await sam.screenshot({ path: `${SHOTS}viz-phone.png` });
} catch (err) {
  check('no crash', false, String(err?.message ?? err).slice(0, 400));
}
await browser.close();
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
