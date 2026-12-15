// AI noise removal for your mic (Pro): RNNoise, run in an audio worklet, cleans the mic before it is sent.
// It takes out steady and sudden background noise (fans, traffic, keyboards) and keeps the voice.
// Loaded only when used, so it costs nothing for everyone else.
import rnnoiseWorkletPath from '@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url';
import rnnoiseWasmPath from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url';
import rnnoiseSimdPath from '@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url';

export interface Denoised {
  /** The cleaned mic, to send instead of the raw one. */
  track: MediaStreamTrack;
  /** Stops the cleaning. Leaves the raw mic running. */
  stop(): void;
}

let wasm: Promise<ArrayBuffer> | null = null;

export function canDenoise(): boolean {
  return typeof AudioWorkletNode !== 'undefined' && typeof AudioContext !== 'undefined';
}

export async function denoiseTrack(raw: MediaStreamTrack): Promise<Denoised> {
  const { loadRnnoise, RnnoiseWorkletNode } = await import('@sapphi-red/web-noise-suppressor');
  // RNNoise works at 48 kHz.
  const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
  try {
    wasm ??= loadRnnoise({ url: rnnoiseWasmPath, simdUrl: rnnoiseSimdPath }).catch((err: unknown) => {
      wasm = null;
      throw err;
    });
    const binary = await wasm;
    await ctx.audioWorklet.addModule(rnnoiseWorkletPath);
    if (ctx.state !== 'running') await ctx.resume().catch(() => undefined);
    // A context the browser keeps paused would send silence, so the raw mic is safer.
    if (ctx.state !== 'running') throw new Error('Audio is paused by the browser.');
    const source = ctx.createMediaStreamSource(new MediaStream([raw]));
    const node = new RnnoiseWorkletNode(ctx, { wasmBinary: binary, maxChannels: 1 });
    const dest = ctx.createMediaStreamDestination();
    source.connect(node);
    node.connect(dest);
    const track = dest.stream.getAudioTracks()[0];
    if (!track) throw new Error('No cleaned audio came out.');
    // Kept before anyone wraps track.stop, so stopping the cleaner never reaches the raw mic.
    const stopTrack = track.stop.bind(track);
    let stopped = false;
    return {
      track,
      stop() {
        if (stopped) return;
        stopped = true;
        source.disconnect();
        node.disconnect();
        node.destroy();
        stopTrack();
        void ctx.close().catch(() => undefined);
      },
    };
  } catch (err) {
    void ctx.close().catch(() => undefined);
    throw err;
  }
}
