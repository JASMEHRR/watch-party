/* OnePieceIt: "Your music" inside a room. One search over the Spotify of whoever runs the visualizer (through their
   browser, never with their login), free songs everyone hears, and YouTube when the site has it. Loaded before app.js,
   which calls it with the parts of Earthrise it uses. */
(function () {
  'use strict';
  window.EarthriseRoomMusic = function (E) {
    var ROOM = window.EarthriseRoom, S = null, sig = '', free = null, freeAt = 0, full = {}, up = null;
    var PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/></svg>';
    var whose = function (thing) { return S.mine ? 'Your ' + thing : S.who + "'s " + thing; };

    /** A song row with a + that puts it in Up next. */
    function withPlus(row, title, add) {
      var wrap = E.el('div', 'mrow'), b = E.el('button', 'madd');
      b.type = 'button'; b.innerHTML = PLUS; b.title = 'Add to Up next'; b.setAttribute('aria-label', 'Add ' + title + ' to Up next');
      b.addEventListener('click', add);
      if (row.parentNode) row.parentNode.replaceChild(wrap, row);
      wrap.appendChild(row); wrap.appendChild(b);
      return wrap;
    }
    function plus(row, x) {
      return withPlus(row, x.title, function () {
        E.api('/me/player/queue?uri=' + encodeURIComponent(x.uri), { method: 'POST' }).then(function (r) { E.toast(r.ok ? x.title + ' is in Up next' : r.why); });
      });
    }
    function freeRow(x) {
      return withPlus(E.item(x.title, x.artist, x.thumb, function () { ROOM.free(x.id, false); }), x.title, function () { ROOM.free(x.id, true); });
    }
    function button(text, run, cls) {
      var b = E.el('button', 'pbtn' + (cls ? ' ' + cls : ''), text); b.type = 'button'; b.addEventListener('click', run); return b;
    }
    /** A titled list that shows the first few, with a button for the rest. */
    function shelf(body, key, title, rows, few, note) {
      var sec = E.section(title);
      if (note) sec.root.insertBefore(E.el('p', 'small', note), sec.list);
      var n = full[key] ? rows.length : few;
      rows.slice(0, n).forEach(function (r) { sec.list.appendChild(r()); });
      if (rows.length > n) sec.list.appendChild(button('Show all ' + rows.length, function () { full[key] = true; E.render(); }, 'more'));
      body.appendChild(sec.root);
      return sec;
    }

    function upNext() {
      if (!up || !up.list.isConnected) return;
      up.list.innerHTML = '';
      E.songs().slice(0, 8).forEach(function (x, i) {
        up.list.appendChild(E.item(x.title, (i === 0 ? 'Now playing' + (x.artist ? ' · ' : '') : '') + x.artist, x.thumb, function () { E.pick(i); }));
      });
      if (!up.list.children.length) up.list.appendChild(E.el('p', 'small', 'Nothing is playing. Search, or pick a song below.'));
    }

    function home(body) {
      if (!S || !S.menu) { body.appendChild(E.el('p', 'lead', 'Only ' + ((S && S.who) || 'the captain') + ' controls the music right now.')); return; }
      up = E.section('Playing and up next'); body.appendChild(up.root); upNext();

      var acts = E.el('div', 'acts');
      if (S.add) acts.appendChild(button('Add a song file', function () { ROOM.music(); }));
      if (S.mayConnect) acts.appendChild(button('Connect Spotify', function () { ROOM.connect(); }));
      if (acts.children.length) body.appendChild(acts);

      if (S.spotify) {
        body.appendChild(E.el('p', 'small', 'Spotify plays on ' + (S.mine ? 'your' : S.who + "'s") + ' device. ' + (S.mine ? 'Share the Spotify tab with its sound' : S.who + ' has to share the Spotify tab with its sound') + ' for everyone to hear it.'));
        if (!S.library) body.appendChild(E.el('p', 'small', S.mine ? 'To show your playlists, liked and recent songs, press Disconnect Spotify at the top left and connect it again.' : S.who + ' has to connect Spotify again to show playlists. Search works.'));
        else ['playlists', 'liked', 'recent'].forEach(function (key) {
          var hold = E.el('div'), lib = E.LIB[key]; body.appendChild(hold);
          var wait = E.section(lib.title); wait.list.appendChild(E.el('p', 'small', 'Loading...')); hold.appendChild(wait.root);
          E.load(key).then(function (items) {
            hold.innerHTML = '';
            var sec = shelf(hold, key, lib.title, items.map(function (x, i) {
              return function () {
                if (key === 'playlists') return E.item(x.title, x.artist, x.thumb, function () { E.view({ kind: 'playlist', id: x.id, uri: x.uri, title: x.title }); });
                return plus(E.item(x.title, x.artist, x.thumb, function () { lib.pick(x, i, items); }), x);
              };
            }), 5);
            if (!items.length) sec.list.appendChild(E.el('p', 'small', 'Nothing here yet.'));
            if (key === 'liked' && items.length >= 50) sec.list.appendChild(button('All liked songs', function () { E.view({ kind: 'liked', title: lib.title }); }, 'more'));
          }).catch(function () { hold.innerHTML = ''; var bad = E.section(lib.title); bad.list.appendChild(E.el('p', 'small', 'Could not load this from Spotify.')); hold.appendChild(bad.root); });
        });
      }

      var spot = E.el('div'); body.appendChild(spot);
      var draw = function () {
        if (!spot.isConnected) return;
        spot.innerHTML = '';
        shelf(spot, 'free', 'Free music, everyone hears it', free.songs.map(function (x) { return function () { return freeRow(x); }; }), S.spotify ? 5 : 12,
          free.error || 'Songs artists put on Audius for anyone to play. Search finds more.');
      };
      if (free && Date.now() - freeAt < 600000) draw();
      else {
        var w = E.section('Free music, everyone hears it'); w.list.appendChild(E.el('p', 'small', 'Loading...')); spot.appendChild(w.root);
        ROOM.find('').then(function (r) { free = r; freeAt = r.error ? 0 : Date.now(); draw(); });
      }
    }

    function search(q) {
      full = {};
      return Promise.all([S && S.spotify ? E.searchSpotify(q).catch(function () { return null; }) : null, ROOM.find(q)])
        .then(function (r) { return { spotify: r[0], songs: r[1].songs, tube: r[1].tube, error: r[1].error }; });
    }
    function results(body, v) {
      if (!v.res) { body.appendChild(E.el('p', 'small', 'Searching...')); return; }
      var r = v.res, sp = r.spotify, any = false;
      var put = function (key, title, list, row, few, note) {
        if (!list || !list.length) return;
        any = true; shelf(body, 's-' + key, title, list.map(function (x) { return function () { return row(x); }; }), few, note);
      };
      if (sp) put('tracks', 'Songs on Spotify', sp.tracks, function (x) { return plus(E.item(x.title, x.artist, x.thumb, function () { E.playThen({ uris: [x.uri] }, x.title + ' · ' + x.artist); }), x); }, 6);
      put('free', 'Free songs, everyone hears them', r.songs, freeRow, sp ? 6 : 20);
      put('tube', 'YouTube, everyone hears it', r.tube, function (x) { return E.item(x.title, x.sub, x.thumb, function () { ROOM.tube(x.link); }); }, 6);
      if (sp) {
        put('artists', 'Artists', sp.artists, function (x) { return E.item(x.title, x.artist, x.thumb, function () { E.playThen({ context_uri: x.uri }, x.title); }); }, 4);
        put('albums', 'Albums', sp.albums, function (x) { return E.item(x.title, x.artist, x.thumb, function () { E.playThen({ context_uri: x.uri }, x.title); }); }, 4);
        put('lists', 'Playlists', sp.playlists, function (x) { return E.item(x.title, x.artist, x.thumb, function () { E.view({ kind: 'playlist', id: x.id, uri: x.uri, title: x.title }); }); }, 4);
      }
      if (!any) body.appendChild(E.el('p', 'small', r.error || 'Nothing found. Try other words.'));
    }

    /** Looked at a few times a second: only acts when who runs it, or what they allow, changed. */
    function sync(s) {
      S = s;
      var now = [s.menu, s.add, s.mine, s.who, s.spotify, s.library, s.mayConnect].join('|');
      if (now === sig) return;
      sig = now;
      E.LIB.playlists.title = whose('playlists'); E.LIB.liked.title = whose('liked songs'); E.LIB.recent.title = s.mine ? 'Recently played' : whose('recent songs');
      E.forget(); full = {};
      E.lists(s.spotify && s.library ? ['queue', 'playlists', 'liked', 'recent'] : ['queue']);
      if (!E.isOpen()) return;
      if (!s.menu) { E.close(); return; }
      if (E.inView() && E.inView().kind !== 'search' && !s.spotify) E.leaveView();
      if (!E.inView()) E.render();
    }
    /** The song wheel with nothing to show opens the menu instead. */
    function instead() {
      if (!S || !S.menu) return false;
      if (E.songs().length || (S.spotify && S.library)) return false;
      E.open('music');
      return true;
    }
    return { home: home, search: search, results: results, plus: plus, upNext: upNext, sync: sync, instead: instead };
  };
})();
