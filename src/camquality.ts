// There is no server in the middle, so everyone sends their camera to each person separately. In a bigger room every
// picture is shown smaller, so it is sent smaller too: what one person uploads for cameras stays about 2 to 3 Mbit/s
// however many are aboard.

export interface CamLimit {
  /** Lines in the picture (360 = 360p). */
  height: number;
  fps: number;
  bitrate: number;
}

export function camLimit(others: number, hd: boolean): CamLimit {
  if (others <= 1) return hd ? { height: 720, fps: 30, bitrate: 2_500_000 } : { height: 360, fps: 30, bitrate: 1_200_000 };
  if (others <= 3) return hd ? { height: 720, fps: 30, bitrate: 1_300_000 } : { height: 360, fps: 30, bitrate: 800_000 };
  if (others <= 5) return { height: 270, fps: 24, bitrate: 450_000 };
  if (others <= 7) return { height: 200, fps: 20, bitrate: 320_000 };
  if (others <= 11) return { height: 160, fps: 15, bitrate: 200_000 };
  return { height: 135, fps: 15, bitrate: 140_000 };
}

const applied = new WeakMap<RTCRtpSender, string>();

/** How much sound may use, in bit/s: a normal call voice is about 32 kbit/s, which rounds off the clear edges of words. */
const CRISP = 96_000;
const SHARED = 128_000;
/** A crisp voice, and the sound of a shared screen, go out in better quality. */
export function limitVoices(connections: Iterable<RTCPeerConnection>, isVoice: (t: MediaStreamTrack) => boolean, crisp: boolean): void {
  for (const pc of connections) {
    if (pc.connectionState === 'closed') continue;
    for (const sender of pc.getSenders()) {
      const track = sender.track;
      if (!track || track.kind !== 'audio') continue;
      const max = isVoice(track) ? (crisp ? CRISP : 0) : SHARED;
      if ((applied.get(sender) ?? '0') === String(max)) continue;
      const p = sender.getParameters();
      if (!p.encodings?.length) continue;
      for (const e of p.encodings) {
        if (max) e.maxBitrate = max;
        else delete e.maxBitrate;
      }
      applied.set(sender, String(max));
      sender.setParameters(p).catch(() => applied.delete(sender));
    }
  }
}

/** Sets the limit on every connection that sends one of these camera tracks. Asks the browser only when it changes. */
export function limitCameras(connections: Iterable<RTCPeerConnection>, isCamera: (t: MediaStreamTrack) => boolean, limit: CamLimit): void {
  for (const pc of connections) {
    if (pc.connectionState === 'closed') continue;
    for (const sender of pc.getSenders()) {
      const track = sender.track;
      if (!track || track.kind !== 'video' || !isCamera(track)) continue;
      const lines = track.getSettings().height || 360;
      const scale = Math.max(1, Math.round((lines / limit.height) * 100) / 100);
      const key = `${scale}|${limit.fps}|${limit.bitrate}`;
      if (applied.get(sender) === key) continue;
      const p = sender.getParameters();
      if (!p.encodings?.length) continue; // not connected yet: the next round gets it
      for (const e of p.encodings) {
        e.scaleResolutionDownBy = scale;
        e.maxBitrate = limit.bitrate;
        e.maxFramerate = limit.fps;
      }
      applied.set(sender, key);
      sender.setParameters(p).catch(() => applied.delete(sender));
    }
  }
}
