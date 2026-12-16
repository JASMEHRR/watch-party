// OnePieceIt Camera FX: the effect runner. It lives in the extension's own space on the call page, so the page's
// rules on outside scripts do not apply to it. page.js hands it the camera through a hidden video element; it hands
// back the picture with effects drawn in through another one.
import { HandFigure } from '../../src/handfigure';
import { COMBO, fxTier, HandWatch, preloadFx, setFxQuality, Teleporter, useVisionFiles, type FxId } from '../../src/fx';
import { allowed, load, onChange, proOn, save, type ExtSettings, DEFAULTS } from './settings';

type Factory = unknown;
const g = self as unknown as { ModuleFactory?: Factory };
// vendor/vision_wasm_internal.js runs just before this file and leaves the model runtime here. Making a model
// clears it, so it is put back before each one.
const factory = g.ModuleFactory;
const url = (p: string): string => chrome.runtime.getURL(p);
useVisionFiles({
  fileset: async () => ({ wasmLoaderPath: '', wasmBinaryPath: url('vendor/vision_wasm_internal.wasm') }),
  segmenter: url('vendor/selfie_segmenter.tflite'),
  gesture: url('vendor/gesture_recognizer.task'),
  before: () => {
    g.ModuleFactory = factory;
  },
});

interface Session {
  id: string;
  fx: Teleporter;
  out: HTMLVideoElement;
  hands: HandWatch | null;
}
const sessions = new Map<string, Session>();
let settings: ExtSettings = DEFAULTS;
let busy = false;
const root = document.documentElement;

function report(): void {
  const s = [...sessions.values()].pop();
  root.dataset.opiFxState = !s ? 'none' : busy ? 'busy' : s.fx.gone ? 'gone' : 'here';
  root.dataset.opiFxTier = fxTier();
  root.dataset.opiFxHands = [...sessions.values()].some((x) => x.hands) ? 'on' : 'off';
}

function apply(s: ExtSettings): void {
  settings = s;
  root.dataset.opiFx = s.on ? 'on' : 'off';
  setFxQuality(s.quality);
  const trail = s.trail && proOn(s);
  const figure = s.figure && proOn(s);
  for (const x of sessions.values()) {
    if (x.fx.trailStyle !== s.trailStyle) {
      x.fx.trailStyle = s.trailStyle;
      x.fx.resetTrail();
    }
    x.fx.trail = trail;
    if (figure && !x.fx.figure) x.fx.figure = new HandFigure();
    if (!figure) x.fx.figure = null;
    if (x.hands) {
      if (s.hand || figure) {
        x.hands.sign = s.hand;
        x.hands.onHands = figure ? figureHands(x) : null;
      } else {
        x.hands.stop();
        x.hands = null;
      }
    } else if (s.hand || figure) void watchHands(x);
  }
  report();
}

async function toggle(pick?: FxId): Promise<void> {
  const s = [...sessions.values()].pop();
  if (!s || busy) return;
  busy = true;
  report();
  try {
    if (s.fx.gone) await s.fx.appear();
    else await s.fx.vanish(allowed(settings, pick ?? settings.effect));
  } finally {
    busy = false;
    report();
  }
}

const figureHands = (s: Session) => (hands: Array<Array<{ x: number; y: number }>>, aspect: number): void =>
  s.fx.figure?.hands(hands, aspect, performance.now());

async function watchHands(s: Session): Promise<void> {
  const figure = settings.figure && proOn(settings);
  if ((!settings.hand && !figure) || s.hands) return;
  try {
    const w = await HandWatch.create(s.fx.source, settings.hand, (seen) => {
      if (s.fx.gone) void toggle();
      else void toggle(settings.hand === 'Combo' ? COMBO[seen as keyof typeof COMBO] : undefined);
    });
    if (!sessions.has(s.id) || (!settings.hand && !s.fx.figure)) w.stop();
    else {
      s.hands = w;
      w.sign = settings.hand;
      w.onHands = s.fx.figure ? figureHands(s) : null;
    }
    report();
  } catch (err) {
    console.warn('OnePieceIt Camera FX: hand signs could not start', err);
  }
}

function end(id: string): void {
  const s = sessions.get(id);
  if (!s) return;
  sessions.delete(id);
  s.hands?.stop();
  s.fx.stop();
  s.out.srcObject = null;
  s.out.remove();
  report();
}

const reply = (id: string, ok: boolean): void => {
  document.dispatchEvent(new CustomEvent('opi-fx-ready', { detail: JSON.stringify({ id, ok }) }));
};

document.addEventListener('opi-fx-camera', (e) => {
  const id = (e as CustomEvent<unknown>).detail;
  if (typeof id !== 'string' || !/^[a-z0-9]{4,20}$/.test(id)) return;
  void (async () => {
    const input = document.getElementById(`opi-fx-in-${id}`) as HTMLVideoElement | null;
    const cam = (input?.srcObject as MediaStream | null)?.getVideoTracks()[0];
    if (!cam || !settings.on) return reply(id, false);
    try {
      const fx = await Teleporter.create(cam);
      fx.passthrough = true;
      fx.trailStyle = settings.trailStyle;
      fx.trail = settings.trail && proOn(settings);
      if (settings.figure && proOn(settings)) fx.figure = new HandFigure();
      const out = document.createElement('video');
      out.id = `opi-fx-out-${id}`;
      out.muted = true;
      out.style.cssText = 'position:fixed;left:-10px;top:-10px;width:2px;height:2px;opacity:0;pointer-events:none';
      out.srcObject = new MediaStream([fx.output]);
      (document.body || root).append(out);
      const s: Session = { id, fx, out, hands: null };
      sessions.set(id, s);
      void watchHands(s);
      reply(id, true);
      report();
    } catch (err) {
      console.warn('OnePieceIt Camera FX: effects could not start, the plain camera is used', err);
      reply(id, false);
    }
  })();
});

document.addEventListener('opi-fx-stop', (e) => {
  const id = (e as CustomEvent<unknown>).detail;
  if (typeof id === 'string') end(id);
});

// A camera unplugged or stopped elsewhere ends its session too.
setInterval(() => {
  for (const s of sessions.values()) if (s.fx.source.readyState === 'ended') end(s.id);
}, 2000);

chrome.runtime.onMessage.addListener((msg: unknown, _sender, send) => {
  const m = msg as { type?: string };
  if (m?.type === 'toggle') void toggle();
  // Afterimage on or off (Pro). Saving it reaches every camera through apply(), which also starts the loop over.
  if (m?.type === 'afterimage' && proOn(settings)) void save({ ...settings, trail: !settings.trail });
  if (m?.type === 'figure' && proOn(settings)) void save({ ...settings, figure: !settings.figure });
  if (m?.type === 'state')
    send({ cameras: sessions.size, gone: [...sessions.values()].some((s) => s.fx.gone), trail: [...sessions.values()].some((s) => s.fx.trail), figure: [...sessions.values()].some((s) => !!s.fx.figure), tier: fxTier() });
});

// Read the saved settings; apply() marks the page on or off, which page.js checks when the camera opens.
void load().then((s) => {
  apply(s);
  if (s.on) void preloadFx().catch((err) => console.warn('OnePieceIt Camera FX: model failed to load', err));
});
onChange(apply);
report();
