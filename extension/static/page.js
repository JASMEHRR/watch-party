// OnePieceIt Camera FX: runs inside the call site's own page, before its scripts.
// It only swaps the camera: the effects run in the extension's separate space (content.js), which hands back
// a camera picture with the effects drawn in. Both sides meet through two hidden video elements on the page.
(() => {
  const md = navigator.mediaDevices;
  if (!md || !md.getUserMedia || md.__opiFx) return;
  Object.defineProperty(md, '__opiFx', { value: true });
  const real = md.getUserMedia.bind(md);
  const WAIT_MS = 15000;
  const hide = (el) => {
    el.muted = true;
    el.playsInline = true;
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:fixed;left:-10px;top:-10px;width:2px;height:2px;opacity:0;pointer-events:none';
  };
  const ask = (id) =>
    new Promise((resolve) => {
      const done = (ok) => {
        clearTimeout(timer);
        document.removeEventListener('opi-fx-ready', onReady);
        resolve(ok);
      };
      const onReady = (e) => {
        try {
          const m = JSON.parse(e.detail);
          if (m.id === id) done(!!m.ok);
        } catch {
          // Not ours.
        }
      };
      const timer = setTimeout(() => done(false), WAIT_MS);
      document.addEventListener('opi-fx-ready', onReady);
      document.dispatchEvent(new CustomEvent('opi-fx-camera', { detail: id }));
    });

  md.getUserMedia = async function getUserMedia(constraints) {
    const stream = await real(constraints);
    const cam = stream.getVideoTracks()[0];
    if (!constraints || !constraints.video || !cam || document.documentElement.dataset.opiFx !== 'on') return stream;
    const id = Math.random().toString(36).slice(2, 12);
    const input = document.createElement('video');
    hide(input);
    input.id = 'opi-fx-in-' + id;
    input.srcObject = new MediaStream([cam]);
    (document.body || document.documentElement).append(input);
    const ok = await ask(id);
    const outEl = document.getElementById('opi-fx-out-' + id);
    const out = ok && outEl && outEl.srcObject ? outEl.srcObject.getVideoTracks()[0] : null;
    if (!out) {
      input.remove();
      return stream;
    }
    // The call sees the effect picture as if it were the camera: same name, settings and controls.
    let live = 1;
    const release = () => {
      live -= 1;
      if (live > 0) return;
      cam.stop();
      input.remove();
      document.dispatchEvent(new CustomEvent('opi-fx-stop', { detail: id }));
    };
    const dress = (t) => {
      const stop = t.stop.bind(t);
      const clone = t.clone.bind(t);
      let stopped = false;
      Object.defineProperty(t, 'label', { get: () => cam.label, configurable: true });
      t.getSettings = () => {
        const own = MediaStreamTrack.prototype.getSettings.call(t);
        return { ...cam.getSettings(), width: own.width, height: own.height, frameRate: own.frameRate || 30 };
      };
      t.getCapabilities = () => cam.getCapabilities();
      t.getConstraints = () => cam.getConstraints();
      t.applyConstraints = (c) => cam.applyConstraints(c);
      t.stop = () => {
        stop();
        if (!stopped) {
          stopped = true;
          release();
        }
      };
      t.clone = () => {
        live += 1;
        return dress(clone());
      };
      return t;
    };
    dress(out);
    cam.addEventListener('ended', () => out.dispatchEvent(new Event('ended')));
    return new MediaStream([out, ...stream.getAudioTracks()]);
  };
})();
