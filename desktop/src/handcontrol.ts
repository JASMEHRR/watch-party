// Hand control: turns what the camera sees into mouse actions.
//   Point:        the cursor follows your knuckles (steadier than a fingertip, which moves when you pinch).
//   Click:        quick pinch, thumb to first finger.
//   Drag:         pinch and hold, move, let go.
//   Right click:  pinch thumb to middle finger.
//   Scroll:       first two fingers up, the rest folded, move your hand up or down.
//   Pause/resume: hold a fist for a moment.
//   JARVIS:       hold a thumbs-up for a moment.
// Only the decisions live here; the main process moves the real mouse (pointer.cjs).

type Pt = { x: number; y: number };

export interface PointerDoor {
  aim(x: number, y: number): void;
  release(): void;
  freeze(ms: number): void;
  button(which: 'left' | 'right', down: boolean): void;
  scroll(notches: number): void;
}

export type ControlMode = 'off' | 'pointing' | 'pinch' | 'drag' | 'scroll' | 'paused' | 'no-hand';

/** The part of the camera picture that maps to the whole screen, so you never reach for the edges. */
const BOX = { x0: 0.22, x1: 0.78, y0: 0.18, y1: 0.68 };
const PINCH_ON = 0.3;
const PINCH_OFF = 0.46;
const DRAG_AFTER_MS = 320;
const FIST_HOLD_MS = 900;
const THUMB_HOLD_MS = 700;
/** Hand height travelled (as a share of the picture) per wheel notch. */
const SCROLL_STEP = 0.025;

const d = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
/** A finger is up when its tip is clearly further from the wrist than its middle joint. */
const up = (h: Pt[], pip: number, tip: number): boolean => d(h[0], h[tip]) > d(h[0], h[pip]) * 1.15;

export class HandControl {
  private enabled = false;
  private paused = false;
  private leftAt = 0;
  private leftDown = false;
  private dragging = false;
  private rightDown = false;
  private fistSince = 0;
  private fistUsed = false;
  private scrollY: number | null = null;
  private scrollAcc = 0;
  private thumbSince = 0;
  private thumbUsed = false;
  mode: ControlMode = 'off';
  onMode: ((m: ControlMode) => void) | null = null;
  /** A held thumbs-up (for summoning JARVIS). */
  onThumbsUp: (() => void) | null = null;

  constructor(private readonly door: PointerDoor) {}

  get on(): boolean {
    return this.enabled;
  }
  set on(v: boolean) {
    if (v === this.enabled) return;
    this.enabled = v;
    this.paused = false;
    this.letGo();
    this.setMode(v ? 'no-hand' : 'off');
  }

  /** Every look at the camera: hand points 0 to 1 across the picture (not mirrored). */
  hands(list: ReadonlyArray<ReadonlyArray<Pt>>, now = performance.now()): void {
    if (!this.enabled) return;
    const h = list[0] as Pt[] | undefined;
    if (!h || h.length < 21) {
      this.letGo();
      this.fistSince = 0;
      this.setMode(this.paused ? 'paused' : 'no-hand');
      return;
    }
    const size = d(h[0], h[9]) || 0.1;
    const fingers = [up(h, 6, 8), up(h, 10, 12), up(h, 14, 16), up(h, 18, 20)];
    const folded = !fingers.some(Boolean);
    // Thumbs-up: fingers folded, thumb standing straight up above its own joints.
    const thumbUp = folded && h[4].y < h[3].y && h[3].y < h[2].y && (h[2].y - h[4].y) / size > 0.35;
    const fist = folded && !thumbUp && d(h[4], h[8]) / size > 0.35;
    if (thumbUp && !this.paused) {
      this.thumbSince ||= now;
      if (!this.thumbUsed && now - this.thumbSince > THUMB_HOLD_MS) {
        this.thumbUsed = true;
        this.letGo();
        this.onThumbsUp?.();
      }
      return this.setMode('pointing');
    }
    this.thumbSince = 0;
    this.thumbUsed = false;
    // A held fist pauses or resumes, once per fist.
    if (fist) {
      this.fistSince ||= now;
      if (!this.fistUsed && now - this.fistSince > FIST_HOLD_MS) {
        this.fistUsed = true;
        this.paused = !this.paused;
        this.letGo();
      }
    } else {
      this.fistSince = 0;
      this.fistUsed = false;
    }
    if (this.paused) return this.setMode('paused');
    if (fist) return this.setMode('pointing');

    // Point: between the first and middle knuckles, mirrored so moving right moves the cursor right.
    const k = { x: (h[5].x + h[9].x) / 2, y: (h[5].y + h[9].y) / 2 };
    const sx = (1 - k.x - BOX.x0) / (BOX.x1 - BOX.x0);
    const sy = (k.y - BOX.y0) / (BOX.y1 - BOX.y0);

    const pinchL = d(h[4], h[8]) / size;
    const pinchR = d(h[4], h[12]) / size;
    const scrolling = fingers[0] && fingers[1] && !fingers[2] && !fingers[3] && pinchL > PINCH_OFF;

    if (scrolling && !this.leftDown) {
      this.door.release();
      if (this.scrollY === null) {
        this.scrollY = k.y;
        this.scrollAcc = 0;
      }
      this.scrollAcc += (this.scrollY - k.y) / SCROLL_STEP;
      this.scrollY = k.y;
      const notches = Math.trunc(this.scrollAcc);
      if (notches) {
        this.door.scroll(notches);
        this.scrollAcc -= notches;
      }
      return this.setMode('scroll');
    }
    this.scrollY = null;

    // Touching thumb to the middle finger also brings it near the first finger, so the closer finger decides.
    const toMiddle = pinchR < pinchL * 0.8;
    // Right click: thumb to middle finger.
    if (!this.rightDown && !this.leftDown && pinchR < PINCH_ON && toMiddle) {
      this.rightDown = true;
      this.door.freeze(200);
      this.door.button('right', true);
      this.door.button('right', false);
    } else if (this.rightDown && pinchR > PINCH_OFF) this.rightDown = false;

    // Left: a quick pinch clicks, a held pinch drags.
    if (!this.leftDown && !this.rightDown && pinchL < PINCH_ON && !toMiddle) {
      this.leftDown = true;
      this.leftAt = now;
      this.door.freeze(160);
    } else if (this.leftDown && pinchL > PINCH_OFF) {
      if (this.dragging) this.door.button('left', false);
      else {
        this.door.button('left', true);
        this.door.button('left', false);
      }
      this.leftDown = false;
      this.dragging = false;
    } else if (this.leftDown && !this.dragging && now - this.leftAt > DRAG_AFTER_MS) {
      this.dragging = true;
      this.door.button('left', true);
    }
    this.door.aim(sx, sy);
    this.setMode(this.dragging ? 'drag' : this.leftDown || this.rightDown ? 'pinch' : 'pointing');
  }

  /** Lets go of anything held, so a lost hand never leaves the button stuck down. */
  private letGo(): void {
    if (this.dragging) this.door.button('left', false);
    this.leftDown = false;
    this.dragging = false;
    this.rightDown = false;
    this.scrollY = null;
    this.door.release();
  }

  private setMode(m: ControlMode): void {
    if (m === this.mode) return;
    this.mode = m;
    this.onMode?.(m);
  }
}

export const CONTROL_TEXT: Record<ControlMode, string> = {
  off: 'Off',
  'no-hand': 'On. Show your hand to the camera.',
  pointing: 'On. Pointing.',
  pinch: 'On. Click.',
  drag: 'On. Dragging.',
  scroll: 'On. Scrolling.',
  paused: 'Paused. Hold a fist to resume.',
};
