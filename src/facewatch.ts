// Watches your own camera for the sleep timer and the privacy guard. It all runs on this device:
// no picture and no reading leaves it. The face model (Google's MediaPipe face landmarker) loads
// only when one of the two is turned on.
import type { FaceLandmarker, FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import type { FaceReading } from './watchers';
import type { OffThread } from './fx';
import type { SeenFaces } from './visionworker';

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
/** Four looks a second is plenty for eyes and for someone walking in, and keeps the computer cool. */
const LOOK_EVERY_MS = 250;
/** MediaPipe's eye-blink score: above this, the eye counts as closed. */
const CLOSED_AT = 0.5;
/** A face at least this tall (share of the picture height) is someone in the room, not a far-off poster. */
const PERSON_MIN = 0.08;

const modelLoads = new Map<boolean, Promise<FaceLandmarker>>();

/** light: one face and no blink scores, for pages that only need where the mouth is. It starts much faster. */
async function createModel(light: boolean): Promise<FaceLandmarker> {
  const [{ FaceLandmarker }, loader, binary] = await Promise.all([
    import('@mediapipe/tasks-vision'),
    import('@mediapipe/tasks-vision/vision_wasm_internal.js?url'),
    import('@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'),
  ]);
  const fileset = { wasmLoaderPath: loader.default, wasmBinaryPath: binary.default };
  const options = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO' as const,
    numFaces: light ? 1 : 3,
    outputFaceBlendshapes: !light,
  });
  try {
    return await FaceLandmarker.createFromOptions(fileset, options('GPU'));
  } catch {
    // No usable graphics card in the browser: the processor is slower but fine at four looks a second.
    return await FaceLandmarker.createFromOptions(fileset, options('CPU'));
  }
}

const threads = new Map<boolean, Promise<OffThread<SeenFaces>>>();
/** The model in a background thread, one per page, kept for the next camera. Rejects where threads cannot run. */
function thread(light: boolean): Promise<OffThread<SeenFaces>> {
  let t = threads.get(light);
  if (!t) {
    t = import('./fx').then(({ OffThread }) => OffThread.start<SeenFaces>('face', MODEL_URL, light));
    t.catch(() => threads.delete(light));
    threads.set(light, t);
  }
  return t;
}

/** One model for the whole page, loaded once. A failed load can be tried again. */
function model(light: boolean): Promise<FaceLandmarker> {
  let load = modelLoads.get(light);
  if (!load) {
    load = createModel(light).catch((err) => {
      modelLoads.delete(light);
      throw err;
    });
    modelLoads.set(light, load);
  }
  return load;
}

/** Turns what the model saw into the reading the sleep timer and the guard use. */
export function readFaces(result: FaceLandmarkerResult, at: number): FaceReading {
  const faces = result.faceLandmarks ?? [];
  let biggest = -1;
  let biggestHeight = 0;
  let people = 0;
  faces.forEach((points, i) => {
    let top = 1;
    let bottom = 0;
    for (const p of points) {
      if (p.y < top) top = p.y;
      if (p.y > bottom) bottom = p.y;
    }
    const height = bottom - top;
    if (height >= PERSON_MIN) people++;
    if (height > biggestHeight) {
      biggestHeight = height;
      biggest = i;
    }
  });
  let eyesClosed: boolean | null = null;
  const shapes = biggest >= 0 ? result.faceBlendshapes?.[biggest]?.categories : undefined;
  if (shapes?.length) {
    const score = (name: string) => shapes.find((c) => c.categoryName === name)?.score ?? 0;
    eyesClosed = (score('eyeBlinkLeft') + score('eyeBlinkRight')) / 2 > CLOSED_AT;
  }
  // Points 13 and 14 are the inner upper and lower lip.
  const lips = biggest >= 0 ? faces[biggest] : undefined;
  const mouth = lips?.[13] && lips[14] ? { x: (lips[13].x + lips[14].x) / 2, y: (lips[13].y + lips[14].y) / 2 } : undefined;
  return { at, faces: faces.length, eyesClosed, people, mouth };
}

export type WatchState = 'loading' | 'watching' | 'failed';

/** Looks at one camera track a few times a second and hands each reading on. */
export class FaceWatcher {
  readonly track: MediaStreamTrack;
  private readonly video = document.createElement('video');
  private timer: number | null = null;
  private stopped = false;
  private lastLook = 0;
  /** The model in a background thread, so starting it and reading faces never freezes the page. */
  private off: OffThread<SeenFaces> | null = null;

  constructor(
    track: MediaStreamTrack,
    private readonly onReading: (r: FaceReading) => void,
    private readonly onState: (state: WatchState, why?: string) => void,
    private readonly light = false,
  ) {
    this.track = track;
    this.video.muted = true;
    this.video.playsInline = true;
  }

  async start(): Promise<void> {
    this.onState('loading');
    let landmarker: FaceLandmarker | null = null;
    try {
      this.video.srcObject = new MediaStream([this.track]);
      await this.video.play();
      try {
        this.off = await thread(this.light);
        this.off.take(); // an answer left over from an earlier camera
      } catch {
        // No background threads here (the extension, an old browser): the page runs the model itself.
        this.off = null;
        landmarker = await model(this.light);
      }
    } catch (err) {
      if (!this.stopped) this.onState('failed', err instanceof Error ? err.message : String(err));
      return;
    }
    if (this.stopped) return;
    this.onState('watching');
    this.timer = window.setInterval(() => this.look(landmarker), LOOK_EVERY_MS);
  }

  private look(landmarker: FaceLandmarker | null): void {
    if (this.stopped || this.track.readyState !== 'live' || this.video.readyState < 2) return;
    // The model wants a later time on every call.
    const now = Math.max(performance.now(), this.lastLook + 1);
    this.lastLook = now;
    try {
      if (this.off) {
        if (!this.off.alive) throw new Error('the face model thread stopped');
        // The answer to the last frame sent, then the next frame (the thread takes it only when free).
        const seen = this.off.take();
        if (seen) this.onReading(readFaces(seen as unknown as FaceLandmarkerResult, Date.now()));
        const w = Math.min(640, this.video.videoWidth || 640);
        const h = Math.round((w * (this.video.videoHeight || 360)) / (this.video.videoWidth || 640));
        this.off.send(this.video, now, w, h);
        return;
      }
      if (!landmarker) return;
      this.onReading(readFaces(landmarker.detectForVideo(this.video, now), Date.now()));
    } catch (err) {
      this.stop();
      this.onState('failed', err instanceof Error ? err.message : String(err));
    }
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.video.pause();
    this.video.srcObject = null;
    this.off = null;
  }
}
