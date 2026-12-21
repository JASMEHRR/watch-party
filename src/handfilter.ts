// Steadies a hand point from the camera. The camera's hand points shake by a few pixels even when the hand is
// still, and they arrive about 25 times a second while the games draw 60. Two fixes, used by the camera games:
//  - OneEuro: the One Euro filter (Casiez, Roussel and Vogel, CHI 2012). It smooths hard while the hand is slow,
//    so a still hand stays still, and hardly at all while it moves fast, so a quick flick is not late.
//  - Glide: eases what is drawn toward the latest filtered point on every drawn frame, so the
//    25-a-second readings move smoothly at 60 frames a second instead of in steps.

export interface Pt {
  x: number;
  y: number;
}

class LowPass {
  private last: number | null = null;
  filter(value: number, alpha: number): number {
    this.last = this.last === null ? value : alpha * value + (1 - alpha) * this.last;
    return this.last;
  }
  get value(): number | null {
    return this.last;
  }
  reset(): void {
    this.last = null;
  }
}

const alphaFor = (cutoffHz: number, dtSec: number): number => {
  const tau = 1 / (2 * Math.PI * cutoffHz);
  return 1 / (1 + tau / dtSec);
};

/** One Euro filter on one number. */
class OneEuro1 {
  private readonly x = new LowPass();
  private readonly dx = new LowPass();
  private lastAt: number | null = null;

  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;
  // Plain fields, not constructor shorthand, so Node can run this file directly (tests/sling-levels.mjs).
  constructor(minCutoff: number, beta: number, dCutoff = 1) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  filter(value: number, atMs: number): number {
    const dt = this.lastAt === null ? 1 / 30 : Math.max(1e-3, (atMs - this.lastAt) / 1000);
    this.lastAt = atMs;
    const prev = this.x.value;
    const speed = prev === null ? 0 : (value - prev) / dt;
    const smoothSpeed = this.dx.filter(speed, alphaFor(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(smoothSpeed);
    return this.x.filter(value, alphaFor(cutoff, dt));
  }

  reset(): void {
    this.x.reset();
    this.dx.reset();
    this.lastAt = null;
  }
}

/**
 * One Euro filter on a point in camera units (0 to 1 across the picture).
 * minCutoff: lower is steadier when still. beta: higher follows fast moves more closely.
 */
export class OneEuro {
  private readonly fx: OneEuro1;
  private readonly fy: OneEuro1;
  constructor(minCutoff = 0.5, beta = 3) {
    this.fx = new OneEuro1(minCutoff, beta);
    this.fy = new OneEuro1(minCutoff, beta);
  }
  filter(p: Pt, atMs: number): Pt {
    return { x: this.fx.filter(p.x, atMs), y: this.fy.filter(p.y, atMs) };
  }
  reset(): void {
    this.fx.reset();
    this.fy.reset();
  }
}

/** Eases a drawn point toward its target each drawn frame: half the distance in about 35 ms. */
export class Glide {
  private shown: Pt | null = null;
  private readonly halfLifeMs: number;
  constructor(halfLifeMs = 35) {
    this.halfLifeMs = halfLifeMs;
  }
  /** Where to draw this frame, given the latest target and how long since the last frame. */
  step(target: Pt | null, dtMs: number): Pt | null {
    if (!target) return (this.shown = null);
    if (!this.shown) return (this.shown = { ...target });
    const k = 1 - Math.pow(0.5, Math.max(0, dtMs) / this.halfLifeMs);
    this.shown = { x: this.shown.x + (target.x - this.shown.x) * k, y: this.shown.y + (target.y - this.shown.y) * k };
    return this.shown;
  }
  reset(): void {
    this.shown = null;
  }
}
