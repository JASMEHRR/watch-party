// The visualizer together: whoever turns it on runs it, everyone can control it and use the music menu (search, that
// person's Spotify library, free songs) unless they switch it off, and the cameras stay on the big screen.
// Spotify and Audius are stand-ins. Usage: node tests/viz-together.mjs <siteUrl> <song.mp3>
import { readFileSync } from 'node:fs';
import { launch, person, join, waitFor, makeChecker, sleep } from './helpers.mjs';

const [siteUrl = 'http://localhost:4173/'] = process.argv.slice(2);
const mp3 = readFileSync('E:/imp/scratch/watch-party/Test Crew - Set The Sails.mp3');
const SHOTS = 'E:/imp/scratch/watch-party/shots/';
const { check, state } = makeChecker();
const browsers = await Promise.all([launch(), launch()]); // one each: two people in one browser freeze each other's sound
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const cover = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#e0552b"/><circle cx="90" cy="110" r="70" fill="#ffd27a"/></svg>');
const ID = (n) => `abcdefghijklmnopqrst${n}`;
const track = (n, name) => ({ id: ID(n), uri: `spotify:track:${ID(n)}`, name, type: 'track', duration_ms: 180000, artists: [{ name: 'The Crew' }], album: { name: 'Voyage', images: [{ url: 'https://i.scdn.co/image/one' }] } });
const free = [['AAAA1', 'Paper Boats', 'Lina'], ['AAAA2', 'Night Ferry', 'Omar'], ['AAAA3', 'Gulls', 'Priya']].map(([id, title, name]) => ({ id, title, duration: 40, user: { name }, access: { stream: true }, artwork: { '150x150': 'https://art.example/s.svg', '480x480': 'https://art.example/l.svg' } }));
const gated = { ...free[0], id: 'GATED', title: 'Only for fans', access: { stream: false } };
let spotify = { is_playing: true, progress_ms: 5000, item: track('01', 'Harbour Lights') };
const calls = { sam: [], cap: [] };
async function stubs(p, who) {
  await p.route('https://lrclib.net/**', (r) => r.fulfill({ status: 404, json: {}, headers: cors }));
  await p.route(/i\.scdn\.co|art\.example/, (r) => r.fulfill({ body: cover, contentType: 'image/svg+xml', headers: cors }));
  await p.route('https://api.audius.co/**', (r) => {
    const u = r.request().url();
    if (u.includes('/stream')) return r.fulfill({ body: mp3, contentType: 'audio/mpeg', headers: cors });
    if (u.includes('/search')) return r.fulfill({ json: { data: [free[1], gated, free[2]] }, headers: cors });
    if (u.includes('/trending')) return r.fulfill({ json: { data: [gated, ...free] }, headers: cors });
    return r.fulfill({ json: { data: free.find((s) => u.includes(s.id)) ?? null }, headers: cors });
  });
  await p.route('**/api/yt-search**', (r) => r.fulfill({ status: 503, json: {} }));
  await p.route('https://api.spotify.com/**', (r) => {
    const q = r.request();
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    const path = q.url().replace('https://api.spotify.com/v1', '');
    calls[who].push({ m: q.method(), path: decodeURIComponent(path), body: q.postData() });
    if (q.method() !== 'GET') return r.fulfill({ status: 204, headers: cors });
    const json = path.startsWith('/me/playlists') ? { items: [{ id: ID('91'), uri: `spotify:playlist:${ID('91')}`, name: 'Road trip', public: true, tracks: { total: 2 }, images: [] }, { id: ID('92'), uri: `spotify:playlist:${ID('92')}`, name: 'My secret list', public: false, tracks: { total: 9 }, images: [] }] }
      : path.startsWith('/playlists/') ? { items: [{ item: track('11', 'Mile One') }, { item: track('12', 'Mile Two') }] }
      : path.startsWith('/me/tracks') ? { items: [{ track: track('21', 'Liked Tune') }] }
      : path.startsWith('/me/player/recently') ? { items: [{ track: track('31', 'Heard Before') }] }
      : path.startsWith('/search') ? { tracks: { items: [track('41', 'Storm Song')] }, artists: { items: [] }, albums: { items: [] }, playlists: { items: [] } }
      : path.startsWith('/me/player/queue') ? { queue: [track('51', 'Second Song')] } : spotify;
    return r.fulfill({ json, headers: cors });
  });
  p.on('pageerror', (e) => check(`no page error (${who})`, false, e.message));
  p.on('crash', () => check(`no crashed tab (${who})`, false, new Date().toISOString()));
}
const er = (p) => p.frames().find((f) => f.url().includes('/earthrise/'));
const st = (p) => p.evaluate(() => window.opiViz());
const shown = (p) => p.$eval('#viz', (e) => !e.hidden);
const press = (p, id) => er(p).evaluate((i) => document.getElementById(i).click(), id);
const menuText = (p) => er(p)?.$eval('#musicBody', (e) => e.innerText).catch(() => '');
/** Clicks a row in the music menu by its words; plus presses its + instead. */
const pick = (p, words, plus = false) => er(p).evaluate(([w, add]) => {
  const row = [...document.querySelectorAll('#musicBody .mitem')].find((b) => b.innerText.includes(w));
  if (!row) return false;
  (add ? row.parentNode.querySelector('.madd') : row).click();
  return true;
}, [words, plus]);
const canSee = (p, id) => er(p).$eval(`#${id}`, (e) => e.checkVisibility()).catch(() => false);
const playing = (p) => p.evaluate(() => { const v = document.getElementById('player'); return !v.paused && v.currentTime > 0.3; });

try {
  const cap = await person(browsers[0], 'cap', { viewport: { width: 1280, height: 760 } });
  await stubs(cap, 'cap');
  await join(cap, 'Cap', siteUrl, { cam: true, mic: false });
  await waitFor(() => cap.$eval('#status', (e) => e.textContent.includes('captain')), 30000);
  const sam = await person(browsers[1], 'sam', { viewport: { width: 1280, height: 760 } });
  await stubs(sam, 'sam');
  await join(sam, 'Sam', cap.url(), { cam: true, mic: false });
  await waitFor(() => cap.$$eval('.tile', (t) => t.length === 2), 30000);

  // Someone who is not the captain turns it on
  await sam.evaluate(() => document.getElementById('viz-btn').click());
  check('anyone can put it on for everyone', !!(await waitFor(async () => (await shown(cap)) && (await shown(sam)), 10000)));
  check('whoever turned it on has the switch, and it starts on', await sam.$eval('#viz-open', (b) => !b.hidden && b.getAttribute('aria-checked') === 'true'));
  check('the others see whose it is, without the switch', !!(await waitFor(() => cap.evaluate(() => document.getElementById('viz-open').hidden && /Sam's music, everyone can control/.test(document.getElementById('viz-who').textContent)), 8000)), await cap.$eval('#viz-who', (e) => e.textContent));
  check('both cameras are on the big screen with it', !!(await waitFor(async () => (await cap.$$eval('#cam-float .mini', (m) => m.filter((x) => x.checkVisibility()).length)) === 2, 8000)));

  // Free songs: the captain searches and picks on Sam's visualizer
  // The button is there before its code has loaded, on a real connection
  const ready = await waitFor(() => er(cap)?.evaluate(() => document.getElementById('lyrics').textContent.trim().length > 3), 15000);
  check('the visualizer is up for the friend too', !!ready);
  await press(cap, 'btnMusic');
  check('the music menu opens with free songs to pick', !!(await waitFor(async () => /Paper Boats/.test(await menuText(cap)), 8000)), await menuText(cap));
  check('songs that are not free are left out', !/Only for fans/.test(await menuText(cap)));
  await er(cap).fill('#searchQ', 'ferry');
  await er(cap).press('#searchQ', 'Enter');
  check('search finds songs', !!(await waitFor(async () => /Results for "ferry"[^]*Night Ferry/.test(await menuText(cap)), 8000)));
  await pick(cap, 'Night Ferry');
  check('a picked song plays for everyone', !!(await waitFor(async () => (await playing(cap)) && (await playing(sam)), 25000)), JSON.stringify([await st(cap), await st(sam)].map((x) => x.song)));
  const song = (await st(sam)).song;
  check('with its name, artist and cover', song.title === 'Night Ferry' && song.artist === 'Omar' && song.cover === 'https://art.example/l.svg', JSON.stringify(song));
  check('and the bars follow its real sound on both sides', !!(await waitFor(async () => (await st(cap)).from === 'music' && (await st(sam)).from === 'music', 12000)), `${(await st(cap)).from} ${(await st(sam)).from}`);
  await pick(cap, 'Gulls', true);
  check('the + puts a song in Up next for everyone', !!(await waitFor(async () => (await st(sam)).state.queue[0]?.title.includes('Gulls'), 8000)));
  await cap.mouse.move(420, 300);
  await sleep(500);
  await cap.screenshot({ path: `${SHOTS}together-free.png` });
  await press(sam, 'btnNext');
  check('anyone can skip to it', !!(await waitFor(async () => (await st(cap)).song?.title === 'Gulls' && (await playing(cap)) && (await playing(sam)), 25000)), JSON.stringify((await st(cap)).song));
  await press(cap, 'btnPlay');
  check('and pause it', !!(await waitFor(async () => !(await playing(sam)) && !(await playing(cap)), 8000)));

  // Sam's Spotify (already logged in, in this browser)
  await sam.evaluate(() => localStorage.setItem('opi-spotify', JSON.stringify({ access: 'SECRET-LOGIN', refresh: 'SECRET-REFRESH', exp: Date.now() + 9e6, scope: 'user-read-recently-played playlist-read-private playlist-read-collaborative user-library-read' })));
  await sam.goto(new URL('earthrise/room.css', siteUrl).href); // any page of the site that is not the room
  check('while they are away the captain stands in', !!(await waitFor(async () => (await st(cap)).state.mine, 25000)));
  await sleep(2500); // long enough for the captain's browser to have written itself down, which it must not
  await join(sam, 'Sam', cap.url(), { cam: true, mic: false }).catch(() => undefined);
  await waitFor(async () => (await st(sam))?.state?.mine, 30000);
  const back = await Promise.all([sam, cap].map((p) => p.evaluate(() => ({ status: document.getElementById('status').textContent, tiles: document.querySelectorAll('.tile').length, app: !document.getElementById('app').hidden, viz: !document.getElementById('viz').hidden, mine: window.opiViz()?.state?.mine, who: window.opiViz()?.state?.who, notes: [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | ') })).catch((e) => String(e).slice(0, 200))));
  check('after a reload it is still theirs', back[0].mine && back[0].viz, JSON.stringify(back));
  check("their Spotify song reaches everyone", !!(await waitFor(async () => (await st(cap))?.song?.title === 'Harbour Lights', 25000)), JSON.stringify((await st(cap)).song));
  await er(cap).evaluate(() => document.getElementById('mBack')?.click());
  if (!(await er(cap).evaluate(() => document.getElementById('drawer').classList.contains('open')))) await press(cap, 'btnMusic');
  check("a friend sees that person's library", !!(await waitFor(async () => /Sam's playlists[^]*Road trip[^]*Sam's liked songs[^]*Liked Tune[^]*Heard Before/.test(await menuText(cap)), 15000)), (await menuText(cap)).slice(0, 400));
  check('but not the playlists marked private', !/secret/.test(await menuText(cap)));
  await cap.mouse.move(420, 300);
  await sleep(500);
  await cap.screenshot({ path: `${SHOTS}together-library.png` });
  await press(sam, 'btnMusic');
  check('their own menu has all of them', !!(await waitFor(async () => /Your playlists[^]*Road trip[^]*My secret list/.test(await menuText(sam)), 12000)));
  await pick(cap, 'Road trip');
  check('a playlist opens to its songs', !!(await waitFor(async () => /Mile One[^]*Mile Two/.test(await menuText(cap)), 8000)));
  await pick(cap, 'Mile Two');
  const played = await waitFor(() => calls.sam.find((c) => c.m === 'PUT' && c.path === '/me/player/play' && c.body?.includes(ID('12'))), 8000);
  check("picking one plays it on that person's Spotify", !!played, JSON.stringify(calls.sam.filter((c) => c.m !== 'GET')));
  await er(cap).fill('#searchQ', 'storm');
  await er(cap).press('#searchQ', 'Enter');
  check('search covers their Spotify and the free songs', !!(await waitFor(async () => /Songs on Spotify[^]*Storm Song[^]*Free songs[^]*Night Ferry/.test(await menuText(cap)), 8000)), await menuText(cap));
  await pick(cap, 'Storm Song', true);
  check("the + goes to that person's Spotify queue", !!(await waitFor(() => calls.sam.some((c) => c.m === 'POST' && c.path === `/me/player/queue?uri=spotify:track:${ID('41')}`), 8000)));
  await press(cap, 'btnNext');
  check('a friend can skip it', !!(await waitFor(() => calls.sam.some((c) => c.path === '/me/player/next'), 8000)));
  check('the Spotify login never leaves its own browser', !calls.cap.length && !(await cap.evaluate(() => JSON.stringify({ ...localStorage }).includes('SECRET'))));

  // The switch off
  await sam.evaluate(() => document.getElementById('viz-open').click());
  check('switched off, the friend loses the buttons and the menu', !!(await waitFor(async () => !(await st(cap)).state.drives && !(await canSee(cap, 'btnNext')), 8000)));
  check('and is told who has them', !!(await waitFor(() => cap.$eval('#viz-who', (e) => /Only Sam controls/.test(e.textContent)), 5000)), await cap.$eval('#viz-who', (e) => e.textContent));
  const before = calls.sam.length;
  const refused = await cap.evaluate(() => window.opiEarthrise.api('POST', '/me/player/next').then((r) => ({ ok: r.ok, status: r.status, why: r.why })));
  check("asking anyway is refused by that person's own browser", !refused.ok && refused.status === 403 && !calls.sam.slice(before).some((c) => c.m === 'POST'), JSON.stringify(refused));
  check('it still works for them', (await st(sam)).state.drives && (await canSee(sam, 'btnNext')));
  await sam.evaluate(() => document.getElementById('viz-open').click());
  await sam.evaluate(() => sessionStorage.removeItem('opi-viz-mine')); // as if someone else had named them
  const named = await cap.evaluate(() => window.opiEarthrise.api('GET', '/me/tracks').then((r) => r.status));
  check('nobody gets at the Spotify of someone who never turned it on', named === 403, String(named));
  await sam.evaluate(() => { document.getElementById('viz-open').click(); document.getElementById('viz-open').click(); });
  check('switched on again, everyone can', !!(await waitFor(async () => (await st(cap)).state.drives && (await st(cap)).state.spotify, 8000)));

  await cap.evaluate(() => document.getElementById('viz-close').click());
  check('the captain can always turn it off', !!(await waitFor(async () => !(await shown(cap)) && !(await shown(sam)), 8000)));
} catch (err) {
  check('no crash', false, String(err?.stack ?? err).slice(0, 500));
}
await Promise.all(browsers.map((b) => b.close()));
console.log(`${state.passed}/${state.passed + state.failed} passed`);
process.exit(state.failed ? 1 : 0);
