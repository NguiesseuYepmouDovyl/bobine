'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const engine = require('./src/engine');

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1020,
    height: 780,
    minWidth: 780,
    minHeight: 620,
    backgroundColor: '#12151d',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#12151d', symbolColor: '#8b94a8', height: 44 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // Les liens externes s'ouvrent dans le navigateur, jamais dans l'app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.setAppUserModelId('com.dovyl.bobine');

app.whenReady().then(() => {
  createWindow();
  win.webContents.on('did-finish-load', () => {
    engine.init(status => win?.webContents.send('engine:status', status));
  });
});

app.on('window-all-closed', () => {
  engine.killAll();
  app.quit();
});

ipcMain.handle('defaults', () => ({
  downloadsDir: app.getPath('downloads'),
  version: app.getVersion()
}));

ipcMain.handle('analyze', async (_e, { url, cookies, cookieFile }) => {
  try {
    return { ok: true, info: await engine.analyze(url, cookies, cookieFile) };
  } catch (err) {
    return { ok: false, message: err.message };
  }
});

ipcMain.handle('file:chooseCookies', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Choisir un fichier cookies.txt',
    filters: [{ name: 'Fichier cookies', extensions: ['txt'] }],
    properties: ['openFile']
  });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('download:start', (_e, opts) => {
  return engine.start(opts, progress => win?.webContents.send('download:progress', progress));
});

ipcMain.handle('download:cancel', (_e, id) => engine.cancel(id));

ipcMain.handle('engine:update', () => engine.checkUpdate());

ipcMain.handle('folder:choose', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('shell:showItem', (_e, p) => {
  console.log('[shell] showItem:', JSON.stringify(p), 'existe:', require('fs').existsSync(p));
  shell.showItemInFolder(p);
});
ipcMain.handle('shell:openPath', async (_e, p) => {
  const err = await shell.openPath(p);
  console.log('[shell] openPath:', JSON.stringify(p), 'erreur:', err || '(aucune)');
  return err;
});
