// Atualização pelo GitHub.
// App instalado: baixa em segundo plano e instala ao fechar (ou na hora, se a pessoa pedir).
// Portátil: não se substitui sozinho; só avisa e leva ao download da versão nova.
export const REPO = { owner: 'Martinstein7', repo: 'trilho' };
const RELEASES = `https://github.com/${REPO.owner}/${REPO.repo}/releases/latest`;

// 1 se a > b, -1 se a < b, 0 se iguais. Aceita "v0.3.0" e ignora sufixos como "-beta".
export function compareVersions(a, b) {
  const parts = (v) => String(v).replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

// Do JSON da API de releases: versão e link do .exe portátil (ou a página, se não achar).
export function pickPortable(release) {
  const version = String(release?.tag_name || '').replace(/^v/i, '');
  const asset = (release?.assets || []).find((a) => /\.exe$/i.test(a.name) && !/setup/i.test(a.name));
  return { version, url: asset?.browser_download_url || release?.html_url || RELEASES };
}

export async function fetchLatestRelease(fetchFn = fetch) {
  const res = await fetchFn(`https://api.github.com/repos/${REPO.owner}/${REPO.repo}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Trilho' },
  });
  if (!res.ok) throw new Error(`GitHub respondeu ${res.status}`);
  return res.json();
}

// Estados enviados à interface:
// idle, checking, none (já está na última), available, downloading (progress), ready, error.
export function createUpdater({ currentVersion, mode, onState, autoUpdater, fetchRelease = fetchLatestRelease, openExternal }) {
  let state = { status: 'idle', current: currentVersion, mode };
  const set = (next) => { state = { ...state, ...next }; onState?.(state); return state; };

  if (mode === 'installed' && autoUpdater) {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on('checking-for-update', () => set({ status: 'checking', error: null }));
    autoUpdater.on('update-not-available', () => set({ status: 'none' }));
    autoUpdater.on('update-available', (info) => set({ status: 'downloading', version: info.version, progress: 0 }));
    autoUpdater.on('download-progress', (p) => set({ status: 'downloading', progress: Math.round(p.percent || 0) }));
    autoUpdater.on('update-downloaded', (info) => set({ status: 'ready', version: info.version, progress: 100 }));
    autoUpdater.on('error', (e) => set({ status: 'error', error: friendly(e) }));
  }

  async function check() {
    if (mode === 'dev') return set({ status: 'none' });
    if (mode === 'installed') {
      if (['downloading', 'ready'].includes(state.status)) return state;
      set({ status: 'checking', error: null });
      try {
        await autoUpdater.checkForUpdates();
      } catch (e) {
        set({ status: 'error', error: friendly(e) });
      }
      return state;
    }
    // Portátil.
    set({ status: 'checking', error: null });
    try {
      const { version, url } = pickPortable(await fetchRelease());
      if (version && compareVersions(version, currentVersion) > 0) return set({ status: 'available', version, url });
      return set({ status: 'none' });
    } catch (e) {
      return set({ status: 'error', error: friendly(e) });
    }
  }

  // Botão principal do aviso: instalar agora (instalado) ou abrir o download (portátil).
  function apply() {
    if (mode === 'installed' && state.status === 'ready') {
      autoUpdater.quitAndInstall(false, true);
      return true;
    }
    if (mode === 'portable' && state.status === 'available') {
      openExternal?.(state.url);
      return true;
    }
    return false;
  }

  return { check, apply, getState: () => state };
}

function friendly(e) {
  const msg = String(e?.message || e || '');
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|network|fetch failed|ERR_INTERNET/i.test(msg)) return 'Sem conexão com a internet.';
  return 'Não foi possível procurar atualização agora.';
}

// Só para testes automáticos: simula uma versão nova sendo baixada.
export function fakeAutoUpdater(version = '9.9.9') {
  const handlers = {};
  return {
    installed: false,
    on(ev, fn) { (handlers[ev] ||= []).push(fn); },
    emit(ev, arg) { (handlers[ev] || []).forEach((fn) => fn(arg)); },
    async checkForUpdates() {
      this.emit('checking-for-update');
      setTimeout(() => this.emit('update-available', { version }), 50);
      setTimeout(() => this.emit('download-progress', { percent: 50 }), 100);
      setTimeout(() => this.emit('update-downloaded', { version }), 150);
    },
    quitAndInstall() { this.installed = true; },
  };
}
