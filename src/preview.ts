// Camera and mic check on the start page, before joining: a mirrored camera preview, a live mic level, and a
// choice of camera and mic when there is more than one. The choice is kept (opi-cam-device, opi-mic-device) and
// used by getLocalMedia in call.ts. It starts only when asked, so opening the site never asks for the camera.

export const CAM_DEVICE_KEY = 'opi-cam-device';
export const MIC_DEVICE_KEY = 'opi-mic-device';

import { BACKDROPS, dress, keepBackdrop, ownPicture, savedBackdrop } from './backdrop';
import { Teleporter } from './fx';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

let stream: MediaStream | null = null;
let audio: AudioContext | null = null;
let raf = 0;
let drawn: Teleporter | null = null;

/** Shows the preview with the chosen backdrop, or the plain camera. */
async function showBackdrop(): Promise<void> {
  const from = stream;
  const track = from?.getVideoTracks()[0];
  const video = $<HTMLVideoElement>('preview-video');
  if (!from || !track) return;
  const b = savedBackdrop();
  if (b.kind === 'none') {
    drawn?.stop();
    drawn = null;
    if (video.srcObject !== from) video.srcObject = from;
  } else {
    if (drawn?.source !== track) {
      drawn?.stop();
      drawn = await Teleporter.create(track, localStorage.getItem('opi-test') === 'fx', true);
      if (stream !== from) {
        drawn.stop();
        drawn = null;
        return;
      }
    }
    await dress(drawn, b);
    video.srcObject = new MediaStream([drawn.output]);
  }
  void video.play().catch(() => undefined);
}

function saved(key: string): string | undefined {
  try {
    return localStorage.getItem(key) || undefined;
  } catch {
    return undefined;
  }
}

/** Stops the preview and lets go of the camera and mic (before joining, so the call can open them). */
export function stopPreview(): void {
  cancelAnimationFrame(raf);
  raf = 0;
  drawn?.stop();
  drawn = null;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  void audio?.close().catch(() => undefined);
  audio = null;
  const video = document.getElementById('preview-video') as HTMLVideoElement | null;
  if (video) video.srcObject = null;
}

async function fillDevices(): Promise<void> {
  let devices: MediaDeviceInfo[] = [];
  try {
    devices = await navigator.mediaDevices.enumerateDevices();
  } catch {
    return;
  }
  const fill = (id: string, kind: MediaDeviceKind, key: string, fallback: string) => {
    const select = $<HTMLSelectElement>(id);
    const list = devices.filter((d) => d.kind === kind && d.deviceId);
    select.replaceChildren(
      ...list.map((d, i) => {
        const o = document.createElement('option');
        o.value = d.deviceId;
        o.textContent = d.label || `${fallback} ${i + 1}`;
        return o;
      }),
    );
    const current = stream?.getTracks().find((t) => t.kind === (kind === 'videoinput' ? 'video' : 'audio'))?.getSettings().deviceId;
    select.value = saved(key) && list.some((d) => d.deviceId === saved(key)) ? saved(key)! : (current ?? '');
    // A menu with one choice says nothing, so it only shows when there is something to choose.
    select.closest('label')!.hidden = list.length < 2;
  };
  fill('cam-device', 'videoinput', CAM_DEVICE_KEY, 'Camera');
  fill('mic-device', 'audioinput', MIC_DEVICE_KEY, 'Mic');
}

function meter(s: MediaStream): void {
  const bar = $('preview-level');
  const track = s.getAudioTracks()[0];
  if (!track) {
    bar.style.transform = 'scaleX(0)';
    return;
  }
  try {
    audio = new AudioContext();
    const src = audio.createMediaStreamSource(new MediaStream([track]));
    const an = audio.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    const data = new Uint8Array(an.fftSize);
    let level = 0;
    const tick = () => {
      an.getByteTimeDomainData(data);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
      // Rises fast, falls slowly, so speech reads as a steady bar.
      level = Math.max(peak / 128, level * 0.9);
      const on = ($('mic-check') as HTMLInputElement).checked;
      bar.style.transform = `scaleX(${on ? Math.min(1, level * 2.2) : 0})`;
      raf = requestAnimationFrame(tick);
    };
    tick();
  } catch {
    bar.style.transform = 'scaleX(0)';
  }
}

async function start(): Promise<void> {
  stopPreview();
  const box = $('preview');
  const note = $('preview-note');
  box.hidden = false;
  note.textContent = 'Asking for your camera and mic...';
  const cam = saved(CAM_DEVICE_KEY);
  const mic = saved(MIC_DEVICE_KEY);
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 360 }, ...(cam ? { deviceId: { ideal: cam } } : {}) },
      audio: { echoCancellation: true, noiseSuppression: true, ...(mic ? { deviceId: { ideal: mic } } : {}) },
    });
  } catch (err) {
    const denied = err instanceof DOMException && err.name === 'NotAllowedError';
    note.textContent = denied ? 'Blocked. Allow the camera and mic in the address bar, then try again.' : 'No camera or mic found. You can still join, watch and chat.';
    return;
  }
  const video = $<HTMLVideoElement>('preview-video');
  if (savedBackdrop().kind === 'none') video.srcObject = stream;
  void showBackdrop().catch(() => (note.textContent = "This browser can't change your background."));
  render();
  meter(stream);
  await fillDevices();
}

/** Shows the camera off and the mic off straight away when the switches above change. */
function render(): void {
  const camOn = $<HTMLInputElement>('cam-check').checked;
  const micOn = $<HTMLInputElement>('mic-check').checked;
  $('preview').classList.toggle('cam-off', !camOn);
  stream?.getVideoTracks().forEach((t) => (t.enabled = camOn));
  $('preview-note').textContent = !camOn && !micOn ? 'Camera and mic will be off when you join.' : !camOn ? 'Camera will be off when you join. Talk to see the mic move.' : !micOn ? 'Mic will be off when you join.' : 'This is how you look. Talk to see the mic move.';
}

export function initPreview(): void {
  const btn = document.getElementById('preview-btn');
  if (!btn || !navigator.mediaDevices?.getUserMedia) {
    btn?.remove();
    return;
  }
  btn.addEventListener('click', () => {
    if (stream) {
      stopPreview();
      $('preview').hidden = true;
      btn.textContent = 'Check camera and mic';
      return;
    }
    btn.textContent = 'Stop the check';
    void start();
  });
  const pick = $<HTMLSelectElement>('bd-select');
  pick.replaceChildren(
    ...BACKDROPS.filter((b) => b.id !== 'own' || ownPicture()).map((b) => {
      const o = document.createElement('option');
      o.value = b.id;
      o.textContent = b.name;
      return o;
    }),
  );
  pick.value = savedBackdrop().id;
  pick.addEventListener('change', () => {
    keepBackdrop(pick.value);
    pick.dispatchEvent(new CustomEvent('opi-backdrop', { bubbles: true }));
    void showBackdrop().catch(() => undefined);
  });
  $('cam-check').addEventListener('change', render);
  $('mic-check').addEventListener('change', render);
  for (const [id, key] of [
    ['cam-device', CAM_DEVICE_KEY],
    ['mic-device', MIC_DEVICE_KEY],
  ] as const) {
    $<HTMLSelectElement>(id).addEventListener('change', (e) => {
      try {
        localStorage.setItem(key, (e.target as HTMLSelectElement).value);
      } catch {
        // Not kept: the preview still switches.
      }
      void start();
    });
  }
}
