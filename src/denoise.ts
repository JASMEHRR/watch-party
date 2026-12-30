// AI noise removal for your mic (Pro): RNNoise, run in an audio worklet, cleans the mic before it is sent.
// It takes out steady and sudden background noise (fans, traffic, keyboards) and keeps the voice.
// Loaded only when used, so it costs nothing for everyone else.
import rnnoiseWorkletPath from "@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url";
import rnnoiseWasmPath from "@sapphi-red/web-noise-suppressor/rnnoise.wasm?url";
import rnnoiseSimdPath from "@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url";

export interface Denoised {
  /** The cleaned mic, to send instead of the raw one. */
  track: MediaStreamTrack;
  /** Stops the cleaning. Leaves the raw mic running. */
  stop(): void;
}

let wasm: Promise<ArrayBuffer> | null = null;

export function canDenoise(): boolean {
  return (
    typeof AudioWorkletNode !== "undefined" &&
    typeof AudioContext !== "undefined"
  );
}

/** Less rumble, clearer consonants, and quiet and loud words closer together. */
function crispChain(ctx: AudioContext): AudioNode[] {
  const eq = (
    type: BiquadFilterType,
    frequency: number,
    gain = 0,
    Q = 0.7,
  ): BiquadFilterNode =>
    new BiquadFilterNode(ctx, { type, frequency, gain, Q });
  return [
    eq("highpass", 85),
    eq("peaking", 280, -2.5, 0.9), // the boxy sound of a small room
    eq("peaking", 3200, 4, 0.8), // where s, t and k live
    eq("highshelf", 8500, 3),
    new DynamicsCompressorNode(ctx, {
      threshold: -26,
      knee: 18,
      ratio: 3,
      attack: 0.004,
      release: 0.16,
    }),
    new GainNode(ctx, { gain: 1.1 }),
    // A last stop, so nothing cracks
    new DynamicsCompressorNode(ctx, {
      threshold: -3,
      knee: 0,
      ratio: 20,
      attack: 0.001,
      release: 0.08,
    }),
  ];
}

export async function cleanTrack(
  raw: MediaStreamTrack,
  want: { noise: boolean; crisp: boolean },
): Promise<Denoised> {
  // RNNoise works at 48 kHz.
  const ctx = new AudioContext({
    sampleRate: 48000,
    latencyHint: "interactive",
  });
  try {
    const chain: AudioNode[] = [];
    let noise: { destroy(): void } | null = null;
    if (want.noise) {
      const { loadRnnoise, RnnoiseWorkletNode } =
        await import("@sapphi-red/web-noise-suppressor");
      wasm ??= loadRnnoise({
        url: rnnoiseWasmPath,
        simdUrl: rnnoiseSimdPath,
      }).catch((err: unknown) => {
        wasm = null;
        throw err;
      });
      const binary = await wasm;
      await ctx.audioWorklet.addModule(rnnoiseWorkletPath);
      const node = new RnnoiseWorkletNode(ctx, {
        wasmBinary: binary,
        maxChannels: 1,
      });
      noise = node;
      chain.push(node);
    }
    if (want.crisp) chain.push(...crispChain(ctx));
    if (ctx.state !== "running") await ctx.resume().catch(() => undefined);
    // A context the browser keeps paused would send silence, so the raw mic is safer.
    if (ctx.state !== "running")
      throw new Error("Audio is paused by the browser.");
    const source = ctx.createMediaStreamSource(new MediaStream([raw]));
    const dest = new MediaStreamAudioDestinationNode(ctx, { channelCount: 1 });
    [source, ...chain, dest].reduce((from, to) => from.connect(to));
    const track = dest.stream.getAudioTracks()[0];
    if (!track) throw new Error("No cleaned audio came out.");
    // Kept before anyone wraps track.stop, so stopping the cleaner never reaches the raw mic.
    const stopTrack = track.stop.bind(track);
    let stopped = false;
    return {
      track,
      stop() {
        if (stopped) return;
        stopped = true;
        source.disconnect();
        for (const n of chain) n.disconnect();
        noise?.destroy();
        stopTrack();
        void ctx.close().catch(() => undefined);
      },
    };
  } catch (err) {
    void ctx.close().catch(() => undefined);
    throw err;
  }
}
