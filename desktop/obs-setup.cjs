// Sets OBS up for the OnePieceIt Zoom camera: a "OnePieceIt" profile (1280 x 720, 30 fps) and a "OnePieceIt" scene
// that captures the app's clean output window. Runs each time the Zoom camera starts; it only ever adds its own
// profile and scene, and leaves anyone's existing OBS settings alone.
const { existsSync, mkdirSync, writeFileSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const { dirname, join } = require('node:path');

const ini = (o) => Object.entries(o).map(([k, v]) => `[${k}]\n` + Object.entries(v).map(([a, b]) => `${a}=${b}`).join('\n')).join('\n\n') + '\n';
function put(p, text, keep = false) {
  if (keep && existsSync(p)) return;
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
}

/** dir: the OBS folder (with bin\64bit\obs64.exe). title: the window OBS captures. Returns the settings folder. */
function setupObs(dir, title, appData = process.env.APPDATA || '', mac = false) {
  // OBS outside Program Files keeps its settings next to itself (portable), so nothing lands on C. A Mac's OBS keeps
  // them in ~/Library/Application Support (appData there).
  const portable = !mac && !/\\Program Files/i.test(dir);
  if (portable) put(join(dir, 'portable_mode.txt'), '', true);
  const conf = portable ? join(dir, 'config', 'obs-studio') : join(appData, 'obs-studio');
  // A first start without these shows OBS's setup wizard; existing ones are someone's own and stay.
  const first = { General: { FirstRun: 'true', LastVersion: String((33 << 24) | 3) }, BasicWindow: { SysTrayEnabled: 'true', SysTrayMinimizeToTray: 'true' } };
  put(join(conf, 'global.ini'), ini(first), true);
  put(join(conf, 'user.ini'), ini(first), true);
  put(join(conf, 'basic', 'profiles', 'OnePieceIt', 'basic.ini'), ini({
    General: { Name: 'OnePieceIt' },
    Video: { BaseCX: 1280, BaseCY: 720, OutputCX: 1280, OutputCY: 720, FPSType: 0, FPSCommon: 30 },
  }));
  const capture = randomUUID();
  put(join(conf, 'basic', 'scenes', 'OnePieceIt.json'), JSON.stringify({
    name: 'OnePieceIt',
    current_scene: 'OnePieceIt',
    current_program_scene: 'OnePieceIt',
    scene_order: [{ name: 'OnePieceIt' }],
    sources: [
      {
        id: 'scene', versioned_id: 'scene', name: 'OnePieceIt', uuid: randomUUID(), enabled: true,
        settings: { id_counter: 1, custom_size: false, items: [{
          name: 'OnePieceIt picture', source_uuid: capture, visible: true, locked: true, id: 1,
          pos: { x: 0, y: 0 }, rot: 0, scale: { x: 1, y: 1 }, align: 5,
          bounds_type: 2, bounds_align: 0, bounds: { x: 1280, y: 720 }, crop_left: 0, crop_top: 0, crop_right: 0, crop_bottom: 0,
        }] },
      },
      mac
        ? {
            // macOS screen capture, set to one window. Which window is picked once in OBS (window ids are not known ahead).
            id: 'screen_capture', versioned_id: 'screen_capture', name: 'OnePieceIt picture', uuid: capture, enabled: true,
            settings: { type: 1, show_cursor: false, show_hidden_windows: false },
          }
        : {
            id: 'window_capture', versioned_id: 'window_capture', name: 'OnePieceIt picture', uuid: capture, enabled: true,
            // method 2: Windows 10+ capture, which works while the window is behind others; priority 1: exact title.
            settings: { window: `${title}:Chrome_WidgetWin_1:electron.exe`, method: 2, priority: 1, cursor: false, client_area: true, compatibility: false },
          },
    ],
    groups: [], quick_transitions: [], transitions: [], saved_projectors: [],
    current_transition: 'Fade', transition_duration: 300, preview_locked: false, scaling_enabled: false, modules: {},
  }, null, 2));
  return conf;
}

module.exports = { setupObs };
