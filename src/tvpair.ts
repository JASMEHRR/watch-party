// Sending a room to a TV. The TV shows a 6-digit code; on the laptop, in the room, Send to TV takes that code.
// Both join a small room named after the code (found through the same free relays as a party) and the laptop
// passes the party's room id across. The TV answers so the laptop knows it arrived.

import { joinRoom, type Room } from 'trystero';
import { fetchTurnServers, MEET_AT } from './party';

const APP_ID = 'onepieceit-tv-pair-v1';

interface Go {
  room: string;
}

/** A fresh 6-digit code. */
export function newCode(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return String(n).padStart(6, '0');
}

export function cleanCode(text: string): string | null {
  const digits = text.replace(/\D/g, '');
  return digits.length === 6 ? digits : null;
}

async function pairRoom(code: string): Promise<Room> {
  const turn = await fetchTurnServers().catch(() => undefined);
  return joinRoom({ appId: APP_ID, password: `tv-${code}`, turnConfig: turn, relayConfig: { urls: MEET_AT } }, `tv-${code}`);
}

/** On the TV: waits for a laptop to send a room. Returns a function that stops waiting. */
export async function waitForRoom(code: string, onRoom: (room: string) => void): Promise<() => void> {
  const room = await pairRoom(code);
  const go = room.makeAction<Go>('go');
  const ok = room.makeAction<{ ok: true }>('ok');
  let done = false;
  go.onMessage((msg, { peerId }) => {
    if (done || typeof msg?.room !== 'string' || !/^[a-z0-9-]{3,80}$/.test(msg.room)) return;
    done = true;
    void ok
      .send({ ok: true }, { target: peerId })
      .catch(() => undefined)
      .finally(() => {
        void room.leave();
        onRoom(msg.room);
      });
  });
  return () => {
    done = true;
    void room.leave();
  };
}

/** On the laptop: sends the room to the TV showing this code. Resolves true once the TV says it has it. */
export async function sendToTv(code: string, roomId: string, timeoutMs = 30_000): Promise<boolean> {
  const room = await pairRoom(code);
  const go = room.makeAction<Go>('go');
  const ok = room.makeAction<{ ok: true }>('ok');
  try {
    return await new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(() => resolve(false), timeoutMs);
      ok.onMessage(() => {
        clearTimeout(timer);
        resolve(true);
      });
      const send = (peerId: string): void => void go.send({ room: roomId }, { target: peerId }).catch(() => undefined);
      room.onPeerJoin(({ peerId }) => send(peerId));
      for (const peerId of Object.keys(room.getPeers())) send(peerId);
    });
  } finally {
    // A moment for the TV's answer to be acknowledged before the little room closes.
    window.setTimeout(() => void room.leave(), 500);
  }
}
