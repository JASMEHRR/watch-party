// Builds the OnePieceIt Camera FX browser extension into extension/build and zips it into extension/release.
// Usage: node extension/build.mjs [--test]   (--test also runs it on localhost pages, for tests/extension.mjs)
import { build } from 'vite';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const out = join(here, 'build');
const test = process.argv.includes('--test');
const VERSION = '1.2.0';
const MODELS = {
  'selfie_segmenter.tflite':
    'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite',
  'gesture_recognizer.task':
    'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task',
};
const CACHE = 'E:/cache/opi-models';
const SITES = [
  'https://meet.google.com/*',
  'https://teams.microsoft.com/*',
  'https://teams.live.com/*',
  'https://teams.cloud.microsoft/*',
  'https://*.zoom.us/*',
  'https://discord.com/*',
  'https://whereby.com/*',
  'https://meet.jit.si/*',
  ...(test ? ['http://localhost/*', 'http://127.0.0.1/*'] : []),
];

async function bundle(entry, file) {
  await build({
    configFile: false,
    root,
    logLevel: 'warn',
    define: { __OPI_EXT__: 'true' },
    resolve: { alias: [{ find: /^\.\/visionthread$/, replacement: join(here, 'src', 'novisionthread.ts') }] },
    build: {
      target: 'es2022',
      outDir: out,
      emptyOutDir: false,
      copyPublicDir: false,
      minify: true,
      lib: { entry: join(here, 'src', entry), formats: ['iife'], name: 'opiFx', fileName: () => file },
    },
  });
}

async function model(name, url) {
  mkdirSync(CACHE, { recursive: true });
  const path = join(CACHE, name);
  if (!existsSync(path)) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Downloading ${name} failed: ${res.status}`);
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  }
  return path;
}

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'vendor'), { recursive: true });
await bundle('content.ts', 'content.js');
await bundle('popup.ts', 'popup.js');
if (existsSync(join(out, 'assets'))) throw new Error('The extension bundle pulled in site assets; it should not.');

for (const f of readdirSync(join(here, 'static'), { recursive: true, withFileTypes: true })) {
  if (!f.isFile()) continue;
  const from = join(f.parentPath ?? f.path, f.name);
  const to = join(out, from.slice(join(here, 'static').length + 1));
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}
const wasm = join(root, 'node_modules/@mediapipe/tasks-vision/wasm');
copyFileSync(join(wasm, 'vision_wasm_internal.js'), join(out, 'vendor/vision_wasm_internal.js'));
copyFileSync(join(wasm, 'vision_wasm_internal.wasm'), join(out, 'vendor/vision_wasm_internal.wasm'));
for (const [name, url] of Object.entries(MODELS)) copyFileSync(await model(name, url), join(out, 'vendor', name));

const manifest = {
  manifest_version: 3,
  name: 'OnePieceIt Camera FX',
  version: VERSION,
  description: 'Vanish from your camera in Meet, Teams, Zoom and more: crows, smoke and a log swap, set off by hand signs.',
  icons: { 16: 'icons/icon16.png', 48: 'icons/icon48.png', 128: 'icons/icon128.png' },
  action: { default_popup: 'popup.html', default_icon: { 16: 'icons/icon16.png', 48: 'icons/icon48.png' } },
  background: { service_worker: 'background.js' },
  permissions: ['storage'],
  host_permissions: ['https://onepieceit.vercel.app/*'],
  commands: {
    'toggle-vanish': { suggested_key: { default: 'Alt+Shift+V' }, description: 'Vanish or come back' },
    'toggle-afterimage': { suggested_key: { default: 'Alt+Shift+2' }, description: 'Afterimage on or off' },
    'toggle-figure': { suggested_key: { default: 'Alt+Shift+3' }, description: 'Hand figure on or off' },
  },
  content_scripts: [
    { matches: SITES, js: ['page.js'], run_at: 'document_start', world: 'MAIN', all_frames: true },
    { matches: SITES, js: ['vendor/vision_wasm_internal.js', 'content.js'], run_at: 'document_start', all_frames: true },
  ],
  web_accessible_resources: [{ resources: ['vendor/*'], matches: SITES }],
};
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));

if (!test) {
  const rel = join(here, 'release');
  mkdirSync(rel, { recursive: true });
  // One name for every version, so the site's download link always gets the newest.
  const zip = join(rel, 'onepieceit-camera-fx.zip');
  rmSync(zip, { force: true });
  // Windows' own tar makes zip files. Name the top-level files one by one: packing '.' puts './' in front of every
  // path, and the zip opener built into Windows calls such a file invalid.
  execFileSync('C:/Windows/System32/tar.exe', ['-a', '-c', '-f', zip, '-C', out, ...readdirSync(out)]);
  console.log('zip:', zip);
}
console.log('built:', out, test ? '(test)' : '');
