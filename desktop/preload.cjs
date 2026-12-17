// The only doors between the window and the rest of the computer.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('opiApp', {
  cameraState: () => ipcRenderer.invoke('camera:state'),
  installCamera: () => ipcRenderer.invoke('camera:install'),
  removeCamera: () => ipcRenderer.invoke('camera:remove'),
  openCamera: (width, height) => ipcRenderer.invoke('camera:open', width, height),
  sendFrame: (frame) => ipcRenderer.send('camera:frame', frame),
  platform: process.platform,
  obsState: () => ipcRenderer.invoke('obs:state'),
  obsStart: () => ipcRenderer.invoke('obs:start'),
  openLink: (url) => ipcRenderer.invoke('open:link', url),
  proList: () => ipcRenderer.invoke('pro:list'),
  onShortcut: (fn) => ipcRenderer.on('shortcut', (_e, action) => fn(action)),
  onBridgeCall: (fn) =>
    ipcRenderer.on('bridge:call', async (_e, { id, cmd, args }) => {
      try {
        ipcRenderer.send('bridge:reply', id, true, await fn(cmd, args));
      } catch (err) {
        ipcRenderer.send('bridge:reply', id, false, String((err && err.message) || err));
      }
    }),
  jarvis: (cmd, args) => ipcRenderer.invoke('jarvis:call', cmd, args),
  workspaces: {
    list: () => ipcRenderer.invoke('ws:list'),
    windows: () => ipcRenderer.invoke('ws:windows'),
    saveNow: (name, extras) => ipcRenderer.invoke('ws:save-now', name, extras),
    setItems: (id, items) => ipcRenderer.invoke('ws:set-items', id, items),
    remove: (id) => ipcRenderer.invoke('ws:remove', id),
    open: (id) => ipcRenderer.invoke('ws:open', id),
    testMove: (title, rect) => ipcRenderer.invoke('ws:test-move', title, rect),
  },
  pointer: {
    aim: (x, y) => ipcRenderer.send('pointer:aim', x, y),
    release: () => ipcRenderer.send('pointer:release'),
    freeze: (ms) => ipcRenderer.send('pointer:freeze', ms),
    button: (which, down) => ipcRenderer.send('pointer:button', which, down),
    scroll: (n) => ipcRenderer.send('pointer:scroll', n),
    state: () => ipcRenderer.invoke('pointer:state'),
  },
});
