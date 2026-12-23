// Runs one MediaPipe model (Apache-2.0) off the page's main thread, so finding you in the picture or reading your
// hands never holds up the movie, the call or the buttons. The page sends a frame whenever this thread is free and
// takes the newest answer whenever it comes back. One copy of this file runs per model.
import { FaceLandmarker, GestureRecognizer, ImageSegmenter, ObjectDetector } from '@mediapipe/tasks-vision';

export type VisionKind = 'seg' | 'hands' | 'objects' | 'face';
/** What the face finder sees, in the shape of MediaPipe's own result so the page reads it the same way. */
export interface SeenFaces {
  faceLandmarks: Array<Array<{ x: number; y: number; z: number }>>;
  faceBlendshapes: Array<{ categories: Array<{ categoryName: string; score: number }> }>;
}
/** One thing the object finder sees: its name, how sure it is, and its box (0 to 1 across the picture). */
export interface SeenObject {
  label: string;
  score: number;
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface VisionInit {
  type: 'init';
  kind: VisionKind;
  loader: string;
  wasm: string;
  model: string;
  /** For the face finder: one face and no blink scores, when only the mouth is needed. */
  light?: boolean;
  /** Where to run it, with no second choice. Left out: the graphics chip, or the processor if that fails. */
  on?: 'GPU' | 'CPU';
}
export interface VisionFrame {
  type: 'frame';
  bitmap: ImageBitmap;
  t: number;
}
export type VisionReply =
  | { type: 'ready'; gpu: boolean }
  | { type: 'error'; message: string }
  | { type: 'mask'; t: number; mask: Float32Array | null }
  | { type: 'hands'; t: number; landmarks: Array<Array<{ x: number; y: number; z: number }>>; gestures: Array<Array<{ categoryName: string; score: number }>> }
  | { type: 'objects'; t: number; items: SeenObject[] }
  | { type: 'faces'; t: number; faces: SeenFaces }
  | { type: 'failed'; t: number; message: string };

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<VisionInit | VisionFrame>) => void) | null;
  postMessage(msg: VisionReply, transfer?: Transferable[]): void;
};
let seg: ImageSegmenter | null = null;
let hands: GestureRecognizer | null = null;
let objects: ObjectDetector | null = null;
let face: FaceLandmarker | null = null;
let lastT = -1;

async function init(m: VisionInit): Promise<void> {
  const files = { wasmLoaderPath: m.loader, wasmBinaryPath: m.wasm };
  for (const delegate of m.on ? [m.on] : (['GPU', 'CPU'] as const)) {
    try {
      if (m.kind === 'seg') {
        seg = await ImageSegmenter.createFromOptions(files, {
          baseOptions: { modelAssetPath: m.model, delegate },
          runningMode: 'VIDEO',
          outputConfidenceMasks: true,
          outputCategoryMask: false,
        });
        // The first picture on the graphics chip takes seconds (it is getting its programs ready), so it gets an empty one.
        if (m.on === 'GPU') {
          const blank = new OffscreenCanvas(256, 144);
          blank.getContext('2d')?.fillRect(0, 0, 256, 144);
          seg.segmentForVideo(blank, ++lastT).close();
        }
      } else if (m.kind === 'objects') {
        objects = await ObjectDetector.createFromOptions(files, {
          baseOptions: { modelAssetPath: m.model, delegate },
          runningMode: 'VIDEO',
          scoreThreshold: 0.3,
          maxResults: 8,
        });
      } else if (m.kind === 'face') {
        face = await FaceLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: m.model, delegate },
          runningMode: 'VIDEO',
          numFaces: m.light ? 1 : 3,
          outputFaceBlendshapes: !m.light,
        });
      } else {
        hands = await GestureRecognizer.createFromOptions(files, {
          baseOptions: { modelAssetPath: m.model, delegate },
          runningMode: 'VIDEO',
          numHands: 2,
        });
      }
      ctx.postMessage({ type: 'ready', gpu: delegate === 'GPU' });
      return;
    } catch (err) {
      if (m.on || delegate === 'CPU') throw err;
    }
  }
}

function frame(m: VisionFrame): void {
  // Timestamps must only go up; a repeat would make the model refuse the frame.
  const t = Math.max(m.t, lastT + 1);
  lastT = t;
  try {
    if (seg) {
      const res = seg.segmentForVideo(m.bitmap, t);
      const masks = res.confidenceMasks ?? [];
      const mk = masks[masks.length > 1 ? 1 : 0];
      const mask = mk ? new Float32Array(mk.getAsFloat32Array()) : null;
      res.close();
      ctx.postMessage({ type: 'mask', t: m.t, mask }, mask ? [mask.buffer] : []);
    } else if (objects) {
      const w = m.bitmap.width || 1;
      const h = m.bitmap.height || 1;
      const res = objects.detectForVideo(m.bitmap, t);
      const items: SeenObject[] = [];
      for (const d of res.detections) {
        const c = d.categories[0];
        const b = d.boundingBox;
        if (!c || !b) continue;
        items.push({ label: c.categoryName, score: c.score, x: b.originX / w, y: b.originY / h, w: b.width / w, h: b.height / h });
      }
      ctx.postMessage({ type: 'objects', t: m.t, items });
    } else if (face) {
      const res = face.detectForVideo(m.bitmap, t);
      const faces: SeenFaces = {
        faceLandmarks: (res.faceLandmarks ?? []).map((f) => f.map((p) => ({ x: p.x, y: p.y, z: p.z }))),
        faceBlendshapes: (res.faceBlendshapes ?? []).map((b) => ({ categories: b.categories.map((c) => ({ categoryName: c.categoryName, score: c.score })) })),
      };
      ctx.postMessage({ type: 'faces', t: m.t, faces });
    } else if (hands) {
      const res = hands.recognizeForVideo(m.bitmap, t);
      ctx.postMessage({
        type: 'hands',
        t: m.t,
        landmarks: res.landmarks.map((h) => h.map((p) => ({ x: p.x, y: p.y, z: p.z }))),
        gestures: res.gestures.map((g) => g.map((c) => ({ categoryName: c.categoryName, score: c.score }))),
      });
    }
  } catch (err) {
    ctx.postMessage({ type: 'failed', t: m.t, message: err instanceof Error ? err.message : String(err) });
  } finally {
    m.bitmap.close();
  }
}

ctx.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'init') {
    init(m).catch((err: unknown) => ctx.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) }));
  } else if (m.type === 'frame') frame(m);
};
