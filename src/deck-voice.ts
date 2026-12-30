// A short voice note, recorded here and passed on as text (base64). Nothing is uploaded anywhere.
export const VOICE_MAX = 30;
/** Starts recording; stop() gives the note, or null when nothing was heard. Ends by itself after max seconds. */
export async function record(max = VOICE_MAX): Promise<{ stop: () => void; note: Promise<string | null> }> {
  const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
  const type = ['audio/webm;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
  const r = new MediaRecorder(mic, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 16000 });
  const parts: Blob[] = [];
  r.ondataavailable = (e) => void parts.push(e.data);
  const note = new Promise<string | null>((done) => {
    r.onstop = () => {
      for (const t of mic.getTracks()) t.stop();
      const all = new Blob(parts, { type: r.mimeType });
      if (all.size < 400 || all.size > 220_000) return done(null);
      const f = new FileReader();
      f.onload = () => done(String(f.result));
      f.onerror = () => done(null);
      f.readAsDataURL(all);
    };
  });
  const stop = () => {
    window.clearTimeout(end);
    if (r.state !== 'inactive') r.stop();
  };
  const end = window.setTimeout(stop, max * 1000);
  r.start();
  return { stop, note };
}
export const isVoice = (v: unknown): v is string => typeof v === 'string' && v.length < 320_000 && /^data:audio\/(webm|mp4|ogg)[^,]{0,40};base64,[A-Za-z0-9+/=]+$/.test(v);
export const voiceBytes = (v: string): ArrayBuffer => Uint8Array.from(atob(v.slice(v.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer;
