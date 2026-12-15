// Two browsers can each number the same RTP header extension differently, for example id 3 meaning
// "video orientation" for one and "transport-wide congestion control" for the other. That is fine
// until both send an offer at the same moment (one adds a shared screen while the other adds a camera):
// the side that steps back keeps the numbers from its own dropped offer, rejects the other offer as a
// clash, and the link drops. Fix: every offer this site makes uses one fixed number per extension,
// so offers from both sides always agree. Answers are left alone: they must copy the offer's numbers.

/** Fixed ids for the extensions browsers use (1 to 14 fit the short header form every browser supports). */
const FIXED_IDS: ReadonlyMap<string, number> = new Map([
  ['urn:ietf:params:rtp-hdrext:ssrc-audio-level', 1],
  ['http://www.webrtc.org/experiments/rtp-hdrext/abs-send-time', 2],
  ['http://www.ietf.org/id/draft-holmer-rmcat-transport-wide-cc-extensions-01', 3],
  ['urn:ietf:params:rtp-hdrext:sdes:mid', 4],
  ['urn:ietf:params:rtp-hdrext:sdes:rtp-stream-id', 5],
  ['urn:ietf:params:rtp-hdrext:sdes:repaired-rtp-stream-id', 6],
  ['urn:ietf:params:rtp-hdrext:toffset', 7],
  ['urn:3gpp:video-orientation', 8],
  ['http://www.webrtc.org/experiments/rtp-hdrext/playout-delay', 9],
  ['http://www.webrtc.org/experiments/rtp-hdrext/video-content-type', 10],
  ['http://www.webrtc.org/experiments/rtp-hdrext/video-timing', 11],
  ['http://www.webrtc.org/experiments/rtp-hdrext/color-space', 12],
  ['https://aomedia.org/av1-rtp-spec/#dependency-descriptor-rtp-header-extension', 13],
  ['http://www.webrtc.org/experiments/rtp-hdrext/video-layers-allocation00', 14],
  ['http://www.webrtc.org/experiments/rtp-hdrext/abs-capture-time', 16],
  ['urn:ietf:params:rtp-hdrext:csrc-audio-level', 17],
]);
const FIRST_SPARE = 18;
const TWO_BYTE_MAX = 255;

/** An id for an extension not in the list, taken from its name so both browsers pick the same one. */
function spareId(uri: string, taken: Set<number>): number | undefined {
  let h = 0;
  for (let i = 0; i < uri.length; i++) h = (h * 31 + uri.charCodeAt(i)) >>> 0;
  const span = TWO_BYTE_MAX - FIRST_SPARE + 1;
  for (let step = 0; step < span; step++) {
    const id = FIRST_SPARE + ((h + step) % span);
    if (!taken.has(id)) return id;
  }
  return undefined;
}

/** Rewrites a=extmap lines in an offer so every extension gets its fixed id, the same in every section. */
export function fixedExtensionIds(sdp: string): string {
  const eol = sdp.includes('\r\n') ? '\r\n' : '\n';
  const lines = sdp.split(eol);
  // ids above 14 need the long header form, which an offer only allows with extmap-allow-mixed
  const mixed = lines.includes('a=extmap-allow-mixed');
  const spare = new Map<string, number>();
  const taken = new Set<number>();
  const extmap = /^a=extmap:(\d+)(\/\w+)? (\S+)(.*)$/;
  const out: string[] = [];
  for (const line of lines) {
    const m = extmap.exec(line);
    if (!m) {
      out.push(line);
      continue;
    }
    const uri = m[3];
    let id = FIXED_IDS.get(uri) ?? spare.get(uri);
    if (id === undefined) {
      id = spareId(uri, taken);
      if (id !== undefined) {
        spare.set(uri, id);
        taken.add(id);
      }
    }
    if (id === undefined || (id > 14 && !mixed)) continue; // no safe number: leave this extension out
    out.push(`a=extmap:${id}${m[2] ?? ''} ${uri}${m[4]}`);
  }
  return out.join(eol);
}

/** RTCPeerConnection whose own offers always use the fixed extension ids. */
export class SteadyPeerConnection extends RTCPeerConnection {
  override async setLocalDescription(description?: RTCLocalSessionDescriptionInit): Promise<void> {
    const answering = this.signalingState === 'have-remote-offer' || this.signalingState === 'have-local-pranswer';
    const type = description?.type ?? (answering ? 'answer' : 'offer');
    if (type !== 'offer') return description ? super.setLocalDescription(description) : super.setLocalDescription();
    const offer = description?.sdp ? description : await this.createOffer();
    return super.setLocalDescription({ type: 'offer', sdp: offer.sdp ? fixedExtensionIds(offer.sdp) : offer.sdp });
  }
}
