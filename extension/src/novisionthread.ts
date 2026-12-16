// The extension's stand-in for src/visionthread.ts: no background thread, so the models run on the page.
export const makeVisionWorker = (): Worker => {
  throw new Error('no background threads in the extension');
};
