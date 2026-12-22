// Rounded rectangles on a canvas for browsers from before 2023 that do not have them.
if (typeof CanvasRenderingContext2D !== 'undefined' && !('roundRect' in CanvasRenderingContext2D.prototype)) {
  (CanvasRenderingContext2D.prototype as CanvasRenderingContext2D).roundRect = function (x, y, w, h, radii = 0) {
    const r = Math.min(Number(Array.isArray(radii) ? radii[0] : radii) || 0, Math.abs(w) / 2, Math.abs(h) / 2);
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
  };
}
