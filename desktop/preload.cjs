// The only doors between the window and the rest of the computer.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('opiApp', {
  cameraState: () => ipcRenderer.invoke('camera:state'),
  installCamera: () => ipcRenderer.invoke('camera:install'),
  removeCamera: () => ipcRenderer.invoke('camera:remove'),
  openCamera: (width, height) => ipcRenderer.invoke('camera:open', width, height),
  sendFrame: (frame) => ipcRenderer.send('camera:frame', frame),
  openLink: (url) => ipcRenderer.invoke('open:link', url),
  proList: () => ipcRenderer.invoke('pro:list'),
  onShortcut: (fn) => ipcRenderer.on('shortcut', (_e, action) => fn(action)),
});
