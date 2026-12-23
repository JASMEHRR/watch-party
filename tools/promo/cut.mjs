// Puts the walkthrough together from tour.mjs: node tools/promo/cut.mjs <workDir> <out.mp4>
// Captions and cards are drawn as pictures in a browser, the music is made here, and ffmpeg joins it all.
import { launch } from '../../tests/helpers.mjs';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { readFileSync, writeFileSync } from 'fs';

const [work, outFile] = process.argv.slice(2);
const { scenes, frames, phoneFrom } = JSON.parse(readFileSync(`${work}/scenes.json`, 'utf8'));
const W = 1920;
const H = 1080;
const FPS = 30;
const FADE = 0.4;

// What each scene says, and which seconds of it to keep. Speed above 1 hurries the waiting along.
const CUT = {
  start: { say: 'Name your room and open it. No account, nothing to install.', speed: 1 },
  friends: { say: 'Send the link. Friends join from any browser.', speed: 1.1, last: 8 },
  knock: { say: 'Keep a waiting room on, and decide who comes in.', speed: 1.05 },
  blur: { say: 'Blur your room, or sit somewhere else.', speed: 1.05 },
  film: { say: 'Press play. A laptop and a phone, on the same second.', speed: 1 },
  react: { say: 'Chat and react without covering the film.', speed: 1.3 },
  home: { say: 'Open the TV home for films, games and your own apps.', speed: 1.4 },
  pool: { say: 'Stay for a game, with everyone’s camera beside it.', speed: 1, last: 6.2 },
  music: { say: 'Or put a record on, with the words beside it.', speed: 1 },
  views: { say: 'Pick the view you want to sit in.', speed: 1.2 },
};
const exec = promisify(execFile);
const run = (args) => exec('ffmpeg', ['-y', '-loglevel', 'error', ...args]);

// ---------- Pictures ----------
const browser = await launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
const css = `*{box-sizing:border-box}body{margin:0;width:${W}px;height:${H}px;font-family:'Segoe UI Variable Display','Segoe UI',sans-serif;color:#fff}`;
for (const [name, c] of Object.entries(CUT)) {
  await page.setContent(`<style>${css}p{position:absolute;left:50%;bottom:54px;translate:-50% 0;margin:0;padding:20px 38px 24px;border-radius:26px;background:rgba(8,14,36,.82);border:1.5px solid rgba(255,255,255,.3);font-size:44px;font-weight:650;letter-spacing:-.01em;white-space:nowrap;box-shadow:0 20px 50px rgba(0,0,0,.4)}</style><p>${c.say}</p>`);
  await page.screenshot({ path: `${work}/say-${name}.png`, omitBackground: true });
}
// The phone's glass frame, and the hole the film shows through
await page.setViewportSize({ width: 390, height: 780 });
await page.setContent(`<style>body{margin:0;background:#000}i{position:absolute;inset:12px;border-radius:44px;background:#fff}</style><i></i>`);
await page.screenshot({ path: `${work}/phone-mask.png` });
await page.setContent(`<style>body{margin:0}i{position:absolute;inset:0;border-radius:56px;border:13px solid #0b1226;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.35)}</style><i></i>`);
await page.screenshot({ path: `${work}/phone-frame.png`, omitBackground: true });
await page.setViewportSize({ width: W, height: H });
const logo = readFileSync('index.html', 'utf8').match(/<link rel="icon"[^>]*href="([^"]+)"/)?.[1] ?? '';
const card = (big, small) => `<style>${css}body{display:grid;place-content:center;padding-bottom:250px;justify-items:center;text-align:center;gap:26px}img{width:150px;height:150px;border-radius:36px}h1{margin:0;font-size:124px;line-height:1.02;font-weight:750;letter-spacing:-.035em;text-shadow:0 6px 40px rgba(0,10,40,.55)}p{margin:0;font-size:46px;font-weight:600;text-shadow:0 3px 20px rgba(0,10,40,.6)}</style>${logo.startsWith('data:') ? `<img src="${logo}">` : ''}<h1>${big}</h1><p>${small}</p>`;
await page.setContent(card('Movie night,<br>everyone on board', 'OnePieceIt, in about a minute'));
await page.screenshot({ path: `${work}/card-open.png`, omitBackground: true });
await page.setContent(card('Lights down.<br>Who’s coming?', 'Free for up to 6 people at onepieceit.vercel.app'));
await page.screenshot({ path: `${work}/card-end.png`, omitBackground: true });

// The cards sit on the site's own moving scenes
async function backdrop(id, secs, name) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
  await p.addInitScript((t) => {
    localStorage.setItem('opi-been', '1');
    localStorage.setItem('opi-theme', t);
  }, id);
  await p.goto('http://localhost:4173/');
  await p.addStyleTag({ content: '#lobby,#toasts{display:none!important}' });
  await p.waitForTimeout(600);
  const cdp = await p.context().newCDPSession(p);
  const shots = [];
  cdp.on('Page.screencastFrame', (f) => {
    const file = `${work}/${name}-${String(shots.length).padStart(4, '0')}.jpg`;
    writeFileSync(file, Buffer.from(f.data, 'base64'));
    shots.push({ file, t: f.metadata.timestamp });
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => undefined);
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92 });
  await p.waitForTimeout(secs * 1000 + 300);
  await cdp.send('Page.stopScreencast');
  await p.close();
  return shots;
}
const [openShots, endShots] = await Promise.all([backdrop('voyage', 4, 'open'), backdrop('night', 5.5, 'end')]);
await browser.close();

// ---------- Clips ----------
/** Frames came in at their own pace: hold each one until the next. */
function list(file, shots, from, to, speed = 1) {
  const kept = shots.filter((s) => s.t >= from - 0.4 && s.t <= to);
  const lines = [];
  kept.forEach((s, i) => {
    const a = Math.max(from, s.t);
    const b = Math.min(to, kept[i + 1]?.t ?? to);
    if (b > a) lines.push(`file '${s.file}'`, `duration ${((b - a) / speed).toFixed(4)}`);
  });
  lines.push(`file '${kept.at(-1).file}'`);
  writeFileSync(file, lines.join('\n'));
  return (to - from) / speed;
}
const shotsOf = (tag) => (frames[tag] ?? []).map((t, i) => ({ t, file: `${work}/${tag}/${String(i).padStart(5, '0')}.jpg` }));
const main = shotsOf('main');
const retake = shotsOf('retake');
const phone = shotsOf('phone');
const enc = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(FPS)];
const fit = `scale=${W}:${H}:flags=lanczos,setsar=1,fps=${FPS}`;
const clips = [];
const jobs = [];
function cardClip(name, shots, secs, png) {
  const len = list(`${work}/${name}.txt`, shots, shots[0].t, Math.min(shots.at(-1).t, shots[0].t + secs));
  jobs.push(['-f', 'concat', '-safe', '0', '-i', `${work}/${name}.txt`, '-loop', '1', '-t', String(len), '-i', png, '-filter_complex', `[0]${fit}[v];[1]format=rgba,fade=in:st=0.25:d=0.5:alpha=1[t];[v][t]overlay=shortest=1[o]`, '-map', '[o]', '-t', String(len), ...enc, `${work}/c-${name}.mp4`]);
  clips.push({ file: `${work}/c-${name}.mp4`, len });
}
cardClip('open', openShots, 3.8, `${work}/card-open.png`);
for (const s of scenes) {
  const { speed } = CUT[s.name];
  // Waiting for people to connect takes as long as it takes: keep the end of it
  if (CUT[s.name].last) s.from = Math.max(s.from, s.to - CUT[s.name].last);
  const len = list(`${work}/${s.name}.txt`, s.tag === 'retake' ? retake : main, s.from, s.to, speed);
  const inputs = ['-f', 'concat', '-safe', '0', '-i', `${work}/${s.name}.txt`, '-loop', '1', '-t', String(len), '-i', `${work}/say-${s.name}.png`];
  let graph = `[0]${fit}[v0];`;
  if (s.name === 'film') {
    list(`${work}/film-phone.txt`, phone, phoneFrom, phoneFrom + s.to - s.from);
    inputs.push('-f', 'concat', '-safe', '0', '-i', `${work}/film-phone.txt`, '-loop', '1', '-t', String(len), '-i', `${work}/phone-mask.png`, '-loop', '1', '-t', String(len), '-i', `${work}/phone-frame.png`);
    graph += `[2]fps=${FPS},scale=366:-2,crop=366:min(ih\\,756):0:0,pad=390:780:12:12,setsar=1,format=rgba[p];[3]format=gray,scale=390:780[m];[p][m]alphamerge[pm];[pm][4]overlay[ph];[v0][ph]overlay=x='70-(1-min(1\\,t/0.7))*(1-min(1\\,t/0.7))*520':y=190:eof_action=repeat[v];`;
  } else graph += '[v0]null[v];';
  graph += `[1]format=rgba,fade=in:st=0.35:d=0.35:alpha=1,fade=out:st=${(len - 0.7).toFixed(2)}:d=0.3:alpha=1[t];[v][t]overlay=shortest=1[o]`;
  jobs.push([...inputs, '-filter_complex', graph, '-map', '[o]', '-t', String(len), ...enc, `${work}/c-${s.name}.mp4`]);
  clips.push({ file: `${work}/c-${s.name}.mp4`, len });
}
cardClip('end', endShots, 5.2, `${work}/card-end.png`);
// Three at a time
await Promise.all([0, 1, 2].map(async () => {
  for (let j = jobs.shift(); j; j = jobs.shift()) await run(j);
}));

// ---------- Music: slow chords, a soft pluck and a heartbeat of bass, made from nothing ----------
const total = clips.reduce((n, c) => n + c.len, 0) - FADE * (clips.length - 1);
const RATE = 44100;
const n = Math.ceil(total * RATE);
const L = new Float32Array(n);
const R = new Float32Array(n);
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const beat = 60 / 84;
const chords = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 60, 64], [55, 59, 62, 67]];
function note(at, secs, f, vol, pan, attack, kind) {
  const from = Math.floor(at * RATE);
  const to = Math.min(n, from + Math.floor(secs * RATE));
  for (let i = from; i < to; i++) {
    const t = (i - from) / RATE;
    const env = kind === 'pluck' ? Math.exp(-t * 4.2) * Math.min(1, t * 240) : Math.min(1, t / attack) * Math.min(1, (secs - t) / 0.9);
    const w = 2 * Math.PI * f * t;
    const v = (kind === 'pluck' ? Math.sin(w) + 0.35 * Math.sin(2 * w) * Math.exp(-t * 9) + 0.12 * Math.sin(3 * w) * Math.exp(-t * 14) : Math.sin(w + 0.4 * Math.sin(t * 1.1)) + 0.25 * Math.sin(2.003 * w) + 0.1 * Math.sin(3.01 * w)) * env * vol;
    L[i] += v * (1 - pan);
    R[i] += v * pan;
  }
}
for (let bar = 0; bar * beat * 4 < total; bar++) {
  const at = bar * beat * 4;
  const c = chords[bar % 4];
  c.forEach((m, i) => note(at, beat * 4 + 0.8, hz(m), 0.05, 0.35 + i * 0.1, 0.7, 'pad'));
  for (const b of [0, 1.5, 2.5]) note(at + b * beat, 0.9, hz(c[0] - 12), 0.13, 0.5, 0.01, 'pluck');
  if (bar > 0) [0, 2, 1, 3, 2, 1, 3, 2].forEach((k, i) => (i + bar) % 5 && note(at + (i * beat) / 2, 1.1, hz(c[k] + 12), 0.075, i % 2 ? 0.68 : 0.32, 0.01, 'pluck'));
}
const wav = Buffer.alloc(44 + n * 4);
wav.write('RIFF', 0);
wav.writeUInt32LE(36 + n * 4, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(RATE, 24);
wav.writeUInt32LE(RATE * 4, 28);
wav.writeUInt16LE(4, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(n * 4, 40);
for (let i = 0; i < n; i++) {
  wav.writeInt16LE(Math.round(Math.tanh(L[i]) * 30000), 44 + i * 4);
  wav.writeInt16LE(Math.round(Math.tanh(R[i]) * 30000), 46 + i * 4);
}
writeFileSync(`${work}/music.wav`, wav);

// ---------- Join ----------
let graph = '';
let last = '0';
let at = 0;
clips.forEach((c, i) => {
  if (!i) return;
  at += clips[i - 1].len - FADE;
  graph += `[${last}][${i}]xfade=transition=fade:duration=${FADE}:offset=${at.toFixed(3)}[x${i}];`;
  last = `x${i}`;
});
graph += `[${clips.length}]aecho=0.8:0.6:60|110:0.22|0.14,afade=in:d=1.2,afade=out:st=${(total - 2.4).toFixed(2)}:d=2.4,loudnorm=I=-20:TP=-2[a]`;
await run([...clips.flatMap((c) => ['-i', c.file]), '-i', `${work}/music.wav`, '-filter_complex', graph, '-map', `[${last}]`, '-map', '[a]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '24', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '112k', '-t', total.toFixed(2), '-movflags', '+faststart', outFile]);
console.log(`${total.toFixed(1)} seconds`);
