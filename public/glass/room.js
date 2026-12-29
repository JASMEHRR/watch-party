/* OnePieceIt: this stands where the Fire TV app stands on the stick (window.GH). Apps, the remote and "now playing"
   come from the room this page sits in (parent.opiGlass, src/tvhome.ts). Loaded before app.js. */
(function () {
  'use strict';
  var room = null;
  try { room = parent !== window ? parent.opiGlass || null : null; } catch (e) { room = null; }
  // Opened by itself: it still runs, and its apps lead to the site.
  if (!room) {
    var leave = function () { location.href = '../index.html'; return true; };
    room = {
      apps: function () { return [{ id: 'org.smarttube.stable', label: 'YouTube' }, { id: 'opi.films', label: 'Free films' }, { id: 'com.stremio.one', label: 'Stremio' }, { id: 'opi.music', label: 'Music' }, { id: 'opi.pool', label: 'Eight Ball' }]; },
      launch: leave, ask: leave, mayDrive: function () { return true; }, driver: function () { return ''; }, calm: function () { return false; }, crew: function () { return 1; },
      sleepAt: function () { return 0; }, nowPlaying: function () { return null; }, send: function () {}, say: function () {}, last: function () { return null; }
    };
  }
  window.ROOM = room;

  // ---- settings: kept in this browser. While someone else has the remote, theirs go on top and are not kept. ----
  var KEY = 'opi-glass', store = {}, theirs = {};
  try { store = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { store = {}; }
  // The screensaver waits to be asked for, Jarvis answers in writing, and the cards that need his own accounts stay away.
  var FIRST = { 'ambient.minutes': '0', 'sleep.minutes': '0', voice: 'off', 'chip.deadlines': 'off', 'chip.anime': 'off', 'chip.watching': 'off' };
  function mix(a, b, c) { var out = {}; [a, b, c].forEach(function (o) { for (var k in o) out[k] = o[k]; }); return out; }
  window.ROOM_THEIRS = function (o) { theirs = o || {}; };

  // ---- web answers, each kept for as long as Glass Home says ----
  var got = {};
  function ask(url, body, maxAge) {
    var k = url + '\n' + body, hit = got[k];
    if (hit && Date.now() - hit.at < maxAge * 1000) return hit.p;
    var p = fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body } : undefined)
      .then(function (r) { return r.ok ? r.text() : Promise.reject(new Error('HTTP ' + r.status)); });
    got[k] = { at: Date.now(), p: p };
    p.catch(function () { delete got[k]; });
    return p;
  }

  // ---- "Original colours" icons ----
  var COLOURS = {
    'org.smarttube.stable': ['#ff5a4d', '#a3130b'], 'opi.films': ['#f2b04a', '#8a4a07'], 'com.stremio.one': ['#8b5cf6', '#4c1d95'], 'opi.file': ['#5bb0ff', '#1b4d9b'], 'opi.music': ['#2dd36f', '#0c6a36'],
    'opi.pool': ['#23b58a', '#0a5a45'], 'opi.pinch': ['#ff8a5c', '#a43414'], 'opi.four': ['#2f9dbb', '#0f4f6c'], 'opi.memory': ['#e0a53a', '#7a4a12'], 'opi.chess': ['#8f9bb3', '#333d52'], 'opi.race': ['#e5533d', '#7a1c12'], 'opi.stocks': ['#3aa876', '#0e4a33'], 'opi.window': ['#7c8aa5', '#2f3a50'], 'local.sendtotv': ['#2563eb', '#1e3a8a']
  };
  function icon(id) {
    var c = COLOURS[id] || ['#5d6b82', '#232c3c'], g = window.GHS && GHS.GLYPHS[id], a = room.apps().filter(function (x) { return x.id === id; })[0];
    var letter = String(a ? a.label : '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 1).toUpperCase();
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="216" height="216" viewBox="0 0 216 216"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="'
      + c[0] + '"/><stop offset="1" stop-color="' + c[1] + '"/></linearGradient></defs><rect width="216" height="216" fill="url(#g)"/>'
      + (g ? '<g transform="translate(54 54) scale(4.5)" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + g + '</g>'
        : '<text x="108" y="142" text-anchor="middle" font-family="Arial" font-weight="bold" font-size="96" fill="#fff">' + letter + '</text>') + '</svg>');
  }

  window.GH = {
    drives: function () { return !!room.mayDrive(); },
    apps: function () {
      var list = room.apps();
      if (!room.mayDrive()) return JSON.stringify(theirs.apps || list);
      var hide = String(store['apps.hide'] || '').split(',');
      return JSON.stringify(list.filter(function (a) { return hide.indexOf(a.id) < 0; }));
    },
    allApps: function () { return room.apps(); },
    icon: icon,
    launch: function (id) { return room.launch(id); },
    settings: function () { room.ask({ do: 'settings' }); return true; },
    status: function () { return JSON.stringify({ sleepAt: room.sleepAt() || '' }); },
    fetch: function (id, url, body, maxAge) {
      ask(url, body || '', maxAge || 0).then(function (t) { window.GH_done(id, true, t); }, function (e) { window.GH_done(id, false, String(e)); });
    },
    prefs: function () { return JSON.stringify(mix(FIRST, store, room.mayDrive() ? {} : theirs.prefs || {})); },
    setPref: function (k, v) {
      if (!room.mayDrive()) return;
      store[k] = v;
      try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* storage is off: it lasts this visit */ }
    },
    guardOn: function () { return true; },
    sleep: function () { room.ask({ do: 'close' }); return true; },
    sleepTimer: function (m) { room.ask({ do: 'sleep', minutes: m }); return ''; },
    openStremio: function (t, id) { room.ask({ do: 'stremio', type: t, id: id }); return true; },
    openStremioVideo: function (t, id) { room.ask({ do: 'stremio', type: t, id: id }); return true; },
    searchIn: function (where, q) { room.ask({ do: 'search', where: where, text: String(q || '').slice(0, 200) }); return true; },
    nowPlaying: function () { var n = room.nowPlaying(); return JSON.stringify(n ? { access: true, title: n.title, artist: n.artist, app: n.app, duration: n.duration, position: n.position, playing: n.playing } : { access: true }); },
    media: function (a) { if (a) room.ask({ do: 'media', action: a }); },
    speak: function (t) {
      if (!window.speechSynthesis) return false;
      var u = new SpeechSynthesisUtterance(t);
      u.onstart = function () { window.UI.voice('start'); };
      u.onend = function () { window.UI.voice('done'); };
      speechSynthesis.speak(u);
      return true;
    },
    stopSpeaking: function () { if (window.speechSynthesis) speechSynthesis.cancel(); },
    phone: function () { return '{}'; },
    qr: function () { return ''; },
    jarvisLog: function () {}, takeHeard: function () { return ''; }, takeDream: function () { return false; }, leaveDream: function () {}, showMe: function () {},
    wifiStatus: function () { return '{"connected":true}'; }, remote: function () {}, panel: function () { return false; }, playing: function () { return false; }, installed: function () { return '[]'; }
  };
})();
