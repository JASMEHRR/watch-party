/* OnePieceIt: what Glass Home gets on top when it runs in a room. The mouse and touch work it (a Fire TV has neither), the
   Command Center holds the room's own switches, and everyone else's copy follows whoever has the remote. */
(function () {
  'use strict';
  var G = window.GHS, R = window.ROOM, $ = function (id) { return document.getElementById(id); };
  var S = G.S, H = G.H, C = G.C, F = G.F, T = G.T, E = G.E, A = G.A, J = G.J, I = G.I, esc = G.esc, ico = G.ico, stage = $('stage');
  var drives = function () { return !!R.mayDrive(); };
  document.body.classList.toggle('calm', !!R.calm());

  // ---- the room's apps have line icons too --------------------------------------------------------
  var LINES = {
    'opi.films': '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 7.5h4M3 12h18M3 16.5h4M17 7.5h4M17 16.5h4"/>',
    'opi.file': '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
    'opi.music': '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="2.6"/><path d="M6 12a6 6 0 0 1 6-6"/><path d="M18 12a6 6 0 0 1-6 6"/>',
    'opi.pool': '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="10" r="4.6"/><circle cx="12" cy="8.9" r="1.1"/><circle cx="12" cy="11.4" r="1.4"/>',
    'opi.four': '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="2"/><circle cx="16" cy="8" r="2"/><circle cx="8" cy="16" r="2"/><circle cx="16" cy="16" r="2"/>',
    'opi.memory': '<rect x="3" y="5" width="8" height="14" rx="2"/><rect x="13" y="5" width="8" height="14" rx="2"/><circle cx="17" cy="12" r="1.8"/>',
    'opi.chess': '<circle cx="12" cy="6.5" r="3.2"/><path d="M8.5 10.5h7M10 10.5c0 4-1 6-3 8h10c-2-2-3-4-3-8M6 21h12"/>',
    'opi.race': '<path d="M5 21V4M5 4h14l-3 4.5L19 13H5"/>',
    'opi.stocks': '<path d="M3 20h18M4 15l5-5 4 3 7-8M15 5h5v5"/>',
    'opi.pinch': '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.6"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4"/>',
    'opi.window': '<rect x="2.5" y="4" width="19" height="16" rx="2"/><path d="M2.5 8.5h19"/><path d="M6 6.3h.01M8.6 6.3h.01"/>'
  };
  for (var id in LINES) G.GLYPHS[id] = LINES[id];
  var MORE = {
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    game: '<path d="M6 12h4M8 10v4M15 13h.01M18 11h.01"/><rect x="2" y="6" width="20" height="12" rx="5"/>'
  };

  // ---- For You: what works without an account -----------------------------------------------------
  G.CATS.splice(0, 2); // Continue watching and AniList need his own logins
  Array.prototype.forEach.call(document.querySelectorAll('#fyCats b[data-c="continue"], #fyCats b[data-c="anilist"]'), function (b) { b.remove(); });
  if (G.CATS.indexOf(F.cat) < 0) { F.cat = G.CATS[0]; F.genres = G.catGenres(F.cat); F.g = 0; }

  // ---- Command Center -----------------------------------------------------------------------------
  var tile = function (t, s, i, a) { return { t: t, s: s, i: i, a: a }; };
  var ask = function (what, extra) { var o = extra || {}; o.do = what; R.ask(o); };
  var defs = C.defs;
  C.defs = function () {
    var was = defs(), timer = was[5], dream = was[6], n = R.crew();
    return [
      tile('Invite', n + ' aboard', ico(MORE.link, 44, '#2f8bff'), function () { ask('invite'); G.toast('The invite link is copied'); }),
      tile('Share', 'A window or tab', ico(LINES['opi.window'], 44, '#2dd4bf'), function () { ask('share'); }),
      tile('Music', 'Earthrise', ico(LINES['opi.music'], 44, '#34d399'), function () { ask('music'); }),
      tile('Games', 'Pool, Pinch Shot', ico(MORE.game, 44, '#fb923c'), function () { ask('games'); }),
      tile('Send to TV', 'A real one', ico(I.cast, 44), function () { ask('send'); }),
      timer, dream,
      tile('Turn off', 'Close TV home', ico(I.power, 44, '#ef4444'), function () { ask('close'); })
    ];
  };
  C.squares[1] = { label: 'Apps', i: ico(I.grid, 46), a: function () { G.go('home'); H.first(); } };
  C.squares[2].label = 'Room settings';

  // ---- Home settings ------------------------------------------------------------------------------
  T.sections = T.sections.filter(function (s) { return s.name !== 'Accounts'; });
  T.sections.forEach(function (s) {
    var rows = s.rows;
    if (s.name === 'Screensaver') s.rows = function () {
      return rows().filter(function (r) { return !/Turn the TV off/.test(r.b || '') && !/deadline|episode|continue/i.test(r.b || ''); });
    };
    if (s.name === 'Jarvis') s.rows = function () {
      return rows().slice(0, 2).concat([{ lbl: 'TRY' }, { b: 'Open YouTube', s: 'Any app by name' }, { b: 'Find Naruto on Stremio', s: 'Or search YouTube' }, { b: 'What is the weather', s: 'Also the time and the next race' }]);
    };
    if (s.name === 'Apps') s.rows = function () {
      var hide = G.pref('apps.hide', '').split(',').filter(Boolean);
      return [{ lbl: 'ON THE DOCK' }].concat(GH.allApps().slice(0, 14).map(function (a) {
        var off = hide.indexOf(a.id) >= 0;
        return { b: a.label, val: off ? 'Hidden' : 'Shown', a: function () { G.setPref('apps.hide', (off ? hide.filter(function (x) { return x !== a.id; }) : hide.concat(a.id)).join(',')); H.build(); T.render(); } };
      }));
    };
    if (s.name === 'About') s.rows = function () {
      return [{ lbl: 'GLASS HOME' }, { b: 'Made by JasMehr', s: 'His Fire TV home screen, running here in the room' }, { b: 'Follows', s: 'tvOS Launcher (Apache-2.0): layout and scenes. halo-tv (MIT): For You' },
        { b: 'Photos', s: 'Formula 1 by Takayuki Suzuki, CC BY-SA 2.0' }, { b: 'Data', s: 'Open-Meteo, geojs.io, Jolpica F1, Stremio catalogues' }];
    };
  });

  // ---- Jarvis: typed, or spoken where the browser can listen ----------------------------------------
  $('jLink').innerHTML = '<form id="jForm"><input id="jSay" autocomplete="off" maxlength="200" placeholder="Ask Jarvis: open YouTube" aria-label="Ask Jarvis"><button type="button" id="jMic" aria-label="Speak">' + ico(I.mic, 30) + '</button></form>';
  var enter = J.enter;
  J.enter = function (text) {
    var form = $('jForm'); // the original writes its phone link here
    enter.call(J, text);
    if (!$('jForm')) { $('jLink').textContent = ''; $('jLink').appendChild(form); }
    if (drives() && innerWidth > 700) setTimeout(function () { $('jSay').focus({ preventScroll: true }); }, 60);
  };
  // the two parts J.enter fills in, kept out of sight
  $('jLink').insertAdjacentHTML('beforeend', '<div hidden><img id="jQr" alt=""><span id="jLinkText"></span></div>');
  $('jForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var t = $('jSay').value.trim();
    if (!t || !drives()) return;
    $('jSay').value = '';
    J.hear(t);
  });
  $('jForm').addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.preventDefault(); $('jSay').blur(); G.key('back'); }
    e.stopPropagation(); // typing is not the remote
  });
  var Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Speech) $('jMic').remove();
  else $('jMic').addEventListener('click', function () {
    if (!drives()) return;
    var ear = new Speech();
    ear.lang = navigator.language || 'en-IN';
    ear.interimResults = false;
    $('jMic').classList.add('on');
    ear.onresult = function (e) { J.hear(e.results[0][0].transcript); };
    ear.onerror = function () { G.toast('Could not hear you. Type it instead.'); };
    ear.onend = function () { $('jMic').classList.remove('on'); };
    try { ear.start(); } catch (err) { $('jMic').classList.remove('on'); }
  });

  // ---- who has the remote, and a way back for a mouse ----------------------------------------------
  stage.insertAdjacentHTML('beforeend', '<button type="button" id="roomBack" aria-label="Back"><svg aria-hidden="true" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg></button><p id="roomWho"></p>');
  $('roomBack').addEventListener('click', function () { if (mine()) G.key('back'); });
  document.body.insertAdjacentHTML('beforeend', '<div id="pad" hidden><p id="padAt"></p><div class="ring"><button data-k="up" aria-label="Up"></button><button data-k="left" aria-label="Left"></button><button data-k="ok" aria-label="OK">OK</button><button data-k="right" aria-label="Right"></button><button data-k="down" aria-label="Down"></button></div><div class="side"><button data-k="back">Back</button><button data-k="menu">Menu</button></div></div>');
  $('pad').addEventListener('click', function (e) { var k = e.target.closest('button'); if (k) G.key(k.dataset.k); });

  function mine() {
    if (drives()) return true;
    R.say(R.driver() + ' has the remote for this screen.');
    return false;
  }

  // ---- the mouse and touch: pointing chooses, pressing opens -----------------------------------------
  var at = function (list, el) { return Array.prototype.indexOf.call(list, el); };
  /** What the pointer is on: a function that chooses it (true when that changed something), and whether a press opens it. */
  function under(e) {
    var t = e.target.closest ? e.target : null, top = G.top(), el;
    if (!t) return null;
    if (top === 'home') {
      if (t.closest('#ccBtn')) return { pick: function () { if (H.area === 'cc') return; H.area = 'cc'; H.paint(); }, ok: true };
      el = t.closest('#dockTrack > *');
      if (!el) return null;
      var i = at($('dockTrack').children, el);
      if (!H.items[i] || H.items[i].kind === 'sep') return null;
      return { pick: function () { if (H.area === 'dock' && H.idx === i) return; H.area = 'dock'; H.idx = i; H.paint(); }, ok: true };
    }
    if (top === 'command') {
      el = t.closest('.pill, .sqb');
      if (!el) return null;
      var n = el.classList.contains('pill') ? at($('ccGrid').children, el) : 8 + at($('ccSq').children, el);
      return { pick: function () { if (C.idx !== n) { C.idx = n; C.paint(); } }, ok: true };
    }
    if (top === 'settings') {
      if ((el = t.closest('.ni'))) { var s = at($('setNav').children, el); return { press: function () { T.sec = s; T.area = 'nav'; T.idx = 0; T.render(); } }; }
      if ((el = t.closest('.opt'))) { var o = at($('setPane').querySelectorAll('.opt'), el); return { press: function () { T.area = 'pane'; T.idx = o; T.render(); G.key('ok'); } }; }
      return null;
    }
    if (top === 'foryou') {
      if ((el = t.closest('#fyCats b'))) return { press: function () { F.area = 'cats'; F.setCat(el.getAttribute('data-c')); F.paint(); } };
      if (t.closest('#fyWant')) return { pick: function () { if (F.area !== 'want') { F.area = 'want'; F.paint(); } }, ok: true };
      if (t.closest('#fyPlay, #fyPoster')) return { pick: function () { if (F.area !== 'play') { F.area = 'play'; F.paint(); } }, ok: true };
      if ((el = t.closest('#fyWheel .g'))) return { press: function () { var y = el.offsetTop; F.area = 'wheel'; if (y < 200) F.turn(-1); else if (y > 320) F.turn(1); F.paint(); } };
      if ((el = t.closest('#fyRow img'))) {
        var m = at($('fyRow').children, el), here = F.area === 'row' && F.idx === m;
        return { press: function () { if (here) G.key('ok'); else { F.area = 'row'; F.idx = m; F.paint(); } } };
      }
      return null;
    }
    if (top === 'ambient') {
      if (t.closest('#ambJarvis')) return { press: function () { G.go('jarvis'); } };
      if ((el = t.closest('.chip'))) { var c = at($('chips').children, el); return { press: function () { if (A.idx === c) G.key('ok'); else { A.idx = c; A.paint(); } } }; }
      return { press: function () { G.key('back'); } };
    }
    if (top === 'expanded') return t.closest('#expPanel') ? null : { press: function () { G.key('back'); } };
    return null;
  }
  stage.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse' || !drives()) return;
    var u = under(e);
    if (u && u.pick) u.pick();
    document.body.style.cursor = u ? 'pointer' : '';
  });
  stage.addEventListener('click', function (e) {
    if (e.target.closest('#roomBack, #jForm')) return;
    var u = under(e);
    if (!u || !mine()) return;
    G.resetIdle();
    if (u.press) u.press();
    else { u.pick(); G.key('ok'); }
  });
  var wheelAt = 0;
  stage.addEventListener('wheel', function (e) {
    var top = G.top(), now = performance.now(), d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (top === 'settings' && e.target.closest('#setPane')) return; // that one scrolls
    e.preventDefault();
    if (!drives() || Math.abs(d) < 4 || now - wheelAt < 90) return;
    wheelAt = now;
    if (top === 'home') { H.area = 'dock'; G.key(d > 0 ? 'right' : 'left'); }
    if (top === 'foryou') {
      if (e.target.closest('#fyWheel')) F.turn(d > 0 ? 1 : -1);
      else if (F.items.length) { F.area = 'row'; F.idx = Math.max(0, Math.min(F.items.length - 1, F.idx + (d > 0 ? 1 : -1))); F.paint(); }
    }
  }, { passive: false });
  // The phone button of the original opened a page for his own phone. Here the remote stops at the Command Center button.
  var homeKey = H.key;
  H.key = function (k) {
    homeKey.call(H, k);
    if (H.area === 'phone') { H.area = 'cc'; H.paint(); }
  };

  // ---- everyone else's copy ---------------------------------------------------------------------------
  // Whoever has the remote sends where they are; the others go there. Each value is checked before it is used.
  var BASES = { home: 1, ambient: 1, foryou: 1 }, OVER = { expanded: 1, jarvis: 1, command: 1, settings: 1 }, CHIPS = { weather: 1, music: 1 };
  function snap() {
    return {
      b: G.base(), o: G.overlays(), h: [H.idx, H.area], f: [F.cat, F.g, F.idx, F.area], c: C.idx, t: [T.sec, T.area, T.idx], a: A.idx, e: E.k || '',
      p: { scene: shownScene(), icons: G.pref('icons', 'nothing'), 'f1.photo': G.pref('f1.photo', '0') },
      j: [$('jWords').textContent.slice(0, 300), $('jState').textContent.toLowerCase()],
      x: G.live.apps.map(function (a) { return [a.id, a.label]; })
    };
  }
  function shownScene() { var m = /scene-(\w+)\.jpg/.exec($('homeBg').src); return m ? m[1] : 'night'; }
  var num = function (v, max) { return typeof v === 'number' && v >= -1 && v <= max ? Math.floor(v) : 0; };
  var one = function (v, of, d) { return of.indexOf(v) >= 0 ? v : d; };
  var seen = '', appsWere = '', iconsWere = '', photoWas = '';
  function follow(m) {
    if (!m || typeof m !== 'object' || !BASES[m.b] || !Array.isArray(m.o)) return;
    var p = m.p || {}, prefs = { scene: one(p.scene, ['night', 'dawn', 'golden', 'fog'], 'night'), icons: one(p.icons, ['nothing', 'colour'], 'nothing'), 'f1.photo': String(num(+p['f1.photo'], 3)) };
    var apps = (Array.isArray(m.x) ? m.x : []).slice(0, 24).filter(function (a) { return Array.isArray(a) && typeof a[0] === 'string' && typeof a[1] === 'string'; })
      .map(function (a) { return { id: a[0].slice(0, 60), label: a[1].slice(0, 30) }; });
    ROOM_THEIRS({ prefs: prefs, apps: apps });
    G.reload();
    G.applyScene();
    var sig = JSON.stringify(apps);
    if (sig !== appsWere || prefs.icons !== iconsWere) { appsWere = sig; iconsWere = prefs.icons; H.build(); }
    // which screens are open
    var want = [m.b].concat(m.o.filter(function (n) { return OVER[n]; }).slice(0, 4)), now = [G.base()].concat(G.overlays());
    var arg = CHIPS[m.e] ? m.e : 'weather';
    if (want.join() !== now.join()) {
      if (now.length === want.length + 1 && now.slice(0, -1).join() === want.join()) G.back();
      else {
        if (want.slice(0, now.length).join() !== now.join()) { G.go(want[0]); now = [want[0]]; }
        want.slice(now.length).forEach(function (n) { G.go(n, n === 'expanded' ? arg : undefined); });
      }
    } else if (G.top() === 'expanded' && E.k !== arg) G.go('expanded', arg);
    if (m.b === 'ambient' && prefs['f1.photo'] !== photoWas) { photoWas = prefs['f1.photo']; G.photo(+photoWas); }
    // and what is chosen on them
    var h = Array.isArray(m.h) ? m.h : [], f = Array.isArray(m.f) ? m.f : [], t = Array.isArray(m.t) ? m.t : [], j = Array.isArray(m.j) ? m.j : [];
    H.idx = Math.max(0, num(h[0], H.items.length - 1)); H.area = one(h[1], ['dock', 'cc'], 'dock');
    if (G.top() === 'home') H.paint();
    if (G.base() === 'foryou') {
      var cat = one(f[0], G.CATS, F.cat), g = Math.max(0, num(f[1], G.catGenres(cat).length - 1));
      if (cat !== F.cat || g !== F.g) { F.cat = cat; F.genres = G.catGenres(cat); F.g = g; F.paint(); F.load(); }
      F.area = one(f[3], ['row', 'wheel', 'cats', 'play', 'want'], 'row');
      if (F.items.length && !F.loading) { F.idx = Math.max(0, num(f[2], F.items.length - 1)); F.paint(); }
    }
    if (G.top() === 'command') { C.idx = Math.max(0, num(m.c, 11)); C.paint(); }
    if (G.top() === 'settings') { T.sec = Math.max(0, num(t[0], T.sections.length - 1)); T.area = one(t[1], ['nav', 'pane'], 'nav'); T.idx = Math.max(0, num(t[2], 40)); T.render(); }
    if (G.top() === 'ambient') { A.idx = num(m.a, 8); A.paint(); }
    if (G.top() === 'jarvis') { if (typeof j[0] === 'string' && $('jWords').textContent !== j[0].slice(0, 300)) $('jWords').textContent = j[0].slice(0, 300); G.jState(one(j[1], ['listening', 'thinking', 'speaking'], 'listening')); }
  }
  var had = null, sentAt = 0;
  function sync() {
    var own = drives();
    if (own !== had) {
      had = own; seen = ''; appsWere = ''; iconsWere = '';
      document.body.classList.toggle('watching', !own);
      G.reload(); G.applyScene(); H.build();
    }
    $('roomWho').textContent = own ? '' : R.driver() + ' has the remote';
    document.body.dataset.screen = G.top();
    if (own) {
      var s = snap(), text = JSON.stringify(s), now = Date.now();
      if (text !== seen || now - sentAt > 4000) { seen = text; sentAt = now; R.send(s); } // again every few seconds, for anyone who just came in
      if (!$('pad').hidden) $('padAt').textContent = chosen();
    } else {
      var l = R.last(), sig = l ? JSON.stringify(l) : '';
      if (sig && (sig !== seen || F.wasLoading)) { seen = sig; follow(l); }
      F.wasLoading = G.base() === 'foryou' && F.loading;
    }
  }
  function chosen() {
    var top = G.top(), el;
    if (top === 'home') return H.area === 'cc' ? 'Command Center' : (H.items[H.idx] || {}).label || '';
    if (top === 'foryou') return F.area === 'row' || F.area === 'play' ? (F.items[F.idx] || {}).name || '' : F.area === 'want' ? 'Ask Jarvis' : F.area === 'cats' ? F.cat.charAt(0).toUpperCase() + F.cat.slice(1) : F.genres[F.g] || '';
    if (top === 'command') return C.idx < 8 ? (C.items[C.idx] || {}).t || '' : C.squares[C.idx - 8].label;
    if (top === 'settings') { el = document.querySelector('#setPane .opt.focus b, #setNav .ni.focus'); return el ? el.textContent : ''; }
    return top === 'jarvis' ? 'Jarvis' : '';
  }
  // Room under the picture (a phone held upright): a remote goes there.
  function pad() {
    var de = document.documentElement, high = Math.min(de.clientWidth / 1920, de.clientHeight / 1080) * 1080;
    var on = drives() && de.clientHeight - high > 190;
    $('pad').hidden = !on;
    $('pad').style.top = Math.round(high) + 'px';
    document.body.classList.toggle('has-pad', on);
  }
  addEventListener('resize', pad);
  pad();
  sync();
  setInterval(function () { sync(); }, 120);
  setInterval(pad, 1000);
  document.addEventListener('pointerdown', function () { window.focus(); });
  window.GHR = { snap: snap, chosen: chosen }; // for the tests
})();
