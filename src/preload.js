const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('flare', {
  call: (method, ...args) => ipcRenderer.invoke('call', method, args),
  on: (event, cb) => {
    const fn = (_e, payload) => cb(payload);
    ipcRenderer.on(event, fn);
    return () => ipcRenderer.removeListener(event, fn);
  },
});
