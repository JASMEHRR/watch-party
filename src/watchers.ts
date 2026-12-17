// The rules behind the sleep timer and the privacy guard, kept apart from the camera and the
// face model so they can be tested with made-up readings.

/** One look at your camera. */
export interface FaceReading {
  at: number; // ms
  faces: number; // faces in view
  eyesClosed: boolean | null; // your eyes (the biggest face), or null with no face in view
  people: number; // faces big enough to be someone in the room, not a poster far away
  mouth?: { x: number; y: number }; // the biggest face's mouth, 0 to 1 across the camera picture (Fog Mirror)
}

/** Eyes open this long in a row means awake: a blink or a quick look doesn't count. */
export const OPEN_RESET_MS = 2000;
/** Readings further apart than this (a frozen tab, a slow computer) count as this long. */
const MAX_GAP_MS = 2000;

/**
 * Adds up how long your eyes stay closed. Eyes open for OPEN_RESET_MS in a row start it again.
 * With no face in view the count holds where it is, so turning over doesn't reset it.
 */
export class SleepWatch {
  private closedMs = 0;
  private openSince: number | null = null;
  private last: number | null = null;
  private asleep = false;
  limitMs: number;

  constructor(limitMs: number) {
    this.limitMs = limitMs;
  }

  /** Returns 'asleep' once when the limit is reached, then 'awake' once when your eyes open again. */
  update(r: FaceReading): 'asleep' | 'awake' | null {
    const dt = this.last === null ? 0 : Math.max(0, Math.min(r.at - this.last, MAX_GAP_MS));
    this.last = r.at;
    if (r.eyesClosed === true) {
      this.closedMs += dt;
      this.openSince = null;
    } else if (r.eyesClosed === false) {
      this.openSince ??= r.at;
      if (r.at - this.openSince >= OPEN_RESET_MS) {
        this.closedMs = 0;
        if (this.asleep) {
          this.asleep = false;
          return 'awake';
        }
      }
    }
    if (!this.asleep && this.closedMs >= this.limitMs) {
      this.asleep = true;
      return 'asleep';
    }
    return null;
  }

  /** How long the eyes have been closed so far, ms. */
  get closedFor(): number {
    return this.closedMs;
  }

  reset(): void {
    this.closedMs = 0;
    this.openSince = null;
    this.last = null;
    this.asleep = false;
  }
}

/** Someone else in view for this long in a row sets off the guard: one odd frame doesn't. */
export const GUARD_HOLD_MS = 800;

/** Notices a second person in view. */
export class GuardWatch {
  private since: number | null = null;
  private fired = false;

  /** Returns true once, when a second person has been in view for GUARD_HOLD_MS. */
  update(r: FaceReading): boolean {
    if (r.people < 2) {
      this.since = null;
      this.fired = false;
      return false;
    }
    this.since ??= r.at;
    if (!this.fired && r.at - this.since >= GUARD_HOLD_MS) {
      this.fired = true;
      return true;
    }
    return false;
  }

  reset(): void {
    this.since = null;
    this.fired = false;
  }
}
