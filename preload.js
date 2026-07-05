'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  defaults: () => ipcRenderer.invoke('defaults'),
  analyze: (url, cookies, cookieFile) => ipcRenderer.invoke('analyze', { url, cookies, cookieFile }),
  chooseCookiesFile: () => ipcRenderer.invoke('file:chooseCookies'),
  startDownload: opts => ipcRenderer.invoke('download:start', opts),
  cancelDownload: id => ipcRenderer.invoke('download:cancel', id),
  checkUpdate: () => ipcRenderer.invoke('engine:update'),
  chooseFolder: () => ipcRenderer.invoke('folder:choose'),
  showItem: p => ipcRenderer.invoke('shell:showItem', p),
  openPath: p => ipcRenderer.invoke('shell:openPath', p),
  onEngineStatus: cb => ipcRenderer.on('engine:status', (_e, s) => cb(s)),
  onProgress: cb => ipcRenderer.on('download:progress', (_e, p) => cb(p))
});
