// OnePieceIt Camera: the desktop app's window. Runs the site's camera effects on your real camera, shows the result,
// and hands every frame to the OnePieceIt Camera driver (through main.cjs) for the call app to pick up.
import {
  COMBO,
  EFFECTS,
  FREE_FX,
  fxTier,
  HAND_SIGNS,
  HandWatch,
  isFxId,
  isFxQuality,
  isHandSign,
  isTrailStyle,
  setFxQuality,
  TRAIL_STYLES,
  Teleporter,
  useVisionFiles,
  type FxId,
  type FxQuality,
  type HandSign,
  type TrailStyle,
} from '../../src/fx';
import { FIGURE_SOUND_STYLES, FigureSound, isFigureSoundStyle, type FigureSoundStyle } from '../../src/figuresound';
import { HandFigure } from '../../src/handfigure';
import { CONTROL_TEXT, HandControl, type PointerDoor } from './handcontrol';
import { setupWorkspaces, type WorkspaceDoor } from './workspaces-ui';
import { HoldingWatch, type Holding } from './holding';
import { hashCode, normalizeCode } from '../../src/procode';

interface CameraState {
  installed: boolean;
  here: boolean;
  driverFound: boolean;
  /** True on a Mac: there is no driver there. */
  unsupported?: boolean;
  inUse: boolean;
}
interface Bridge {
  cameraState(): Promise<CameraState>;
  installCamera(): Promise<CameraState>;
  removeCamera(): Promise<CameraState>;
  openCamera(width: number, height: number): Promise<boolean>;
  sendFrame(frame: Uint8Array): void;
  platform?: string;
  obsState(): Promise<{ installed: boolean; running: boolean }>;
  obsStart(): Promise<string>;
  proList(): Promise<{ codes?: Array<{ h: string; days?: number; until?: string }> }>;
  onShortcut(fn: (action: string) => void): void;
  workspaces: WorkspaceDoor;
  onBridgeCall(fn: (cmd: string, args: Record<string, unknown>) => Promise<unknown>): void;
  openLink(url: string): Promise<unknown>;
  jarvis(cmd: string, args?: Record<string, unknown>): Promise<unknown>;
  pointer: PointerDoor & { state(): Promise<{ available: boolean; error: string | null; position: { x: number; y: number } | null; log: string[] }> };
}
const bridge = (window as unknown as { opiApp: Bridge }).opiApp;
const IS_MAC = bridge.platform === 'darwin';
if (IS_MAC) document.body.classList.add('mac');

// ---------- Models: packed with the app, so it works offline ----------
useVisionFiles({
  fileset: () =>
    Promise.all([
      import('@mediapipe/tasks-vision/vision_wasm_internal.js?url'),
      import('@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'),
    ]).then(([loader, binary]) => ({ wasmLoaderPath: loader.default, wasmBinaryPath: binary.default })),
  segmenter: new URL('models/selfie_segmenter.tflite', location.href).href,
  gesture: new URL('models/gesture_recognizer.task', location.href).href,
});

// ---------- Settings ----------
interface Settings {
  device: string;
  effect: FxId;
  hand: HandSign | null;
  trail: boolean;
  trailStyle: TrailStyle;
  figure: boolean;
  figureSound: boolean;
  soundStyle: FigureSoundStyle;
  quality: FxQuality;
  pro: { code: string; until: number | null } | null;
}
const KEY = 'opi-app';
const DAY = 86_400_000;
function loadSettings(): Settings {
  let r: Partial<Settings> = {};
  try {
    r = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
  } catch {
    r = {};
  }
  const pro = r.pro && typeof r.pro.code === 'string' && (r.pro.until === null || typeof r.pro.until === 'number') ? r.pro : null;
  return {
    device: typeof r.device === 'string' ? r.device : '',
    effect: isFxId(r.effect) ? r.effect : 'crows',
    hand: r.hand === null ? null : isHandSign(r.hand) ? r.hand : 'Combo',
    trail: r.trail === true,
    trailStyle: isTrailStyle(r.trailStyle) ? r.trailStyle : 'ghost',
    figure: r.figure === true,
    figureSound: r.figureSound !== false,
    soundStyle: isFigureSoundStyle(r.soundStyle) ? r.soundStyle : 'swoosh',
    quality: isFxQuality(r.quality) ? r.quality : 'auto',
    pro,
  };
}
let settings = loadSettings();
function save(patch: Partial<Settings>): void {
  settings = { ...settings, ...patch };
  localStorage.setItem(KEY, JSON.stringify(settings));
}
const proOn = (): boolean => !!settings.pro && (settings.pro.until === null || settings.pro.until > Date.now());
const allowedFx = (fx: FxId): FxId => (proOn() || FREE_FX.includes(fx) ? fx : 'crows');

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
};
const proNote = (text: string): void => {
  $('pro-note').textContent = text;
};
const errorText = (err: unknown): string => (err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(err));

// ---------- Camera and effects ----------
/** The size the call apps receive. Softcam needs both to be multiples of four. */
const OUT_W = 1280;
const OUT_H = 720;
const OWN_CAMERA = /onepieceit camera/i;

let source: MediaStream | null = null;
let fx: Teleporter | null = null;
let hands: HandWatch | null = null;
let busy = false;
let starting: Promise<void> | null = null;

async function listDevices(): Promise<MediaDeviceInfo[]> {
  const all = await navigator.mediaDevices.enumerateDevices();
  // Never feed the app its own camera: that would be a picture of a picture of a picture.
  return all.filter((d) => d.kind === 'videoinput' && !OWN_CAMERA.test(d.label));
}

async function renderDevices(): Promise<void> {
  const sel = $<HTMLSelectElement>('device');
  const list = await listDevices();
  sel.replaceChildren(...list.map((d, i) => new Option(d.label || `Camera ${i + 1}`, d.deviceId)));
  if (list.some((d) => d.deviceId === settings.device)) sel.value = settings.device;
}

function stopCamera(): void {
  hands?.stop();
  hands = null;
  fx?.stop();
  fx = null;
  source?.getTracks().forEach((t) => t.stop());
  source = null;
}

async function startCamera(): Promise<void> {
  stopCamera();
  const note = $('screen-note');
  note.textContent = 'Starting your camera...';
  try {
    // Ask once without a device to get permission and names, then pick a camera that is not this app's own.
    let devices = await listDevices();
    if (!devices.some((d) => d.label)) {
      const probe = await navigator.mediaDevices.getUserMedia({ video: true });
      probe.getTracks().forEach((t) => t.stop());
      devices = await listDevices();
    }
    if (!devices.length) throw new Error('no camera found. Plug one in and pick it above.');
    const id = devices.some((d) => d.deviceId === settings.device) ? settings.device : devices[0].deviceId;
    source = await navigator.mediaDevices.getUserMedia({
      video: { deviceId: { exact: id }, width: { ideal: OUT_W }, height: { ideal: OUT_H }, frameRate: { ideal: 30 } },
    });
    save({ device: id });
    await renderDevices();
    note.textContent = 'Loading the effects...';
    const track = source.getVideoTracks()[0];
    const t = await Teleporter.create(track);
    t.passthrough = true;
    fx = t;
    applyModes();
    ($<HTMLVideoElement>('preview')).srcObject = new MediaStream([t.output]);
    note.textContent = '';
    $<HTMLButtonElement>('vanish').disabled = false;
  } catch (err) {
    note.textContent = `Couldn't start the camera: ${errorText(err)}`;
    $<HTMLButtonElement>('vanish').disabled = true;
  }
}

function restartCamera(): Promise<void> {
  starting = (starting ?? Promise.resolve()).then(startCamera, startCamera);
  return starting;
}

/** Afterimage, the hand figure and the hand reader follow the settings. */
function applyModes(): void {
  const t = fx;
  if (!t) return;
  const trail = settings.trail && proOn();
  const figure = settings.figure && proOn();
  if (t.trailStyle !== settings.trailStyle) t.trailStyle = settings.trailStyle;
  if (t.trail !== trail) t.trail = trail;
  if (figure && !t.figure) t.figure = new HandFigure();
  if (!figure && t.figure) {
    t.figure = null;
    sound?.leave();
  }
  if (t.figure) t.figure.sound = settings.figureSound ? figureSound() : null;
  if (!settings.figureSound) sound?.leave();
  const want = !!settings.hand || figure || control.on || !!holding;
  if (!want && hands) {
    hands.stop();
    hands = null;
  }
  if (hands) {
    hands.sign = settings.hand;
    hands.onHands = figure || control.on || holding ? feedHands : null;
  } else if (want) void startHands(t);
}

/** The figure's sounds, made on first use (sound can only start after a click or key press). */
let sound: FigureSound | null = null;
function figureSound(): FigureSound | null {
  try {
    sound ??= new FigureSound(settings.soundStyle);
    sound.resume();
  } catch (err) {
    console.warn('figure sounds unavailable', err);
    sound = null;
  }
  return sound;
}

/** Every look's hand points go to the figure and to hand control, whichever is on. */
const feedHands = (h: Array<Array<{ x: number; y: number }>>, aspect: number): void => {
  const now = performance.now();
  fx?.figure?.hands(h, aspect, now);
  if (!testHands) control.hands(h, now);
  if (!testHands) holding?.setHands(h);
};

// ---------- What am I holding ----------
let holding: HoldingWatch | null = null;
let holdingStart: Promise<void> | null = null;
function showHolding(s: Holding): void {
  $('holding-state').textContent = holding ? holding.sentence() : 'Off';
  ($('holding-ask') as HTMLButtonElement).disabled = !s.held;
}
function setHolding(on: boolean): Promise<void> {
  $<HTMLInputElement>('holding').checked = on;
  if (!on) {
    holding?.stop();
    holding = null;
    holdingStart = null;
    $('holding-state').textContent = 'Off';
    ($('holding-ask') as HTMLButtonElement).disabled = true;
    applyModes();
    return Promise.resolve();
  }
  if (holding) return Promise.resolve();
  holdingStart ??= (async () => {
    $('holding-state').textContent = 'Loading the object finder (the first time it downloads about 7 MB)...';
    try {
      const w = await HoldingWatch.create(fx?.source ?? null, localStorage.getItem('opi-test') === 'holding-fake');
      if (!$<HTMLInputElement>('holding').checked) return w.stop();
      holding = w;
      w.onChange = showHolding;
      showHolding(w.state);
      applyModes();
    } catch (err) {
      $<HTMLInputElement>('holding').checked = false;
      $('holding-state').textContent = `Could not start the object finder: ${errorText(err)}`;
    } finally {
      holdingStart = null;
    }
  })();
  return holdingStart;
}
/** Set by tests: made-up hands drive hand control and the camera's own looks are ignored. */
let testHands = false;

let workspaceUi: ReturnType<typeof setupWorkspaces> | null = null;

// ---------- Hand control: move the computer's mouse with your hand ----------
const control = new HandControl(bridge.pointer);
control.onMode = (m) => {
  $('control-state').textContent = CONTROL_TEXT[m];
  $('control-state').dataset.mode = m;
};
// Tests drive hand control with made-up hands.
if (localStorage.getItem('opi-test')) {
  Object.assign(window, {
    opiControl: {
      hands: (h: Array<Array<{ x: number; y: number }>>) => {
        testHands = true;
        control.hands(h);
      },
      on: (v: boolean) => setControl(v),
      mode: () => control.mode,
    },
  });
}
control.onThumbsUp = () => {
  bridge.jarvis('show').then(
    () => ($('control-state').textContent = 'On. Opened JARVIS.'),
    (err: unknown) => ($('control-state').textContent = `On. ${errorText(err)}`),
  );
};

// ---------- What JARVIS can ask this app to do ----------
async function bridgeCall(cmd: string, args: Record<string, unknown>): Promise<unknown> {
  const text = (k: string): string => (typeof args[k] === 'string' ? (args[k] as string).trim().slice(0, 80) : '');
  const flag = (k: string): boolean | null => (args[k] === true ? true : args[k] === false ? false : null);
  switch (cmd) {
    case 'status':
      return {
        handControl: control.on,
        handMode: control.mode,
        vanished: !!fx?.gone,
        trail: settings.trail && proOn(),
        figure: settings.figure && proOn(),
        pro: proOn(),
        holding: holding?.state.held?.label ?? null,
        workspaces: (await bridge.workspaces.list()).list.map((w) => w.name),
      };
    case 'zoom-camera':
      return setZoom(args.on !== false);
    case 'holding': {
      if (!holding) {
        await setHolding(true);
        // Give it a few looks to settle on a name.
        await new Promise((r) => setTimeout(r, 2500));
      }
      return holding ? holding.sentence() : $('holding-state').textContent;
    }
    case 'workspace.open': {
      if (!workspaceUi) throw new Error('Workspaces are still loading.');
      if (!text('name')) throw new Error('Say which workspace.');
      return workspaceUi.openByName(text('name'));
    }
    case 'workspace.save': {
      if (!text('name')) throw new Error('Say a name for the workspace.');
      const ws = await bridge.workspaces.saveNow(text('name'), []);
      await workspaceUi?.refresh();
      return `Saved ${ws.name} with ${ws.items.length} ${ws.items.length === 1 ? 'item' : 'items'}.`;
    }
    case 'hand-control': {
      setControl(flag('on') ?? !control.on);
      return control.on ? 'Hand control is on.' : 'Hand control is off.';
    }
    case 'effect': {
      const which = text('effect');
      const on = flag('on');
      if (which === 'vanish') {
        if (on === null || on !== !!fx?.gone) await toggleVanish();
        return fx?.gone ? 'You have vanished from the camera.' : 'You are back on camera.';
      }
      if (which === 'trail' || which === 'figure') {
        const now = settings[which] && proOn();
        setPro(which, on ?? !now);
        const after = settings[which] && proOn();
        if ((on ?? !now) && !after) return `The ${which === 'trail' ? 'trail' : 'hand figure'} needs Pro in OnePieceIt Camera.`;
        return `The ${which === 'trail' ? 'trail' : 'hand figure'} is ${after ? 'on' : 'off'}.`;
      }
      throw new Error('Effect must be vanish, trail or figure.');
    }
    default:
      throw new Error(`Unknown command ${cmd}.`);
  }
}
bridge.onBridgeCall(bridgeCall);

function setControl(on: boolean): void {
  // Moving the mouse goes through Windows itself; a Mac keeps it off.
  if (IS_MAC) on = false;
  control.on = on;
  $<HTMLInputElement>('control').checked = on;
  applyModes();
}

async function startHands(t: Teleporter): Promise<void> {
  try {
    const w = await HandWatch.create(t.source, settings.hand, (seen) => {
      if (t.gone) void toggleVanish();
      else void toggleVanish(settings.hand === 'Combo' ? COMBO[seen as keyof typeof COMBO] : undefined);
    });
    if (fx !== t || hands) return w.stop();
    hands = w;
    applyModes();
  } catch (err) {
    $('hand-how').textContent = `Couldn't start the hand reader: ${errorText(err)}`;
  }
}

async function toggleVanish(pick?: FxId): Promise<void> {
  const t = fx;
  if (!t || busy) return;
  busy = true;
  const btn = $<HTMLButtonElement>('vanish');
  btn.disabled = true;
  try {
    if (t.gone) await t.appear();
    else await t.vanish(allowedFx(pick ?? settings.effect));
  } finally {
    busy = false;
    btn.disabled = false;
    btn.textContent = t.gone ? 'Come back' : 'Vanish';
  }
}

function setPro(key: 'trail' | 'figure', on: boolean): void {
  if (on && !proOn()) {
    proNote(`${key === 'trail' ? 'The trail' : 'The hand figure'} is part of Pro. Enter a code below.`);
    renderControls();
    return;
  }
  save({ [key]: on });
  applyModes();
  renderControls();
}

// ---------- Sending frames to the call ----------
const frameCanvas = document.createElement('canvas');
frameCanvas.width = OUT_W;
frameCanvas.height = OUT_H;
const frameCtx = frameCanvas.getContext('2d', { willReadFrequently: true });
const bgr = new Uint8Array(OUT_W * OUT_H * 3);
let cameraOpen = false;

/** Draws the picture to fill a 1280 x 720 frame, cropping the edges if the camera's shape differs. */
function fill(g: CanvasRenderingContext2D, src: HTMLCanvasElement): void {
  const scale = Math.max(OUT_W / src.width, OUT_H / src.height);
  const w = src.width * scale;
  const h = src.height * scale;
  g.drawImage(src, (OUT_W - w) / 2, (OUT_H - h) / 2, w, h);
}

function pump(): void {
  const t = fx;
  if (!t) return;
  const src = (t.output as MediaStreamTrack & { canvas?: HTMLCanvasElement }).canvas;
  if (!src || !src.width) return;
  if (outCtx && outWin && !outWin.closed) fill(outCtx, src);
  if (!cameraOpen || !frameCtx) return;
  fill(frameCtx, src);
  const px = frameCtx.getImageData(0, 0, OUT_W, OUT_H).data;
  for (let i = 0, j = 0; i < px.length; i += 4, j += 3) {
    bgr[j] = px[i + 2];
    bgr[j + 1] = px[i + 1];
    bgr[j + 2] = px[i];
  }
  bridge.sendFrame(bgr);
}
// ---------- The clean output window, for OBS ----------
// Windows' Smart App Control blocks the unsigned camera driver on some computers. Then OBS (signed) captures this
// window and offers it to Zoom as "OBS Virtual Camera".
let outWin: Window | null = null;
let outCtx: CanvasRenderingContext2D | null = null;
function openOutput(): boolean {
  if (outWin && !outWin.closed) return true;
  const w = window.open('about:blank', 'opi-output');
  if (!w) return false;
  const d = w.document;
  d.title = 'OnePieceIt Camera Output';
  d.body.style.cssText = 'margin:0;background:#000;overflow:hidden';
  const c = d.createElement('canvas');
  c.width = OUT_W;
  c.height = OUT_H;
  c.style.cssText = 'display:block;width:100vw;height:100vh;object-fit:contain';
  d.body.append(c);
  outWin = w;
  outCtx = c.getContext('2d');
  w.addEventListener('beforeunload', () => {
    outWin = null;
    outCtx = null;
    void showZoom();
  });
  return true;
}
async function showZoom(): Promise<void> {
  const s = await bridge.obsState().catch(() => ({ installed: false, running: false }));
  const on = !!outWin && !outWin.closed;
  $('zoom-state').textContent = !s.installed
    ? `OBS is not installed. Get it free from obsproject.com${IS_MAC ? ' (put it in Applications)' : ''}, then come back.`
    : on && s.running
      ? IS_MAC
        ? 'On. First time only: in OBS, double-click "OnePieceIt picture" and pick the window "OnePieceIt Camera Output". Then in Zoom pick "OBS Virtual Camera".'
        : 'On. In Zoom, pick "OBS Virtual Camera". Keep the OnePieceIt Camera Output window open; it can sit behind Zoom.'
      : on
        ? 'Starting OBS...'
        : 'Off';
  $('zoom-start').textContent = on ? 'Stop the Zoom camera' : 'Start the Zoom camera';
  ($('zoom-start') as HTMLButtonElement).disabled = !s.installed;
}
async function setZoom(on: boolean): Promise<string> {
  if (!on) {
    outWin?.close();
    outWin = null;
    outCtx = null;
    await showZoom();
    return 'Zoom camera off. OBS stays in the tray; quit it there if you like.';
  }
  if (!openOutput()) throw new Error('could not open the output window');
  const r = await bridge.obsStart();
  await showZoom();
  setTimeout(() => void showZoom(), 4000);
  return r === 'running' ? 'Zoom camera on (OBS was already open).' : 'Zoom camera on. In Zoom, pick OBS Virtual Camera.';
}
// A worker keeps time even when Windows hides this window behind the call.
const tick = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 33);'], { type: 'text/javascript' })));
tick.onmessage = pump;

async function renderCameraState(): Promise<void> {
  const dot = $('status-dot');
  const text = $('status-text');
  const install = $<HTMLButtonElement>('cam-install');
  let s: CameraState;
  try {
    s = await bridge.cameraState();
  } catch (err) {
    dot.className = 'dot bad';
    text.textContent = `Couldn't check the camera: ${errorText(err)}`;
    return;
  }
  $('cam-remove').hidden = !s.installed;
  if (s.unsupported) {
    dot.className = 'dot ok';
    text.textContent = 'Effects are running. To use them in Zoom, start the Zoom camera (through OBS) in the panel.';
    install.hidden = true;
    return;
  }
  if (!s.driverFound) {
    dot.className = 'dot bad';
    text.textContent = 'The camera driver is missing from this install. Reinstall OnePieceIt Camera.';
    install.hidden = true;
    return;
  }
  if (!s.here) {
    dot.className = 'dot warn';
    text.textContent = s.installed
      ? 'The OnePieceIt Camera points at an older copy of this app. Install it again to fix that.'
      : 'One step left: install the OnePieceIt Camera so Zoom, Meet and the rest can see it. Windows asks for your OK once.';
    install.hidden = false;
    install.textContent = s.installed ? 'Install it again' : 'Install the camera';
    return;
  }
  install.hidden = true;
  if (!cameraOpen) {
    try {
      cameraOpen = await bridge.openCamera(OUT_W, OUT_H);
    } catch (err) {
      dot.className = 'dot bad';
      text.textContent = `Couldn't start the OnePieceIt Camera: ${errorText(err)}`;
      return;
    }
  }
  dot.className = s.inUse ? 'dot ok' : 'dot warn';
  text.textContent = s.inUse
    ? 'A call app is using the OnePieceIt Camera now.'
    : 'Ready. Pick "OnePieceIt Camera" as the camera in your call app.';
}

// ---------- Controls ----------
function renderControls(): void {
  const pro = proOn();
  for (const b of $('grid').querySelectorAll<HTMLButtonElement>('button')) {
    const id = b.dataset.fx as FxId;
    b.classList.toggle('on', id === settings.effect);
    b.classList.toggle('locked', !pro && !FREE_FX.includes(id));
  }
  $<HTMLInputElement>('trail').checked = settings.trail && pro;
  $<HTMLInputElement>('figure').checked = settings.figure && pro;
  $<HTMLSelectElement>('trail-style').value = settings.trailStyle;
  $<HTMLInputElement>('figure-sound').checked = settings.figureSound;
  $<HTMLSelectElement>('sound-style').value = settings.soundStyle;
  $<HTMLSelectElement>('hand').value = settings.hand ?? 'none';
  $('hand-how').textContent = HAND_SIGNS.find((h) => h.id === settings.hand)?.how ?? 'Off. Use the button or the keys instead.';
  $<HTMLSelectElement>('quality').value = settings.quality;
  $('quality-note').textContent = `Now using ${fxTier() === 'medium' ? 'balanced' : fxTier()}.${settings.quality === 'auto' ? ' It goes lighter by itself if your computer struggles.' : ''}`;
  if (settings.pro && pro) {
    const when = settings.pro.until === null ? 'for good' : `until ${new Date(settings.pro.until).toLocaleDateString()}`;
    $('pro-state').textContent = `Pro is on ${when}. Every effect, the trail and the hand figure are unlocked.`;
  } else if (settings.pro) $('pro-state').textContent = 'Your Pro code has run out. Enter a new one to unlock everything again.';
}

async function unlock(raw: string): Promise<void> {
  const body = normalizeCode(raw);
  if (!body) return proNote('That does not look like a code. It looks like OPI-XXXX-XXXX-XXXX.');
  proNote('Checking...');
  try {
    const list = await bridge.proList();
    const h = await hashCode(body);
    const entry = list.codes?.find((c) => c.h === h);
    if (!entry) return proNote('That code is not valid. Check it and try again.');
    let until: number | null = null;
    if (entry.until && /^\d{4}-\d{2}-\d{2}$/.test(entry.until)) {
      const [y, m, d] = entry.until.split('-').map(Number);
      until = new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
    } else if (typeof entry.days === 'number' && entry.days > 0) until = Date.now() + entry.days * DAY;
    if (until !== null && until < Date.now()) return proNote('That code has run out.');
    save({ pro: { code: body, until } });
    proNote('Pro is on.');
    $<HTMLInputElement>('pro-code').value = '';
    applyModes();
    renderControls();
  } catch (err) {
    proNote(`Couldn't check the code: ${errorText(err)}. Are you online?`);
  }
}

function setup(): void {
  const grid = $('grid');
  for (const e of EFFECTS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = e.name;
    b.dataset.fx = e.id;
    b.addEventListener('click', () => {
      if (!proOn() && !FREE_FX.includes(e.id)) {
        proNote(`${e.name} is part of Pro. Enter a code below.`);
        return;
      }
      save({ effect: e.id });
      renderControls();
    });
    grid.append(b);
  }
  const hand = $<HTMLSelectElement>('hand');
  hand.add(new Option('Off', 'none'));
  for (const h of HAND_SIGNS) hand.add(new Option(h.name, h.id));
  hand.addEventListener('change', () => {
    save({ hand: isHandSign(hand.value) ? hand.value : null });
    applyModes();
    renderControls();
  });
  $('vanish').addEventListener('click', () => void toggleVanish());
  $<HTMLInputElement>('trail').addEventListener('change', (e) => setPro('trail', (e.target as HTMLInputElement).checked));
  $<HTMLInputElement>('figure').addEventListener('change', (e) => setPro('figure', (e.target as HTMLInputElement).checked));
  const style = $<HTMLSelectElement>('trail-style');
  for (const s of TRAIL_STYLES) style.add(new Option(s.name, s.id));
  style.addEventListener('change', () => {
    save({ trailStyle: isTrailStyle(style.value) ? style.value : 'ghost' });
    applyModes();
  });
  const soundStyle = $<HTMLSelectElement>('sound-style');
  for (const s of FIGURE_SOUND_STYLES) soundStyle.add(new Option(s.name, s.id));
  soundStyle.addEventListener('change', () => {
    save({ soundStyle: isFigureSoundStyle(soundStyle.value) ? soundStyle.value : 'swoosh' });
    if (!sound) return;
    sound.leave();
    sound.style = settings.soundStyle;
    if (fx?.figure && settings.figureSound) sound.appear();
  });
  $<HTMLInputElement>('figure-sound').addEventListener('change', (e) => {
    save({ figureSound: (e.target as HTMLInputElement).checked });
    applyModes();
  });
  const quality = $<HTMLSelectElement>('quality');
  setFxQuality(settings.quality);
  quality.addEventListener('change', () => {
    const q = isFxQuality(quality.value) ? quality.value : 'auto';
    save({ quality: q });
    setFxQuality(q);
    renderControls();
  });
  $<HTMLSelectElement>('device').addEventListener('change', (e) => {
    save({ device: (e.target as HTMLSelectElement).value });
    void restartCamera();
  });
  $('pro-form').addEventListener('submit', (e) => {
    e.preventDefault();
    void unlock($<HTMLInputElement>('pro-code').value);
  });
  $('cam-install').addEventListener('click', async () => {
    $('status-text').textContent = 'Waiting for your OK in the Windows prompt...';
    try {
      await bridge.installCamera();
    } catch (err) {
      $('status-text').textContent = `The camera was not installed: ${errorText(err)}`;
      return;
    }
    await renderCameraState();
  });
  $('cam-remove').addEventListener('click', async () => {
    try {
      cameraOpen = false;
      await bridge.removeCamera();
    } catch (err) {
      proNote(`The camera was not removed: ${errorText(err)}`);
    }
    await renderCameraState();
  });
  const act = (action: string): void => {
    if (action === 'vanish') void toggleVanish();
    if (action === 'afterimage') setPro('trail', !(settings.trail && proOn()));
    if (action === 'figure') setPro('figure', !(settings.figure && proOn()));
    if (action === 'hand-control') setControl(!control.on);
  };
  $<HTMLInputElement>('control').addEventListener('change', (e) => setControl((e.target as HTMLInputElement).checked));
  $<HTMLInputElement>('holding').addEventListener('change', (e) => void setHolding((e.target as HTMLInputElement).checked));
  $('zoom-start').addEventListener('click', () => {
    setZoom(!(outWin && !outWin.closed)).catch((err: unknown) => ($('zoom-state').textContent = errorText(err)));
  });
  void showZoom();
  if (localStorage.getItem('opi-test'))
    Object.assign(window, {
      opiZoom: {
        on: (v: boolean) => setZoom(v),
        open: () => !!outWin && !outWin.closed,
        pixel: () => {
          if (!outWin || outWin.closed) return null;
          const c = outWin.document.querySelector('canvas');
          const d = c?.getContext('2d')?.getImageData(640, 360, 1, 1).data;
          return d ? [d[0], d[1], d[2]] : null;
        },
      },
    });
  $('play').addEventListener('click', () => void bridge.openLink('https://onepieceit.vercel.app/play.html'));
  $('holding-ask').addEventListener('click', () => {
    const label = holding?.state.held?.label;
    if (!label) return;
    bridge.jarvis('say', { text: `I am holding ${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label} up to my camera. Tell me something useful about it.` }).then(
      () => ($('holding-state').textContent = 'Sent to JARVIS.'),
      (err: unknown) => ($('holding-state').textContent = errorText(err)),
    );
  });
  if (localStorage.getItem('opi-test'))
    Object.assign(window, {
      opiHolding: {
        on: (v: boolean) => setHolding(v),
        hands: (h: Array<Array<{ x: number; y: number }>>) => holding?.setHands(h),
        feed: (items: Parameters<HoldingWatch['feed']>[0]) => holding?.feed(items),
        sentence: () => holding?.sentence() ?? null,
      },
    });
  void bridge.pointer.state().then((s) => {
    if (s.available) return;
    $<HTMLInputElement>('control').disabled = true;
    $('control-state').textContent = `Not available on this computer: ${s.error ?? 'unknown reason'}`;
  });
  bridge.onShortcut(act);
  workspaceUi = setupWorkspaces(bridge.workspaces);
  if (localStorage.getItem('opi-test')) Object.assign(window, { opiWorkspaces: workspaceUi });
  document.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement;
    if (target.closest('input, select, textarea, [contenteditable]')) return;
    if (e.key === 'g' || e.key === 'G') act('vanish');
    if (e.key === '2') act('afterimage');
    if (e.key === '3') act('figure');
  });
  navigator.mediaDevices.addEventListener('devicechange', () => void renderDevices());
  renderControls();
  setInterval(renderControls, 5000);
  setInterval(() => void renderCameraState(), 4000);
}

setup();
void renderCameraState();
void restartCamera();
