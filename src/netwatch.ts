// How good this person's connection is, measured from the calls already open to everyone else.
// Nothing extra is sent to measure it: WebRTC keeps these numbers for every connection anyway.

export type NetGrade = 'good' | 'ok' | 'weak';

/** One person's connection, as shared in their profile. */
export interface NetReading {
  /** Round trip to the others, in ms (the middle value across everyone, so one far-off person does not skew it). */
  rtt: number;
  /** How fast this person can send, in kbit/s (the slowest of their connections). 0 when unknown. */
  up: number;
  /** Some of their connections go through a relay server because the network blocks direct ones. */
  relay: boolean;
  grade: NetGrade;
}

/** Reads one open connection: its round trip, how fast it can send, and whether it is relayed. */
async function readConnection(pc: RTCPeerConnection): Promise<{ rtt: number; up: number; relay: boolean } | null> {
  let stats: RTCStatsReport;
  try {
    stats = await pc.getStats();
  } catch {
    return null; // the connection closed while we asked
  }
  let pair: RTCIceCandidatePairStats | undefined;
  const byId = new Map<string, Record<string, unknown>>();
  stats.forEach((s: Record<string, unknown>) => {
    byId.set(s.id as string, s);
    if (s.type === 'candidate-pair' && s.state === 'succeeded' && (s.nominated || s.selected)) {
      const p = s as unknown as RTCIceCandidatePairStats;
      if (!pair || (p.bytesSent ?? 0) > (pair.bytesSent ?? 0)) pair = p;
    }
  });
  if (!pair || typeof pair.currentRoundTripTime !== 'number') return null;
  const local = pair.localCandidateId ? byId.get(pair.localCandidateId) : undefined;
  const remote = pair.remoteCandidateId ? byId.get(pair.remoteCandidateId) : undefined;
  return {
    rtt: pair.currentRoundTripTime * 1000,
    up: typeof pair.availableOutgoingBitrate === 'number' ? pair.availableOutgoingBitrate / 1000 : 0,
    relay: local?.candidateType === 'relay' || remote?.candidateType === 'relay',
  };
}

/**
 * Graded on the round trip only. The browser's sending-speed estimate starts low and only climbs while
 * video flows, so with cameras off it would call every line weak.
 */
export function gradeOf(rtt: number): NetGrade {
  if (rtt > 350) return 'weak';
  if (rtt > 150) return 'ok';
  return 'good';
}

/** Measures this person's connection across all the open calls. Null with nobody connected yet. */
export async function measureNet(connections: RTCPeerConnection[]): Promise<NetReading | null> {
  const reads = (await Promise.all(connections.map(readConnection))).filter((r): r is NonNullable<typeof r> => !!r);
  if (!reads.length) return null;
  const rtts = reads.map((r) => r.rtt).sort((a, b) => a - b);
  const rtt = Math.round(rtts[Math.floor(rtts.length / 2)]);
  const ups = reads.map((r) => r.up).filter((u) => u > 0);
  const up = ups.length ? Math.round(Math.min(...ups)) : 0;
  return { rtt, up, relay: reads.some((r) => r.relay), grade: gradeOf(rtt) };
}

/** Words for the People list: what the bars mean. */
export function netText(n: NetReading): string {
  const word = n.grade === 'good' ? 'Strong connection' : n.grade === 'ok' ? 'Okay connection' : 'Weak connection';
  return `${word}: ${n.rtt} ms delay${n.relay ? ', through a relay' : ''}`;
}
