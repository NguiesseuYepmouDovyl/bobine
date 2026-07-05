'use strict';

// Génère docs/screenshot.png : fenêtre invisible, vrai téléchargement,
// capture du rendu via capturePage (rien n'apparaît à l'écran).
// Lancer : npx electron shoot-screenshot.js

const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const TEST_DATA = path.join(os.tmpdir(), 'bobine-test-data');
app.setPath('userData', TEST_DATA);

const engine = require('./src/engine');

const URL_VIDEO = 'https://www.youtube.com/watch?v=YE7VzlLtp-4'; // Big Buck Bunny
const DL_DIR = path.join(os.tmpdir(), 'bobine-shot-dl');
const OUT = path.join(__dirname, 'docs', 'screenshot.png');

let win = null;
let driven = false;

function log(...a) { console.log('[SHOT]', ...a); }

app.whenReady().then(() => {
  fs.rmSync(DL_DIR, { recursive: true, force: true });
  fs.mkdirSync(DL_DIR, { recursive: true });
  fs.mkdirSync(path.join(__dirname, 'docs'), { recursive: true });
  fs.rmSync(path.join(TEST_DATA, 'Local Storage'), { recursive: true, force: true });

  const realBin = path.join(process.env.APPDATA, 'Bobine', 'bin', 'yt-dlp.exe');
  const testBin = path.join(TEST_DATA, 'bin', 'yt-dlp.exe');
  fs.mkdirSync(path.dirname(testBin), { recursive: true });
  if (fs.existsSync(realBin) && !fs.existsSync(testBin)) fs.copyFileSync(realBin, testBin);

  win = new BrowserWindow({
    show: false,
    // Le rendu est plafonné à ~1344 px de haut : zoom x1,35 pour tout faire tenir.
    width: 1431, height: 1344,
    backgroundColor: '#12151d',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      offscreen: true
    }
  });

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.on('did-finish-load', () => {
    if (driven) return;
    driven = true;
    win.webContents.setZoomFactor(1.35);
    engine.init(status => win.webContents.send('engine:status', status));
    drive().catch(err => { log('ECHEC:', err.message); app.exit(1); });
  });
});

ipcMain.handle('defaults', () => ({ downloadsDir: DL_DIR, version: 'shot' }));
ipcMain.handle('analyze', async (_e, { url, cookies, cookieFile }) => {
  try { return { ok: true, info: await engine.analyze(url, cookies, cookieFile) }; }
  catch (err) { return { ok: false, message: err.message }; }
});
ipcMain.handle('download:start', (_e, opts) =>
  engine.start(opts, p => win.webContents.send('download:progress', p))
);
ipcMain.handle('download:cancel', (_e, id) => engine.cancel(id));
ipcMain.handle('engine:update', () => engine.checkUpdate());
ipcMain.handle('folder:choose', () => null);
ipcMain.handle('file:chooseCookies', () => null);
ipcMain.handle('shell:showItem', () => {});
ipcMain.handle('shell:openPath', () => {});

const js = code => win.webContents.executeJavaScript(code, true);

async function waitFor(expr, label, timeoutMs = 180000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (await js(expr)) return;
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error(`timeout: ${label}`);
}

async function drive() {
  log('attente moteur…');
  await waitFor(`!document.querySelector('#btn-analyze').disabled`, 'moteur pret');

  log('analyse…');
  await js(`document.querySelector('#url').value = ${JSON.stringify(URL_VIDEO)};
            document.querySelector('#btn-analyze').click(); true`);
  await waitFor(`!document.querySelector('#result').hidden`, 'analyse');
  await waitFor(`document.querySelector('#thumb').classList.contains('loaded')`, 'miniature', 20000).catch(() => {});

  log('telechargement 480p…');
  await js(`[...document.querySelectorAll('#quality button')].find(b => b.textContent === '480p').click();
            document.querySelector('#btn-download').click(); true`);
  await waitFor(`document.querySelector('#dl-list .dl:first-child').classList.contains('state-done')`, 'fin');

  // Cosmétique : chemin plus lisible dans l'image que le dossier temporaire.
  await js(`document.querySelector('#folder-path').textContent = 'C:\\\\Users\\\\Dovyl\\\\Videos'; true`);
  await new Promise(r => setTimeout(r, 1800)); // animations posées

  const img = await win.webContents.capturePage();
  fs.writeFileSync(OUT, img.toPNG());
  log('capture ecrite:', OUT, img.getSize());

  fs.rmSync(DL_DIR, { recursive: true, force: true });
  setTimeout(() => app.exit(0), 500);
}
