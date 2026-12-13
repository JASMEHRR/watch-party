// Camera and mic for the video call.

export interface LocalMedia {
  stream: MediaStream | null;
  note: string | null;
}

/** Camera size: 360p normally, 720p when HD is on (Pro). */
export function cameraConstraints(hd: boolean): MediaTrackConstraints {
  return hd
    ? { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } }
    : { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 30 } };
}

/** Asks for the mic, and for the camera only when it is wanted, so a camera that starts off never turns on. */
export async function getLocalMedia(wantCam: boolean, hd = false): Promise<LocalMedia> {
  if (!navigator.mediaDevices?.getUserMedia) {
    return { stream: null, note: 'This browser cannot use a camera or mic here.' };
  }
  const audio: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  try {
    return {
      stream: await navigator.mediaDevices.getUserMedia({ video: wantCam ? cameraConstraints(hd) : false, audio }),
      note: null,
    };
  } catch (first) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio });
      return { stream, note: wantCam ? 'Camera not available, joined with mic only.' : null };
    } catch {
      const denied = first instanceof DOMException && first.name === 'NotAllowedError';
      return {
        stream: null,
        note: denied
          ? 'Camera and mic are blocked. Allow them in the address bar to be seen and heard.'
          : 'No camera or mic found. You can still watch and chat.',
      };
    }
  }
}

export function setTrackEnabled(stream: MediaStream | null, kind: 'audio' | 'video', on: boolean): boolean {
  const tracks = kind === 'audio' ? stream?.getAudioTracks() : stream?.getVideoTracks();
  if (!tracks?.length) return false;
  tracks.forEach((t) => (t.enabled = on));
  return true;
}
