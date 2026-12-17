// Puts the camera driver and the two AI models next to the app before it is built.
// Driver: the release made by .github/workflows/softcam.yml. Models: Google's MediaPipe models (Apache-2.0).
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const DRIVER_URL = 'https://github.com/JASMEHRR/watch-party/releases/download/softcam-v1.8.1-opi1/';
const MODELS = {
  'selfie_segmenter.tflite': 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite',
  'gesture_recognizer.task': 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task',
};
const MODEL_CACHE = 'E:/cache/opi-models';

async function download(url, to) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  writeFileSync(to, Buffer.from(await res.arrayBuffer()));
}

// The camera driver is Windows only; a Mac sends the effects to calls through OBS.
if (process.platform === 'win32') {
  mkdirSync(join(here, 'driver'), { recursive: true });
  for (const name of ['softcam.dll', 'softcam_installer.exe', 'SOFTCAM-LICENSE.txt']) {
    const to = join(here, 'driver', name);
    if (!existsSync(to)) await download(DRIVER_URL + name, to);
  }
}
mkdirSync(join(here, 'public', 'models'), { recursive: true });
for (const [name, url] of Object.entries(MODELS)) {
  const to = join(here, 'public', 'models', name);
  if (existsSync(to)) continue;
  const cached = join(MODEL_CACHE, name);
  if (existsSync(cached)) copyFileSync(cached, to);
  else await download(url, to);
}
console.log('driver and models ready');
