'use strict';

const $ = sel => document.querySelector(sel);

const els = {
  banner: $('#engine-banner'),
  bannerText: $('#engine-text'),
  bannerPct: $('#engine-pct'),
  url: $('#url'),
  paste: $('#btn-paste'),
  analyze: $('#btn-analyze'),
  error: $('#analyze-error'),
  skeleton: $('#skeleton'),
  result: $('#result'),
  thumb: $('#thumb'),
  thumbFallback: $('#thumb-fallback'),
  title: $('#video-title'),
  meta: $('#video-meta'),
  quality: $('#quality'),
  folderPath: $('#folder-path'),
  folderBtn: $('#btn-folder'),
  download: $('#btn-download'),
  list: $('#dl-list'),
  empty: $('#dl-empty'),
  // Panneau de réglages
  settingsBtn: $('#btn-settings'),
  settings: $('#settings'),
  settingsClose: $('#btn-close-settings'),
  backdrop: $('#backdrop'),
  spFolder: $('#sp-folder'),
  spFolderChange: $('#sp-folder-change'),
  spFolderOpen: $('#sp-folder-open'),
  spRate: $('#sp-rate'),
  spNotify: $('#sp-notify'),
  spSubs: $('#sp-subs'),
  spCookies: $('#sp-cookies'),
  spCookieFile: $('#sp-cookie-file'),
  spCookieImport: $('#sp-cookie-import'),
  spCookieClear: $('#sp-cookie-clear'),
  spEngineVersion: $('#sp-engine-version'),
  spUpdate: $('#sp-update'),
  spUpdateStatus: $('#sp-update-status')
};

const CHECK_SVG = `<svg class="check" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
  <path d="M4.5 12.5l5 5 10-11"/></svg>`;

const state = {
  engineReady: false,
  info: null,
  folder: '',
  selected: { mode: 'best', height: null },
  active: new Map() // id -> { el, refs, title }
};

/* ——— Réglages (persistés) ——— */

const prefs = {
  get folder() { return localStorage.getItem('folder') || ''; },
  set folder(v) { localStorage.setItem('folder', v); },
  get cookies() { return localStorage.getItem('cookies') || 'none'; },
  set cookies(v) { localStorage.setItem('cookies', v); },
  get rate() { return localStorage.getItem('rate') || ''; },
  set rate(v) { localStorage.setItem('rate', v); },
  get notify() { return localStorage.getItem('notify') === '1'; },
  set notify(v) { localStorage.setItem('notify', v ? '1' : '0'); },
  get subs() { return localStorage.getItem('subs') || 'none'; },
  set subs(v) { localStorage.setItem('subs', v); },
  get cookieFile() { return localStorage.getItem('cookieFile') || ''; },
  set cookieFile(v) { localStorage.setItem('cookieFile', v); }
};

/* ——— Formatage (français) ——— */

const fmtNum = n => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

function fmtBytes(b) {
  if (!b) return '0 o';
  const units = ['o', 'Ko', 'Mo', 'Go'];
  let i = 0;
  while (b >= 1024 && i < units.length - 1) { b /= 1024; i++; }
  return `${fmtNum(b)} ${units[i]}`;
}

const fmtSpeed = s => (s ? `${fmtBytes(s)}/s` : '— /s');

function fmtClock(sec) {
  if (sec == null || !isFinite(sec)) return '--:--';
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/* ——— Moteur ——— */

window.api.onEngineStatus(status => {
  if (status.state === 'downloading') {
    els.banner.hidden = false;
    els.bannerText.textContent = 'Préparation du moteur de téléchargement (première ouverture)…';
    els.bannerPct.textContent = status.pct ? `${status.pct} %` : '';
  } else if (status.state === 'ready') {
    state.engineReady = true;
    els.banner.hidden = true;
    els.analyze.disabled = false;
    els.spEngineVersion.textContent = `version ${status.version}`;
  } else if (status.state === 'error') {
    els.banner.hidden = false;
    els.banner.classList.add('error');
    els.bannerText.textContent = status.message;
    els.bannerPct.textContent = '';
  }
});

/* ——— Panneau de réglages ——— */

function openSettings() {
  els.settings.classList.add('open');
  els.backdrop.classList.add('open');
  els.settings.setAttribute('aria-hidden', 'false');
}
function closeSettings() {
  els.settings.classList.remove('open');
  els.backdrop.classList.remove('open');
  els.settings.setAttribute('aria-hidden', 'true');
}

els.settingsBtn.addEventListener('click', () => {
  els.settings.classList.contains('open') ? closeSettings() : openSettings();
});
els.settingsClose.addEventListener('click', closeSettings);
els.backdrop.addEventListener('click', closeSettings);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSettings(); });

// Valeurs initiales
els.spCookies.value = prefs.cookies;
els.spRate.value = prefs.rate;
els.spNotify.checked = prefs.notify;
els.spSubs.value = prefs.subs;

els.spCookies.addEventListener('change', () => { prefs.cookies = els.spCookies.value; });
els.spRate.addEventListener('change', () => { prefs.rate = els.spRate.value; });
els.spNotify.addEventListener('change', () => { prefs.notify = els.spNotify.checked; });
els.spSubs.addEventListener('change', () => { prefs.subs = els.spSubs.value; });

els.spFolderChange.addEventListener('click', async () => {
  const dir = await window.api.chooseFolder();
  if (dir) setFolder(dir);
});
els.spFolderOpen.addEventListener('click', () => window.api.openPath(state.folder));

function refreshCookieFileRow() {
  const f = prefs.cookieFile;
  els.spCookieFile.textContent = f || '';
  els.spCookieFile.hidden = !f;
  els.spCookieClear.hidden = !f;
  els.spCookies.disabled = Boolean(f);
}

els.spCookieImport.addEventListener('click', async () => {
  const f = await window.api.chooseCookiesFile();
  if (f) { prefs.cookieFile = f; refreshCookieFileRow(); }
});
els.spCookieClear.addEventListener('click', () => {
  prefs.cookieFile = '';
  refreshCookieFileRow();
});
refreshCookieFileRow();

els.spUpdate.addEventListener('click', async () => {
  els.spUpdate.disabled = true;
  els.spUpdateStatus.hidden = false;
  els.spUpdateStatus.className = 'sp-status mono';
  els.spUpdateStatus.textContent = 'Vérification en cours…';
  const res = await window.api.checkUpdate();
  els.spUpdate.disabled = false;
  els.spUpdateStatus.classList.add(res.ok ? 'ok' : 'err');
  els.spUpdateStatus.textContent = res.message;
  if (res.version) els.spEngineVersion.textContent = `version ${res.version}`;
});

function setFolder(dir) {
  state.folder = dir;
  prefs.folder = dir;
  els.folderPath.textContent = dir;
  els.spFolder.textContent = dir;
}

/* ——— Analyse ——— */

els.paste.addEventListener('click', async () => {
  const text = await navigator.clipboard.readText().catch(() => '');
  if (text) { els.url.value = text.trim(); analyze(); }
});

els.analyze.addEventListener('click', analyze);
els.url.addEventListener('keydown', e => { if (e.key === 'Enter') analyze(); });

async function analyze() {
  const url = els.url.value.trim();
  if (!state.engineReady || !url) return;
  if (!/^https?:\/\//i.test(url)) {
    showError('Ce lien ne ressemble pas à une adresse web. Il doit commencer par http:// ou https://.');
    return;
  }

  hideError();
  els.result.hidden = true;
  els.skeleton.hidden = false;
  els.analyze.disabled = true;
  els.analyze.classList.add('loading');
  document.body.classList.add('working');

  const res = await window.api.analyze(url, prefs.cookies, prefs.cookieFile || null);

  document.body.classList.remove('working');
  els.analyze.disabled = false;
  els.analyze.classList.remove('loading');
  els.skeleton.hidden = true;

  if (!res.ok) {
    showError(`Analyse impossible : ${res.message}`);
    return;
  }
  renderResult(res.info);
}

function showError(msg) { els.error.textContent = msg; els.error.hidden = false; }
function hideError() { els.error.hidden = true; }

function renderResult(info) {
  state.info = info;

  els.thumb.classList.remove('loaded');
  if (info.thumbnail) {
    els.thumb.onload = () => els.thumb.classList.add('loaded');
    els.thumb.src = info.thumbnail;
    els.thumb.hidden = false;
    els.thumbFallback.hidden = true;
  } else {
    els.thumb.hidden = true;
    els.thumbFallback.hidden = false;
  }

  els.title.textContent = info.title;
  const parts = [];
  if (info.duration) parts.push(fmtClock(info.duration));
  if (info.uploader) parts.push(info.uploader);
  if (info.site) parts.push(info.site);
  if (info.isLive) parts.push('EN DIRECT');
  els.meta.textContent = parts.join('  ·  ');

  buildQuality(info.heights);
  els.result.hidden = false;
  els.result.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function buildQuality(heights) {
  const maxH = heights.length ? Math.max(...heights) : 0;
  const options = [
    { key: 'best', label: maxH ? `Max (${maxH}p)` : 'Max', mode: 'best', height: null, enabled: maxH > 0 },
    ...[1080, 720, 480].map(h => ({
      key: String(h), label: `${h}p`, mode: 'height', height: h, enabled: maxH >= h
    })),
    { key: 'mp3', label: 'Audio MP3', mode: 'mp3', height: null, enabled: true }
  ];

  els.quality.innerHTML = '';
  const first = options.find(o => o.enabled);
  state.selected = { mode: first.mode, height: first.height };

  for (const opt of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = opt.label;
    btn.disabled = !opt.enabled;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(opt === first));
    btn.addEventListener('click', () => {
      state.selected = { mode: opt.mode, height: opt.height };
      for (const b of els.quality.children) b.setAttribute('aria-checked', 'false');
      btn.setAttribute('aria-checked', 'true');
    });
    els.quality.appendChild(btn);
  }
}

/* ——— Dossier (carte résultat) ——— */

els.folderBtn.addEventListener('click', async () => {
  const dir = await window.api.chooseFolder();
  if (dir) setFolder(dir);
});

/* ——— Téléchargement ——— */

els.download.addEventListener('click', async () => {
  const info = state.info;
  if (!info) return;

  const { mode, height } = state.selected;
  const qualityLabel = mode === 'mp3' ? 'MP3' : (mode === 'height' ? `${height}p` : 'Max');

  const id = await window.api.startDownload({
    url: info.url,
    mode,
    height,
    dir: state.folder,
    cookies: prefs.cookies,
    cookieFile: prefs.cookieFile || null,
    limitRate: prefs.rate,
    subs: prefs.subs
  });

  addItem(id, info.title, qualityLabel);
});

function addItem(id, title, quality) {
  els.empty.hidden = true;

  const li = document.createElement('li');
  li.className = 'dl';
  li.innerHTML = `
    <div class="dl-head">
      <span class="dl-title"></span>
      <span class="chip"></span>
      <button class="dl-cancel" title="Annuler" aria-label="Annuler">✕</button>
    </div>
    <div class="strip"><div class="fill indeterminate"></div></div>
    <div class="dl-meta">
      <span class="mono speed">— /s</span>
      <span class="mono eta">--:--</span>
      <span class="mono dl-status">Démarrage…</span>
      <span class="mono pct">0 %</span>
    </div>
    <div class="dl-actions" hidden>
      <button class="ghost-btn act-show">Afficher dans le dossier</button>
      <button class="ghost-btn act-open">Lire</button>
    </div>`;

  li.querySelector('.dl-title').textContent = title;
  li.querySelector('.chip').textContent = quality;

  const refs = {
    fill: li.querySelector('.fill'),
    speed: li.querySelector('.speed'),
    eta: li.querySelector('.eta'),
    status: li.querySelector('.dl-status'),
    pct: li.querySelector('.pct'),
    cancel: li.querySelector('.dl-cancel'),
    actions: li.querySelector('.dl-actions')
  };

  refs.cancel.addEventListener('click', () => window.api.cancelDownload(id));

  els.list.prepend(li);
  state.active.set(id, { el: li, refs, title });
  document.body.classList.add('working');
}

window.api.onProgress(p => {
  const item = state.active.get(p.id);
  if (!item) return;
  const { el, refs } = item;

  if (p.status === 'downloading') {
    el.classList.add('state-downloading');
    if (p.pct != null) {
      refs.fill.classList.remove('indeterminate');
      refs.fill.style.width = `${p.pct}%`;
      refs.pct.textContent = `${Math.floor(p.pct)} %`;
      refs.status.textContent = `${fmtBytes(p.downloaded)} / ${fmtBytes(p.total)}`;
    } else {
      refs.fill.classList.add('indeterminate');
      refs.status.textContent = fmtBytes(p.downloaded);
    }
    refs.speed.textContent = fmtSpeed(p.speed);
    refs.eta.textContent = fmtClock(p.eta);
    return;
  }

  if (p.status === 'processing') {
    el.classList.remove('state-downloading');
    el.classList.add('state-processing');
    refs.status.textContent = 'Assemblage du fichier…';
    refs.speed.textContent = '— /s';
    refs.eta.textContent = '--:--';
    return;
  }

  el.classList.remove('state-downloading', 'state-processing');
  refs.fill.classList.remove('indeterminate');
  refs.cancel.hidden = true;
  settleWorking(p.id);

  if (p.status === 'done') {
    el.classList.add('state-done');
    refs.pct.textContent = '100 %';
    refs.speed.textContent = '';
    refs.eta.textContent = '';
    refs.status.innerHTML = `${CHECK_SVG} Terminé`;
    if (p.file) {
      refs.actions.hidden = false;
      refs.actions.querySelector('.act-show').addEventListener('click', () => window.api.showItem(p.file));
      refs.actions.querySelector('.act-open').addEventListener('click', () => window.api.openPath(p.file));
      saveHistory({ title: item.title, file: p.file, date: Date.now() });
    }
    if (prefs.notify) {
      const n = new Notification('Téléchargement terminé', { body: item.title, silent: false });
      if (p.file) n.onclick = () => window.api.showItem(p.file);
    }
  } else if (p.status === 'cancelled') {
    el.classList.add('state-cancelled');
    refs.status.textContent = 'Annulé';
  } else if (p.status === 'error') {
    el.classList.add('state-error');
    refs.status.textContent = `Erreur : ${p.message}`;
  }
});

function settleWorking(id) {
  state.active.delete(id);
  if (state.active.size === 0) document.body.classList.remove('working');
}

/* ——— Historique ——— */

function loadHistory() {
  try { return JSON.parse(localStorage.getItem('history')) || []; }
  catch { return []; }
}

function saveHistory(entry) {
  const h = [entry, ...loadHistory()].slice(0, 50);
  localStorage.setItem('history', JSON.stringify(h));
}

function renderHistory() {
  const h = loadHistory();
  if (!h.length) return;
  els.empty.hidden = true;

  for (const entry of h) {
    const li = document.createElement('li');
    li.className = 'dl state-done';
    li.innerHTML = `
      <div class="dl-head">
        <span class="dl-title"></span>
        <span class="chip"></span>
      </div>
      <div class="dl-actions">
        <button class="ghost-btn act-show">Afficher dans le dossier</button>
        <button class="ghost-btn act-open">Lire</button>
      </div>`;
    li.querySelector('.dl-title').textContent = entry.title;
    li.querySelector('.chip').textContent = new Date(entry.date).toLocaleDateString('fr-FR');
    li.querySelector('.act-show').addEventListener('click', () => window.api.showItem(entry.file));
    li.querySelector('.act-open').addEventListener('click', () => window.api.openPath(entry.file));
    els.list.appendChild(li);
  }
}

/* ——— Init ——— */

(async () => {
  const d = await window.api.defaults();
  setFolder(prefs.folder || d.downloadsDir);
  renderHistory();
})();
