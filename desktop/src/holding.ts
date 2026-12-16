// "What am I holding": an object finder (EfficientDet-Lite0, 80 everyday things, Apache-2.0) runs in a background
// thread a few times a second; whatever it sees that overlaps your hand is what you are holding. A name only shows
// once it has been seen in two of the last four looks, so it does not flicker.
import { OffThread } from '../../src/fx';
import type { SeenObject } from '../../src/visionworker';

type Pt = { x: number; y: number };

/** Google's published model file; the app fetches it the first time this is switched on. */
export const OBJECT_MODEL = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';
const LOOK_MS = 350;
/** Things that are background, not something in a hand. */
const NOT_HELD = new Set(['person', 'chair', 'couch', 'bed', 'dining table', 'tv', 'refrigerator', 'oven', 'sink', 'toilet', 'bench', 'car', 'bus', 'truck', 'train', 'airplane', 'boat']);
/** Hand points that touch what is held: wrist, thumb, finger tips and the palm's middle knuckle. */
const GRIP = [0, 4, 8, 12, 16, 20, 9];

export interface Holding {
  /** The thing in your hand, or null. */
  held: { label: string; score: number } | null;
  /** Everything else in view, most sure first. */
  seen: string[];
  handVisible: boolean;
}

/** Which seen object the hands are on, if any: the surest one with a grip point inside its (slightly grown) box. */
export function pickHeld(items: readonly SeenObject[], hands: ReadonlyArray<ReadonlyArray<Pt>>): SeenObject | null {
  let best: SeenObject | null = null;
  let bestScore = 0;
  for (const it of items) {
    if (NOT_HELD.has(it.label)) continue;
    const padX = it.w * 0.15;
    const padY = it.h * 0.15;
    let touches = 0;
    for (const h of hands) {
      for (const i of GRIP) {
        const p = h[i];
        if (p && p.x >= it.x - padX && p.x <= it.x + it.w + padX && p.y >= it.y - padY && p.y <= it.y + it.h + padY) touches++;
      }
    }
    if (!touches) continue;
    const score = it.score * (0.6 + Math.min(1, touches / 4) * 0.4);
    if (score > bestScore) {
      bestScore = score;
      best = it;
    }
  }
  return best;
}

export class HoldingWatch {
  private timer = 0;
  private hands: Pt[][] = [];
  private history: Array<string | null> = [];
  state: Holding = { held: null, seen: [], handVisible: false };
  onChange: ((s: Holding) => void) | null = null;

  private constructor(
    private readonly off: OffThread<SeenObject[]> | null,
    private readonly video: HTMLVideoElement | null,
  ) {
    if (off) this.timer = window.setInterval(this.look, LOOK_MS);
  }

  /** Starts the finder on a camera track. `fake` skips the model (tests feed what it "sees" with feed()). */
  static async create(track: MediaStreamTrack | null, fake = false): Promise<HoldingWatch> {
    if (fake || !track) return new HoldingWatch(null, null);
    const off = await OffThread.start<SeenObject[]>('objects', OBJECT_MODEL);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = new MediaStream([track]);
    await video.play().catch(() => undefined);
    return new HoldingWatch(off, video);
  }

  /** The newest hand points (0 to 1 across the picture), from the hand reader. */
  setHands(hands: ReadonlyArray<ReadonlyArray<Pt>>): void {
    this.hands = hands.map((h) => h.map((p) => ({ x: p.x, y: p.y })));
  }

  /** One look: what the finder sees now. Tests call this directly. */
  feed(items: SeenObject[]): void {
    const held = pickHeld(items, this.hands);
    this.history.push(held ? held.label : null);
    if (this.history.length > 4) this.history.shift();
    // Steady name: the label seen most in the last four looks, if at least twice.
    const counts = new Map<string, number>();
    for (const l of this.history) if (l) counts.set(l, (counts.get(l) ?? 0) + 1);
    let label: string | null = null;
    let most = 1;
    for (const [l, n] of counts) {
      if (n > most) {
        most = n;
        label = l;
      }
    }
    const score = label ? Math.max(...items.filter((i) => i.label === label).map((i) => i.score), 0) : 0;
    const seen = [...new Set(items.filter((i) => i.label !== label && i.label !== 'person').sort((a, b) => b.score - a.score).map((i) => i.label))].slice(0, 5);
    const next: Holding = { held: label ? { label, score: score || this.state.held?.score || 0 } : null, seen, handVisible: this.hands.length > 0 };
    const changed = next.held?.label !== this.state.held?.label || next.seen.join() !== this.state.seen.join() || next.handVisible !== this.state.handVisible;
    this.state = next;
    if (changed) this.onChange?.(next);
  }

  /** A sentence for JARVIS or the panel. */
  sentence(): string {
    const s = this.state;
    if (s.held) return `You are holding ${article(s.held.label)} ${s.held.label} (${Math.round(s.held.score * 100)}% sure).`;
    if (!s.handVisible) return s.seen.length ? `I cannot see your hand. In view: ${s.seen.join(', ')}.` : 'I cannot see your hand.';
    return s.seen.length ? `Nothing I know is in your hand. In view: ${s.seen.join(', ')}.` : 'Nothing I know is in your hand.';
  }

  stop(): void {
    window.clearInterval(this.timer);
    if (this.video) {
      this.video.pause();
      this.video.srcObject = null;
    }
  }

  private readonly look = (): void => {
    const v = this.video;
    if (!this.off?.alive || !v || v.readyState < 2) return;
    const res = this.off.take();
    if (res) this.feed(res);
    const w = Math.min(512, v.videoWidth || 512);
    this.off.send(v, performance.now(), w, Math.round((w * (v.videoHeight || 288)) / (v.videoWidth || 512)));
  };
}

const article = (word: string): string => (/^[aeiou]/i.test(word) ? 'an' : 'a');
