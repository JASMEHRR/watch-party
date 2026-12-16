// Starts the background model thread. Kept in its own file so the extension build can swap it for a stand-in:
// call sites' rules block page threads anyway, and the extension packs no site files.
export const makeVisionWorker = (): Worker => new Worker(new URL('./visionworker.ts', import.meta.url));
