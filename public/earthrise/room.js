/* OnePieceIt: the room this page sits in gives Earthrise its song, its sound and its buttons (parent.opiEarthrise,
   src/visualizer.ts). Loaded before app.js; without a room, Earthrise runs as it does by itself. */
(function () {
  'use strict';
  var room = null;
  try { room = parent !== window ? parent.opiEarthrise || null : null; } catch (e) { room = null; }
  if (!room) return;
  window.EarthriseRoom = room;
  document.documentElement.classList.add('in-room');
  ['pointermove', 'pointerdown', 'keydown'].forEach(function (ev) { document.addEventListener(ev, function () { room.poke(); }, { passive: true }); });
})();
