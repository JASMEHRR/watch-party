// Records tools/promo/cast.html into clips: node tools/promo/footage.mjs <outDir>. Needs ffmpeg.
import { launch } from '../../tests/helpers.mjs';
import { spawn } from 'child_process';
import { mkdirSync } from 'fs';
import { pathToFileURL } from 'url';
const out = process.argv[2] ?? 'promo-out';
mkdirSync(out, { recursive: true });
const page0 = pathToFileURL('tools/promo/cast.html').href;
const b = await launch();
async function clip(query, w, h, secs, fps, args) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto(`${page0}?${query}`);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = 0; i < secs * fps; i++) {
    await p.evaluate((t) => void window.draw(t), i / fps);
    const shot = await p.screenshot({ type: 'jpeg', quality: 92 });
    if (!ff.stdin.write(shot)) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  await p.close();
}
await Promise.all([
  ...[0, 1, 2, 3].map((i) => clip(`who=${i}`, 640, 360, 14, 15, ['-c:v', 'mjpeg', '-q:v', '4', `${out}/cam${i}.mjpeg`])),
  clip('film=1', 1280, 720, 30, 24, ['-f', 'lavfi', '-i', 'anoisesrc=color=brown:amplitude=0.05', '-shortest', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', `${out}/The Night Crossing.mp4`]),
]);
await b.close();
