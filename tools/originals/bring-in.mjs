// Brings the real Earthrise and the real Glass Home into the room: copies them from their own projects into public/,
// with the few changes below so they take their song, apps and remote from the room (each folder's room.js).
// Usage: node tools/originals/bring-in.mjs <earthrise-visualizer folder> <glass-home folder>
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'fs';

const [er, gh] = process.argv.slice(2);
const read = (f) => readFileSync(f, 'utf8').replace(/\r/g, '');
function patch(from, to, edits) {
  let s = read(from);
  for (const [a, b] of edits) {
    if (s.split(a).length !== 2) throw new Error(`${from}: expected once, found ${s.split(a).length - 1}: ${a.slice(0, 90)}`);
    s = s.replace(a, () => b);
  }
  // House rule: no long dashes anywhere in this repo
  writeFileSync(to, s.replace(/[\u2013\u2014]/g, '-'));
}

// ---------- Earthrise ----------
/** The fonts load in the background, so a slow answer from Google never holds the page back. */
const fonts = ['<link rel="stylesheet" href="https://fonts.googleapis.com/', `<link rel="stylesheet" media="print" onload="this.media='all'" href="https://fonts.googleapis.com/`];
const E = 'public/earthrise';
mkdirSync(E, { recursive: true });
patch(`${er}/web/style.css`, `${E}/style.css`, []);
patch(`${er}/web/index.html`, `${E}/index.html`, [
  fonts,
  ['<script src="app.js"></script>', '<script src="room.js"></script>\n<script src="room-music.js"></script>\n<script src="app.js"></script>'],
  ['aria-label="Search Spotify"', 'aria-label="Search music"'],
  ['<link rel="stylesheet" href="style.css">', '<meta name="robots" content="noindex">\n<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="room.css">'],
]);
patch(`${er}/web/app.js`, `${E}/app.js`, [
  ["var native = window.EarthriseNative || null;", "var native = window.EarthriseNative || null;\nvar ROOM = window.EarthriseRoom || null; // OnePieceIt: the room gives the song, the sound and the buttons (room.js)\nvar roomIdle = '', roomCalm = false;"],
  ["var SCENES_LIST = ['cover', 'artist', 'video', 'stars', 'aurora'];", "var SCENES_LIST = ROOM ? ['cover', 'stars', 'aurora'] : ['cover', 'artist', 'video', 'stars', 'aurora'];"],
  ['function connected() { return !!token || !!link || DEMO; }', 'function connected() { return !!token || !!link || DEMO || !!ROOM; }'],
  ['function control(action) {\n', 'function control(action) {\n  if (ROOM) { ROOM.control(action); return Promise.resolve(true); }\n'],
  // Pause and play pressed quickly: ask the room first, or the second press would still say pause
  ['function togglePlay() { return', 'function togglePlay() { if (ROOM) roomTick(); return'],
  ['function hideControls() {\n', 'function hideControls() {\n  if (ROOM && !np.item) return; // nothing plays yet: the buttons say how to start\n'],
  ['function connectSpotify() {\n', 'function connectSpotify() {\n  if (ROOM) { ROOM.connect(); return; }\n'],
  ['function playQueueFrom(index) {\n', 'function playQueueFrom(index) {\n  if (ROOM) { ROOM.pick(index - 1); return Promise.resolve(true); }\n'],
  ['  if (nativeLive()) {\n    var a = nativeAudio.arr', '  if (ROOM) {\n    b = ROOM.bars(target);\n  } else if (nativeLive()) {\n    var a = nativeAudio.arr'],
  ["  if (!np.item) return { key: 'idle',", "  if (!np.item && ROOM) return { key: 'idle', text: roomIdle, dur: 4000 };\n  if (!np.item) return { key: 'idle',"],
  ["if (DEMO && !token) startDemo();", `if (DEMO && !token) startDemo();
/* The room's song. Looked at a few times a second: position only when it drifts, everything else when it changes. */
var roomSig = '';
function roomTick() {
  var s = ROOM.state(), now = performance.now(), was = np.playing, sg = s.song;
  stage.classList.toggle('watching', !s.drives);
  stage.classList.toggle('no-spotify', !s.connect);
  stage.classList.toggle('no-music', !s.menu);
  if (RM) RM.sync(s);
  stage.style.setProperty('--room-bar', s.bar + 'px'); stage.style.setProperty('--room-side', s.side + 'px');
  stage.style.setProperty('--room-top', s.top + 'px'); stage.style.setProperty('--room-bottom', s.bottom + 'px');
  if (roomIdle !== s.idle) { roomIdle = s.idle; lyricKey = ''; }
  if (s.calm !== roomCalm) { roomCalm = s.calm; settings.motion = !s.calm; ui(); }
  if (!sg) { if (np.item) setNothing(); np.playing = false; roomSig = ''; return; }
  if (Math.abs(progressMs() - s.pos) > 300 || was !== s.playing) { np.playing = s.playing; np.progress = s.pos; np.at = now; }
  if (was && !np.playing) np.pausedAt = now;
  np.device = s.device;
  if (!np.item || np.item.id !== sg.id || np.item.art !== sg.cover || np.item.title !== sg.title) {
    var fresh = !np.item || np.item.id !== sg.id;
    np.item = { id: sg.id, title: sg.title, artist: sg.artist, album: sg.album || '', duration: sg.duration, art: sg.cover, thumb: sg.cover, uri: '' };
    lyricKey = ''; if (fresh) np.changedAt = now;
    if (sg.cover) loadArt(sg.cover); else { setDisc(null); accentTarget = [120, 190, 255]; }
    if (sg.artist) loadLyrics(np.item); else lyrics = { id: sg.id, lines: null, loading: false };
    buildRows();
  }
  np.item.duration = sg.duration;
  var sig = [sg.id, sg.title, sg.duration, np.playing, s.drives].concat(s.queue.map(function (q) { return q.title; })).join('|');
  if (sig === roomSig) return;
  roomSig = sig;
  queue = s.queue.map(function (q, i) { return { id: 'q' + i + q.title, title: q.title, artist: q.artist || '', thumb: q.cover || '', uri: '' }; });
  buildRows(); ui();
  if (RM) RM.upNext();
}
if (ROOM) { roomTick(); setInterval(roomTick, 250); }`],
  // Your music in the room (room-music.js): Spotify is asked through the room, and the menu has free songs too
  ["function api(path, opts, retried) {\n  opts = opts || {};\n", "function api(path, opts, retried) {\n  opts = opts || {};\n  if (ROOM) return ROOM.api(opts.method || 'GET', path, opts.body);\n"],
  ["function checkPlayResponse(r) {\n", "function checkPlayResponse(r) {\n  if (ROOM && !r.ok) { toast(r.why); return false; }\n"],
  ["  if (!token) { openDrawer('connect'); return Promise.resolve(false); }\n  return tvDevice()", "  if (!token && !ROOM) { openDrawer('connect'); return Promise.resolve(false); }\n  return tvDevice()"],
  ["    if (r.status !== 404) return checkPlayResponse(r);", "    if (ROOM || r.status !== 404) return checkPlayResponse(r);"],
  ["  wheel.open = true; wheel.cursor = 0; touchWheel(); switchWheel(0);", "  if (RM && RM.instead()) return;\n  wheel.open = true; wheel.cursor = 0; touchWheel(); switchWheel(0);"],
  ["    : searchSpotify(v.q);", "    : RM ? RM.search(v.q) : searchSpotify(v.q);"],
  ["  if (v.kind === 'search') {\n    if (!v.res) {", "  if (RM && v.kind === 'search') { RM.results(body, v); return; }\n  if (v.kind === 'search') {\n    if (!v.res) {"],
  ["      if (v.kind === 'playlist') playPlaylist({ uri: v.uri, title: v.title }, x.uri);\n      else playThen({ uris: pickUris(v.items, i) }, x.title);\n    }));", "      if (v.kind === 'playlist') playPlaylist({ uri: v.uri, title: v.title }, x.uri);\n      else playThen({ uris: pickUris(v.items, i) }, x.title);\n    }));\n    if (RM) RM.plus(list.lastChild, x);"],
  ["function renderMusic() {\n  var body = $('musicBody'); body.innerHTML = '';\n", "function renderMusic() {\n  var body = $('musicBody'); body.innerHTML = '';\n  if (RM && !musicView) { RM.home(body); return; }\n"],
  ["/* ---------- Earthrise Link on the laptop:", "var RM = ROOM && window.EarthriseRoomMusic ? window.EarthriseRoomMusic({\n  el: el, section: section, item: musicItem, toast: toast, api: api, render: renderDrawer, open: openDrawer, close: closeDrawer, isOpen: drawerOpen,\n  LIB: LIB, load: loadLibrary, searchSpotify: searchSpotify, playThen: playThen, view: openMusicView, inView: function () { return musicView; },\n  leaveView: function () { musicView = null; }, forget: function () { library = {}; rowsSig = ''; }, lists: function (l) { WHEEL_LISTS = l; },\n  songs: wheelItems, pick: playQueueFrom\n}) : null;\n/* ---------- Earthrise Link on the laptop:"],
]);

// ---------- Glass Home ----------
const G = 'public/glass';
mkdirSync(`${G}/img`, { recursive: true });
const ui = `${gh}/assets/ui`;
// Only photos whose licence is written down: the four tvOS Launcher scenes and the F1 screensaver
const mayUse = /^(f1-|scene-(night|dawn|golden|fog)\b)/;
for (const f of readdirSync(`${ui}/img`)) if (mayUse.test(f)) copyFileSync(`${ui}/img/${f}`, `${G}/img/${f}`);
copyFileSync(`${gh}/NOTICE.md`, `${G}/NOTICE.txt`);
patch(`${ui}/style.css`, `${G}/style.css`, []);
patch(`${ui}/orb.js`, `${G}/orb.js`, []);
patch(`${ui}/data.js`, `${G}/data.js`, []);
patch(`${ui}/brain.js`, `${G}/brain.js`, [["'Hello JasMehr. What should I do?'", "'Hello. What should I put on?'"]]);
patch(`${ui}/index.html`, `${G}/index.html`, [
  fonts,
  ['<script src="mock.js"></script>', '<script src="room.js"></script>'],
  ['<script src="vendor/firebase-app-compat.js"></script>\n<script src="vendor/firebase-auth-compat.js"></script>\n<script src="vendor/firebase-firestore-compat.js"></script>\n<script src="relay.js"></script>\n', ''],
  ['<script src="app.js"></script>', '<script src="app.js"></script>\n<script src="room-ui.js"></script>'],
  ['<link rel="stylesheet" href="style.css">', '<meta name="robots" content="noindex">\n<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="room.css">'],
  ['Good evening, JasMehr', 'Good evening, crew'],
]);
patch(`${ui}/app.js`, `${G}/app.js`, [
  ["$('fyPoster').style.opacity = 1;", "$('fyPoster').style.opacity = m.poster ? 1 : 0;"],
  ["fog: { label: 'Fog', fg: 1 },\n    water: { label: 'Water' }, albury: { label: 'Albury Storm' }, aresquiers: { label: 'Aresquiers Beach' }, grose: { label: 'Grose Valley' },\n    tessellated: { label: 'Tessellated Pavement' }, vangvieng: { label: 'Vang Vieng Sunset' } };", "fog: { label: 'Fog', fg: 1 } };"],
  // The stage sits at the top when there is room below it for a remote (phones)
  ["    stage.style.top = Math.round((h - 1080 * scale) / 2) + 'px';", "    stage.style.top = (h - 1080 * scale > 190 ? 0 : Math.round((h - 1080 * scale) / 2)) + 'px';"],
  ["    if (!k) return;\n    e.preventDefault();", "    if (!k || !GH.drives()) return; // only whoever opened it has the remote\n    e.preventDefault();"],
  ["{ kind: 'onepiece', label: 'OnePieceIt' }, { kind: 'fire', label: 'Settings' }", "{ kind: 'fire', label: 'Settings' }"],
  ["Connect Ascend on the phone page and I can do everything else.", "Try: open YouTube, or find Naruto on Stremio."],
  ["pref('name', 'JasMehr')", "pref('name', 'crew')"],
  ["reply(r.say + ' Use the phone remote to pick one.')", "reply(r.say)"],
  ["if (!GH.searchIn('spotify', a.q)) reply('Earthrise is not installed. Settings, Apps has it.');", "GH.searchIn('spotify', a.q);"],
  ["  // ---- start ------", "  // OnePieceIt (room-ui.js) works the screens from outside\n  window.GHS = { S: S, H: H, C: C, F: F, T: T, E: E, A: A, J: J, I: I, CATS: CATS, GLYPHS: GLYPHS, live: live, ico: ico, esc: esc, go: go, back: back, key: key, top: top,\n    toast: toast, pref: pref, setPref: setPref, applyScene: applyScene, jState: jState, reload: loadPrefs, photo: function (i) { P['f1.photo'] = i + F1.length - 1; nextF1(); }, resetIdle: resetIdle, catGenres: catGenres, base: function () { return base; }, overlays: function () { return overlays.slice(); } };\n\n  // ---- start ------"],
]);
console.log('brought in');
