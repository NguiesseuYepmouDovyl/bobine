'use strict';

// Test E2E headless : fenêtre cachée, vrais boutons, vrai moteur.
// Lancer : npx electron test-main.js

const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');

// Partition isolée : ne touche pas aux préférences/historique de la vraie app.
const TEST_DATA = path.join(require('os').tmpdir(), 'bobine-test-data');
app.setPath('userData', TEST_DATA);

const engine = require('./src/engine');

const TEST_URL = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';
// Accents + émoji pour vérifier l'encodage du chemin de bout en bout.
const TEST_DIR = path.join(require('os').tmpdir(), 'bobine-tést-éàç-🎬');

let win = null;
let driven = false;

function log(...a) { console.log('[TEST]', ...a); }

app.whenReady().then(() => {
  // Repart de zéro : ni fichiers ni historique/préférences d'un run précédent.
  fs.rmSync(TEST_DIR, { recursive: true, force: true });
  fs.mkdirSync(TEST_DIR, { recursive: true });
  fs.rmSync(path.join(TEST_DATA, 'Local Storage'), { recursive: true, force: true });

  // Réutilise le moteur déjà téléchargé par la vraie app.
  const realBin = path.join(process.env.APPDATA, 'Bobine', 'bin', 'yt-dlp.exe');
  const testBin = path.join(TEST_DATA, 'bin', 'yt-dlp.exe');
  fs.mkdirSync(path.dirname(testBin), { recursive: true });
  if (fs.existsSync(realBin) && !fs.existsSync(testBin)) fs.copyFileSync(realBin, testBin);

  win = new BrowserWindow({
    show: false,
    width: 1020, height: 780,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.webContents.on('console-message', (_e, level, message) => {
    console.log('[RENDERER]', level, message);
  });

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.on('did-finish-load', () => {
    if (driven) return;
    driven = true;
    engine.init(status => {
      log('engine status:', JSON.stringify(status));
      win.webContents.send('engine:status', status);
    });
    drive().catch(err => { log('ECHEC:', err.message); app.exit(1); });
  });
});

// Mêmes handlers IPC que main.js
ipcMain.handle('defaults', () => ({ downloadsDir: TEST_DIR, version: 'test' }));
ipcMain.handle('analyze', async (_e, { url, cookies, cookieFile }) => {
  try { return { ok: true, info: await engine.analyze(url, cookies, cookieFile) }; }
  catch (err) { return { ok: false, message: err.message }; }
});
ipcMain.handle('download:start', (_e, opts) =>
  engine.start(opts, p => {
    if (p.status !== 'downloading') log('progress:', JSON.stringify(p));
    win.webContents.send('download:progress', p);
  })
);
ipcMain.handle('download:cancel', (_e, id) => engine.cancel(id));
ipcMain.handle('engine:update', () => engine.checkUpdate());
ipcMain.handle('folder:choose', () => null);
ipcMain.handle('file:chooseCookies', () => null);
ipcMain.handle('shell:showItem', (_e, p) => {
  log('shell:showItem recu:', JSON.stringify(p), 'existe:', fs.existsSync(p));
  shell.showItemInFolder(p);
});
ipcMain.handle('shell:openPath', async (_e, p) => {
  log('shell:openPath recu:', JSON.stringify(p), 'existe:', fs.existsSync(p));
  return '(non exécuté en test)';
});

const js = code => win.webContents.executeJavaScript(code, true);

async function waitFor(expr, label, timeoutMs = 120000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (await js(expr)) return;
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error(`timeout: ${label}`);
}

async function drive() {
  log('attente moteur pret…');
  await waitFor(`!document.querySelector('#btn-analyze').disabled`, 'moteur pret');

  log('analyse de', TEST_URL);
  await js(`document.querySelector('#url').value = ${JSON.stringify(TEST_URL)};
            document.querySelector('#btn-analyze').click(); true`);

  await waitFor(`!document.querySelector('#result').hidden || !document.querySelector('#analyze-error').hidden`, 'analyse');
  const errText = await js(`document.querySelector('#analyze-error').hidden ? '' : document.querySelector('#analyze-error').textContent`);
  if (errText) throw new Error('analyse en erreur: ' + errText);
  log('carte affichee, titre:', await js(`document.querySelector('#video-title').textContent`));

  log('clic Telecharger…');
  await js(`document.querySelector('#btn-download').click(); true`);

  const first = `document.querySelector('#dl-list .dl:first-child')`;
  await waitFor(`${first}.classList.contains('state-done') || ${first}.classList.contains('state-error')`, 'fin du telechargement');
  const stateErr = await js(`${first}.classList.contains('state-error')`);
  if (stateErr) {
    log('TELECHARGEMENT EN ERREUR:', await js(`${first}.querySelector('.dl-status').textContent`));
    app.exit(1);
    return;
  }

  const actionsHidden = await js(`${first}.querySelector('.dl-actions').hidden`);
  log('etat: done. actions cachees ?', actionsHidden);

  log('clic "Afficher dans le dossier"…');
  await js(`${first}.querySelector('.act-show').click(); true`);
  await new Promise(r => setTimeout(r, 1500));

  log('clic "Lire"…');
  await js(`${first}.querySelector('.act-open').click(); true`);
  await new Promise(r => setTimeout(r, 1000));

  log('FIN DU TEST');
  setTimeout(() => app.exit(0), 1500);
}
