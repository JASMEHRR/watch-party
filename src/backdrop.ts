// What is behind you in your camera: your real room, that room blurred, or a picture. The cutting out and drawing is in
// fx.ts; this file keeps the list, the choice (opi-backdrop) and your own picture (opi-backdrop-own), all on this device.

import type { Backdrop, Teleporter } from './fx';

export interface BackdropChoice {
  id: string;
  name: string;
  kind: Backdrop;
  /** The picture, for kind 'picture'. */
  src?: string;
}

export const BACKDROPS: readonly BackdropChoice[] = [
  { id: 'none', name: 'My room', kind: 'none' },
  { id: 'soft', name: 'Soft blur', kind: 'soft' },
  { id: 'blur', name: 'Blur', kind: 'blur' },
  { id: 'dawn', name: 'Dawn', kind: 'picture', src: './backdrops/dawn.jpg' },
  { id: 'golden', name: 'Golden hour', kind: 'picture', src: './backdrops/golden.jpg' },
  { id: 'fog', name: 'Mist', kind: 'picture', src: './backdrops/fog.jpg' },
  { id: 'night', name: 'Night', kind: 'picture', src: './backdrops/night.jpg' },
  { id: 'own', name: 'Your picture', kind: 'picture' },
];

const KEY = 'opi-backdrop';
const OWN_KEY = 'opi-backdrop-own';

export function ownPicture(): string | null {
  try {
    const v = localStorage.getItem(OWN_KEY);
    return v?.startsWith('data:image/') ? v : null;
  } catch {
    return null;
  }
}

/** The choice kept on this device. Your own picture only counts while it is there. */
export function savedBackdrop(): BackdropChoice {
  let id: string | null = null;
  try {
    id = localStorage.getItem(KEY);
  } catch {
    // Storage is off: your real room.
  }
  const b = BACKDROPS.find((x) => x.id === id) ?? BACKDROPS[0];
  return b.id === 'own' && !ownPicture() ? BACKDROPS[0] : b;
}

export function keepBackdrop(id: string): void {
  try {
    if (id === 'none') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, id);
  } catch {
    // Not kept; it still works until the page closes.
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('the picture could not be opened'));
    img.src = src;
  });
}

/** Keeps a picture you picked, made small enough to stay on this device. It is never uploaded. */
export async function keepOwnPicture(file: File): Promise<void> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const k = Math.min(1, 960 / img.naturalWidth);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('this browser cannot read pictures');
    ctx.drawImage(img, 0, 0, c.width, c.height);
    localStorage.setItem(OWN_KEY, c.toDataURL('image/jpeg', 0.82));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Puts a choice on a camera. A picture that will not load becomes a blur, so your room never shows by mistake. */
export async function dress(t: Teleporter, b: BackdropChoice): Promise<void> {
  if (b.kind !== 'picture') return t.setBackdrop(b.kind);
  if (t.backdrop === 'none') t.setBackdrop('blur'); // until the picture is here
  const src = b.id === 'own' ? ownPicture() : b.src;
  try {
    if (!src) throw new Error('no picture');
    const img = await loadImage(src);
    t.setBackdrop('picture', img);
  } catch {
    t.setBackdrop('blur');
  }
}
