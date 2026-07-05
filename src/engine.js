'use strict';

// Moteur de téléchargement : gère le binaire yt-dlp (téléchargement initial,
// mise à jour) et les processus d'analyse / de téléchargement.

const { spawn, execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { app } = require('electron');

const YTDLP_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe';

let ffmpegPath = require('ffmpeg-static');
if (ffmpegPath && ffmpegPath.includes('app.asar')) {
  ffmpegPath = ffmpegPath.replace('app.asar', 'app.asar.unpacked');
}

// Force la sortie UTF-8 du binaire yt-dlp (PyInstaller) sous Windows.
const SPAWN_ENV = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' };

const jobs = new Map(); // id -> { proc, cancelled }

function binDir() {
  return path.join(app.getPath('userData'), 'bin');
}

function ytdlpPath() {
  return path.join(binDir(), 'yt-dlp.exe');
}

async function init(onStatus) {
  const exe = ytdlpPath();
  await fsp.mkdir(binDir(), { recursive: true });

  if (!fs.existsSync(exe)) {
    onStatus({ state: 'downloading', pct: 0 });
    try {
      await downloadFile(YTDLP_URL, exe, pct => onStatus({ state: 'downloading', pct }));
    } catch (err) {
      onStatus({ state: 'error', message: `Impossible de télécharger le moteur : ${err.message}` });
      return;
    }
  }

  let version = '';
  try {
    version = (await run(exe, ['--version'])).trim();
  } catch {
    // Binaire corrompu : on le supprime pour retenter au prochain démarrage.
    await fsp.unlink(exe).catch(() => {});
    onStatus({ state: 'error', message: 'Moteur corrompu, relancez l’application.' });
    return;
  }
  onStatus({ state: 'ready', version });

  // Mise à jour silencieuse en arrière-plan (les extracteurs évoluent souvent).
  execFile(exe, ['-U'], { env: SPAWN_ENV, windowsHide: true }, () => {});
}

async function downloadFile(url, dest, onPct) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0;
  let received = 0;
  const tmp = dest + '.part';
  const body = Readable.fromWeb(res.body);
  body.on('data', chunk => {
    received += chunk.length;
    if (total) onPct(Math.round((received / total) * 100));
  });
  await pipeline(body, fs.createWriteStream(tmp));
  await fsp.rename(tmp, dest);
}

function run(exe, args) {
  return new Promise((resolve, reject) => {
    execFile(exe, args, { env: SPAWN_ENV, windowsHide: true, maxBuffer: 256 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error(cleanError(stderr) || err.message));
      else resolve(stdout);
    });
  });
}

function cleanError(stderr) {
  if (!stderr) return '';
  const lines = stderr.split(/\r?\n/).filter(l => l.startsWith('ERROR:'));
  const last = lines[lines.length - 1] || stderr.trim().split(/\r?\n/).pop() || '';
  const msg = last.replace(/^ERROR:\s*(\[[^\]]+\]\s*)?/, '').slice(0, 300);
  return frenchHint(msg);
}

// Traduit les erreurs d'authentification en conseil actionnable.
function frenchHint(msg) {
  if (/NSFW tweet/i.test(msg)) {
    return 'Cette vidéo X est réservée aux comptes connectés (contenu sensible). '
      + 'Connecte-toi à X dans ton navigateur, puis dans Réglages ⚙ choisis ce navigateur '
      + 'ou importe un fichier cookies.txt.';
  }
  if (/sign in|log ?in|logged[- ]?in|authentication|use --cookies|account|age[- ]?restrict|private/i.test(msg)) {
    return `${msg} — Cette vidéo demande d’être connecté au site : configure les cookies dans Réglages ⚙ (navigateur ou fichier cookies.txt).`;
  }
  if (/could not.*decrypt|DPAPI|app.?bound/i.test(msg)) {
    return 'Impossible de lire les cookies de ce navigateur (protection Windows). '
      + 'Utilise plutôt Firefox, ou importe un fichier cookies.txt dans les Réglages ⚙.';
  }
  return msg;
}

function cookieArgs(cookies, cookieFile) {
  if (cookieFile) return ['--cookies', cookieFile];
  return cookies && cookies !== 'none' ? ['--cookies-from-browser', cookies] : [];
}

async function analyze(url, cookies, cookieFile) {
  // --encoding utf-8 : sans lui, yt-dlp émet la page de code Windows (cp1252)
  // dans le tube et les titres/chemins accentués sont corrompus.
  const args = ['-J', '--encoding', 'utf-8', '--no-playlist', '--no-warnings', ...cookieArgs(cookies, cookieFile), url];
  const out = await run(ytdlpPath(), args);
  const info = JSON.parse(out);

  const heights = [...new Set(
    (info.formats || [])
      .filter(f => f.vcodec && f.vcodec !== 'none' && f.height)
      .map(f => f.height)
  )].sort((a, b) => b - a);

  return {
    title: info.title || url,
    thumbnail: info.thumbnail || null,
    duration: info.duration || null,
    uploader: info.uploader || info.channel || null,
    site: info.extractor_key || null,
    url: info.webpage_url || url,
    isLive: Boolean(info.is_live),
    heights
  };
}

function buildFormatArgs(mode, height) {
  if (mode === 'mp3') {
    return ['-x', '--audio-format', 'mp3', '--audio-quality', '0'];
  }
  if (mode === 'height' && height) {
    return ['-f', `bv*[height<=${height}]+ba/b[height<=${height}]/b`, '--merge-output-format', 'mp4'];
  }
  return ['-f', 'bv*+ba/b', '--merge-output-format', 'mp4'];
}

async function checkUpdate() {
  const exe = ytdlpPath();
  try {
    const out = await run(exe, ['-U']);
    const lines = out.trim().split(/\r?\n/).filter(Boolean);
    const message = lines[lines.length - 1] || 'Vérification terminée.';
    const version = (await run(exe, ['--version'])).trim();
    return { ok: true, message, version };
  } catch (err) {
    return { ok: false, message: err.message };
  }
}

function start(opts, onProgress) {
  const { url, mode, height, dir, cookies, cookieFile, limitRate, subs } = opts;
  const id = crypto.randomUUID();

  const extraArgs = [];
  if (limitRate) extraArgs.push('--limit-rate', limitRate);
  if (mode !== 'mp3') {
    if (subs === 'orig') {
      // Sous-titres fournis par le créateur, dans la langue d'origine.
      extraArgs.push('--embed-subs');
    } else if (subs === 'fr') {
      // Sous-titres français : ceux du créateur s'ils existent, sinon les
      // automatiques — YouTube les traduit en français quelle que soit la
      // langue d'origine de la vidéo.
      extraArgs.push('--embed-subs', '--write-auto-subs', '--sub-langs', 'fr.*');
    }
    // Un sous-titre indisponible (limite YouTube, 429…) ne doit jamais
    // faire échouer la vidéo elle-même.
    if (subs === 'orig' || subs === 'fr') extraArgs.push('--ignore-errors');
  }

  // Le chemin final est écrit dans un fichier (toujours en UTF-8) : la sortie
  // console reste indicative, ce fichier fait foi.
  const pathFile = path.join(os.tmpdir(), `bobine-final-${id}.txt`);

  const args = [
    ...buildFormatArgs(mode, height),
    ...cookieArgs(cookies, cookieFile),
    ...extraArgs,
    '-o', path.join(dir, '%(title)s.%(ext)s'),
    '--encoding', 'utf-8',
    '--print-to-file', 'after_move:filepath', pathFile,
    '--newline',
    '--no-playlist',
    '--windows-filenames',
    '--no-mtime',
    '--no-warnings',
    '--progress-template', '%(progress)j',
    '--ffmpeg-location', ffmpegPath,
    url
  ];

  const proc = spawn(ytdlpPath(), args, { env: SPAWN_ENV, windowsHide: true });
  const job = { proc, cancelled: false };
  jobs.set(id, job);

  let finalPath = null;
  let stderrTail = '';
  let stdoutBuf = '';

  proc.stdout.on('data', chunk => {
    stdoutBuf += chunk.toString('utf8');
    const lines = stdoutBuf.split(/\r?\n/);
    stdoutBuf = lines.pop();
    for (const line of lines) handleLine(line);
  });

  function handleLine(line) {
    if (!line) return;
    if (line[0] === '{') {
      let p;
      try { p = JSON.parse(line); } catch { return; }
      const total = p.total_bytes || p.total_bytes_estimate || 0;
      onProgress({
        id,
        status: 'downloading',
        pct: total ? Math.min(100, (p.downloaded_bytes / total) * 100) : null,
        speed: p.speed || null,
        eta: p.eta ?? null,
        downloaded: p.downloaded_bytes || 0,
        total
      });
      return;
    }
    let m;
    if ((m = line.match(/\[download\] Destination: (.+)/))) finalPath = m[1].trim();
    else if ((m = line.match(/\[Merger\] Merging formats into "(.+)"/))) {
      finalPath = m[1].trim();
      onProgress({ id, status: 'processing' });
    } else if ((m = line.match(/\[ExtractAudio\] Destination: (.+)/))) {
      finalPath = m[1].trim();
      onProgress({ id, status: 'processing' });
    } else if ((m = line.match(/\[download\] (.+) has already been downloaded/))) {
      finalPath = m[1].trim();
    }
  }

  proc.stderr.on('data', chunk => {
    stderrTail = (stderrTail + chunk.toString('utf8')).slice(-4000);
  });

  proc.on('close', code => {
    jobs.delete(id);
    // Source fiable du chemin final (UTF-8 garanti), sinon celui de la console.
    try {
      const printed = fs.readFileSync(pathFile, 'utf8').trim().split(/\r?\n/).pop();
      if (printed && fs.existsSync(printed)) finalPath = printed;
      fs.unlinkSync(pathFile);
    } catch { /* pas de fichier : téléchargement interrompu ou en erreur */ }
    if (job.cancelled) {
      onProgress({ id, status: 'cancelled' });
      // Nettoie les fragments laissés par un téléchargement interrompu.
      cleanupPartials(dir);
    } else if (code === 0 && finalPath) {
      console.log('[engine] termine, fichier:', JSON.stringify(finalPath));
      onProgress({ id, status: 'done', file: finalPath });
    } else if (code === 0) {
      // --ignore-errors peut masquer un échec complet : aucun fichier produit.
      onProgress({ id, status: 'error', message: cleanError(stderrTail) || 'Rien n’a été téléchargé.' });
    } else {
      onProgress({ id, status: 'error', message: cleanError(stderrTail) || `Échec (code ${code})` });
    }
  });

  proc.on('error', err => {
    jobs.delete(id);
    onProgress({ id, status: 'error', message: err.message });
  });

  return id;
}

async function cleanupPartials(dir) {
  try {
    const files = await fsp.readdir(dir);
    await Promise.all(
      files
        .filter(f => /\.(part|ytdl|part-Frag\d+)$/i.test(f))
        .map(f => fsp.unlink(path.join(dir, f)).catch(() => {}))
    );
  } catch { /* dossier illisible : rien à nettoyer */ }
}

function cancel(id) {
  const job = jobs.get(id);
  if (!job) return;
  job.cancelled = true;
  // /T tue aussi les processus enfants (ffmpeg), /F force.
  execFile('taskkill', ['/pid', String(job.proc.pid), '/T', '/F'], { windowsHide: true }, () => {});
}

function killAll() {
  for (const [id] of jobs) cancel(id);
}

module.exports = { init, analyze, start, cancel, killAll, checkUpdate };
