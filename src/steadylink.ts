// Two devices close to each other (one computer, one Wi-Fi) can be linked before Chrome has finished writing down the
// other side's details. Trystero checks those details the moment the link opens, finds them missing, and hangs up: about
// one join in five never connected in tests on one computer. The details are in hand by then, still being applied, so
// this connection shows them as soon as the link is open. Nothing is skipped: Trystero still checks them.
export function steadyConnection(): typeof RTCPeerConnection | undefined {
  if (typeof RTCPeerConnection === 'undefined') return undefined;
  const plain = RTCPeerConnection.prototype;
  return class SteadyConnection extends RTCPeerConnection {
    private arriving: RTCSessionDescriptionInit | null = null;
    private linked = false;

    constructor(config?: RTCConfiguration) {
      super(config);
      Object.defineProperty(this, 'remoteDescription', {
        configurable: true,
        get: () => (Reflect.get(plain, 'remoteDescription', this) as RTCSessionDescription | null) ?? (this.linked ? this.arriving : null),
      });
    }

    override createDataChannel(label: string, options?: RTCDataChannelInit): RTCDataChannel {
      const channel = super.createDataChannel(label, options);
      channel.addEventListener('open', () => (this.linked = true), { once: true });
      return channel;
    }

    override async setRemoteDescription(description: RTCSessionDescriptionInit): Promise<void> {
      this.arriving = description;
      try {
        await super.setRemoteDescription(description);
      } finally {
        this.arriving = null;
      }
    }
  };
}
