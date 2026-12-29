// Processo principal do Trilho.
import { app, BrowserWindow, ipcMain, dialog, Notification, shell, session, Tray, Menu, nativeImage } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { startServer } from './server.js';
import { createDataService } from './db/service.js';
import { KeyVault } from './keys.js';
import { SAMPLE_BOARD } from './sample-board.js';
import { buildBoard, uid, DEFAULT_SETTINGS } from '../renderer/js/core/model.js';
import { Gemini } from './gemini.js';
import { createAiRunner } from './aitasks.js';
import { createSearch } from './materials.js';
import { createMaterialStore } from './matstore.js';
import { createUpdater, fakeAutoUpdater } from './updater.js';
import { createReminder } from './reminder.js';
import { saveExport, htmlToPdf } from './exporter.js';
import { toDay } from '../renderer/js/core/dates.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const RENDERER = path.join(here, '..', 'renderer');

app.setAppUserModelId('br.trilho.app');
// Pasta de dados separada para testes automáticos.
if (process.env.TRILHO_USER_DATA) app.setPath('userData', process.env.TRILHO_USER_DATA);
if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let origin = '';
let data;
let startupNotice = null;
let vault;
let filesDir;
let runAi;
let materialStore;
let updater;
let tray = null;
let quitting = false;
const startHidden = process.argv.includes('--hidden');

const appSettings = () => ({ ...DEFAULT_SETTINGS, ...data.getSettings() });
// Nos testes automáticos o X fecha de verdade (TRILHO_CLOSE_QUITS=1), como antes da bandeja.
const keepInTray = () => process.env.TRILHO_CLOSE_QUITS !== '1' && appSettings().closeToTray !== false;

function isHttp(url) {
  return /^https?:\/\//i.test(url);
}

function hardenWebContents() {
  app.on('web-contents-created', (_e, contents) => {
    // Webviews: sites externos sem Node, sem preload e em sandbox.
    contents.on('will-attach-webview', (event, prefs, params) => {
      delete prefs.preload;
      prefs.nodeIntegration = false;
      prefs.nodeIntegrationInSubFrames = false;
      prefs.contextIsolation = true;
      prefs.sandbox = true;
      prefs.webSecurity = true;
      if (!isHttp(params.src || '')) event.preventDefault();
    });

    contents.setWindowOpenHandler(({ url }) => {
      if (contents.getType() === 'webview') {
        // Links que abririam nova janela abrem na própria webview.
        if (isHttp(url)) contents.loadURL(url);
      } else if (isHttp(url)) {
        shell.openExternal(url);
      }
      return { action: 'deny' };
    });

    if (contents.getType() === 'window') {
      contents.on('will-navigate', (event, url) => {
        if (!url.startsWith(origin)) event.preventDefault();
      });
    }
  });
}

// IA: a chave só é lida aqui, no processo principal.
async function setupAi() {
  const settings = () => ({ ...DEFAULT_SETTINGS, ...data.getSettings() });
  let gemini = new Gemini({ getKey: () => vault.get() });
  let verifier;
  if (process.env.TRILHO_FAKE_AI && !app.isPackaged) {
    // Só em testes automáticos: respostas falsas, sem rede.
    const fake = await import('../../tests/e2e/fake-gemini.js');
    gemini = fake.fakeGemini(() => vault.get());
    verifier = fake.fakeVerifier();
  }
  const searchMaterials = createSearch({ gemini, settings, verifier });
  return createAiRunner({ gemini, settings, searchMaterials, materials: materialStore });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'Trilho',
    backgroundColor: '#F6F5F1',
    autoHideMenuBar: true,
    icon: path.join(here, 'icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: true,
      spellcheck: true,
    },
  });
  // Aberto junto com o Windows (--hidden): começa só na bandeja.
  win.once('ready-to-show', () => { if (!startHidden) win.show(); });

  // Antes de fechar, a interface grava o que está nos campos (ex.: anotação recém-digitada).
  // A janela só fecha quando a gravação for confirmada, ou depois de 3 segundos.
  let closeAllowed = false;
  let rendererGone = false;
  win.webContents.on('render-process-gone', () => { rendererGone = true; });
  win.on('close', (event) => {
    if (closeAllowed || rendererGone) return;
    event.preventDefault();
    // O X manda para a bandeja; só fecha de verdade ao sair (menu da bandeja, Ajustes ou atualização).
    if (!quitting && keepInTray()) {
      hideToTray();
      return;
    }
    if (win.__closing) return;
    win.__closing = true;
    const finish = () => {
      if (closeAllowed) return;
      closeAllowed = true;
      clearTimeout(timer);
      ipcMain.removeListener('app:close-ready', onReady);
      if (!win.isDestroyed()) win.close();
    };
    const onReady = (e) => { if (e.sender === win.webContents) finish(); };
    const timer = setTimeout(finish, 3000);
    ipcMain.on('app:close-ready', onReady);
    win.webContents.send('app:before-close');
  });
  win.loadURL(`${origin}/index.html`);
}

function registerIpc() {
  const fromApp = (event) => event.senderFrame?.url?.startsWith(origin);
  const handle = (channel, fn) =>
    ipcMain.handle(channel, (event, ...args) => {
      if (!fromApp(event)) throw new Error('Origem não permitida');
      return fn(...args);
    });

  handle('data:load', () => data.loadAll());
  // Operações pequenas: cada mudança grava só o que mudou.
  handle('db:op', (op, args) => data.run(String(op), args));
  handle('app:startup-notice', () => { const n = startupNotice; startupNotice = null; return n; });

  handle('backup:export', async () => {
    const stamp = new Date().toISOString().slice(0, 10);
    const r = await dialog.showSaveDialog(win, { title: 'Exportar cópia', defaultPath: `trilho-copia-${stamp}.db`, filters: [{ name: 'Cópia do Trilho', extensions: ['db'] }] });
    if (r.canceled || !r.filePath) return null;
    await data.exportCopy(r.filePath);
    return { file: r.filePath };
  });
  // Só restaura um arquivo que acabou de ser escolhido e validado em backup:pick.
  let picked = null;
  handle('backup:pick', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Escolha a cópia para restaurar', filters: [{ name: 'Cópia do Trilho', extensions: ['db'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const check = data.validateCopy(r.filePaths[0]);
    picked = check.ok ? r.filePaths[0] : null;
    return { name: path.basename(r.filePaths[0]), ...check };
  });
  handle('backup:restore', async () => {
    if (!picked) throw new Error('Escolha a cópia antes de restaurar.');
    const src = picked;
    picked = null;
    const out = await data.restoreCopy(src);
    return { boards: out.boards, safety: path.basename(out.safety) };
  });

  // Exportar anotações (Markdown ou PDF). Nos testes (TRILHO_EXPORT_DIR=1), grava direto em <dados>/exportados.
  let lastExport = null;
  handle('export:save', async (kind, name, content) => {
    let testDir = null;
    if (process.env.TRILHO_USER_DATA && process.env.TRILHO_EXPORT_DIR) {
      testDir = path.join(app.getPath('userData'), 'exportados');
      fs.mkdirSync(testDir, { recursive: true });
    }
    const file = await saveExport({
      kind: String(kind), name, content, testDir,
      askPath: async (opts) => {
        const r = await dialog.showSaveDialog(win, { title: 'Exportar anotações', ...opts });
        return r.canceled ? null : r.filePath;
      },
      toPdf: (html) => htmlToPdf(BrowserWindow, html),
    });
    lastExport = file;
    return file ? { name: path.basename(file) } : null;
  });
  handle('export:show', () => { if (lastExport) shell.showItemInFolder(lastExport); });

  handle('key:status', () => vault.status());
  handle('key:set', (key) => vault.set(key));
  handle('key:clear', () => vault.clear());

  handle('ai:run', (task, payload) => runAi(String(task), payload));
  // O que a IA consegue ler de cada material da aula (lê PDFs novos na primeira vez).
  handle('materials:access', (lessonId) => materialStore.access(String(lessonId)));

  handle('file:pick-pdf', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Escolha um PDF',
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
      properties: ['openFile'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    const src = r.filePaths[0];
    const name = `${uid('pdf')}.pdf`;
    fs.copyFileSync(src, path.join(filesDir, name));
    return { file: name, title: path.basename(src, path.extname(src)) };
  });

  handle('app:notify', ({ title, body }) => {
    if (Notification.isSupported()) new Notification({ title, body, silent: false }).show();
    if (win && !win.isFocused()) win.flashFrame(true);
  });

  handle('app:quit', () => { quitting = true; app.quit(); });
  handle('app:login-item', (on) => applyLoginItem(on));
  handle('app:login-supported', () => app.isPackaged);

  handle('update:state', () => updater.getState());
  handle('update:check', () => updater.check());
  handle('update:apply', () => updater.apply());

  handle('app:open-external', (url) => {
    if (isHttp(url)) shell.openExternal(url);
  });
}

// ---------- Bandeja ----------
function showWindow(view) {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (view) win.webContents.send('app:navigate', view);
}

function hideToTray() {
  // Grava o que estiver nos campos antes de sumir da tela.
  win.webContents.send('app:flush');
  win.hide();
  const s = appSettings();
  if (!s.trayNoticeSeen && tray) {
    tray.displayBalloon({
      iconType: 'info',
      title: 'O Trilho continua aberto',
      content: 'Ele fica aqui perto do relógio para lembrar suas revisões. Para sair, clique com o botão direito no ícone e escolha Sair.',
    });
    data.run('setSetting', ['trayNoticeSeen', true]);
  }
}

function trayMenu() {
  const due = data.internal('dueCount', [toDay()]);
  return Menu.buildFromTemplate([
    { label: 'Abrir o Trilho', click: () => showWindow() },
    { label: due ? `Revisar agora (${due})` : 'Revisar agora', click: () => showWindow('review') },
    { type: 'separator' },
    { label: 'Sair', click: () => { quitting = true; app.quit(); } },
  ]);
}

function createTray() {
  const image = nativeImage.createFromPath(path.join(here, 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(image);
  tray.setToolTip('Trilho');
  tray.on('click', () => showWindow());
  tray.on('right-click', () => tray.popUpContextMenu(trayMenu()));
}

// ---------- Lembrete ----------
function setupReminder() {
  const reminder = createReminder({
    getSettings: appSettings,
    setSetting: (k, v) => data.run('setSetting', [k, v]),
    dueCount: (day) => data.internal('dueCount', [day]),
    isWindowFocused: () => !!win && !win.isDestroyed() && win.isVisible() && win.isFocused(),
    notify: ({ title, body }) => {
      if (!Notification.isSupported()) return;
      const n = new Notification({ title, body });
      n.on('click', () => showWindow('review'));
      n.show();
    },
  });
  reminder.start();
}

// Abrir junto com o Windows (só no app instalado ou portátil). Começa escondido, na bandeja.
function applyLoginItem(on) {
  if (!app.isPackaged) return false;
  const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  app.setLoginItemSettings({ openAtLogin: !!on, path: exe, args: ['--hidden'] });
  return true;
}

// Atualização: instalado baixa sozinho; portátil avisa. Em desenvolvimento e nos testes não procura nada,
// a não ser com TRILHO_FAKE_UPDATE (só fora do pacote), que simula uma versão nova.
async function setupUpdater() {
  const fake = process.env.TRILHO_FAKE_UPDATE && !app.isPackaged;
  let mode = 'installed';
  if (process.env.PORTABLE_EXECUTABLE_DIR) mode = 'portable';
  if ((!app.isPackaged || process.env.TRILHO_USER_DATA) && !fake) mode = 'dev';
  let autoUpdater = null;
  if (fake) autoUpdater = fakeAutoUpdater();
  else if (mode === 'installed') autoUpdater = (await import('electron-updater')).default.autoUpdater;
  updater = createUpdater({
    currentVersion: app.getVersion(),
    mode: fake ? 'installed' : mode,
    autoUpdater,
    openExternal: (url) => { if (isHttp(url)) shell.openExternal(url); },
    onState: (s) => { if (win && !win.isDestroyed()) win.webContents.send('update:changed', s); },
  });
  if (mode === 'dev' && !fake) return;
  // Primeira busca logo depois de abrir; depois a cada 6 horas.
  setTimeout(() => updater.check(), fake ? 500 : 8000);
  setInterval(() => updater.check(), 6 * 60 * 60 * 1000);
}

app.whenReady().then(async () => {
  const userData = app.getPath('userData');
  filesDir = path.join(userData, 'arquivos');
  fs.mkdirSync(filesDir, { recursive: true });
  data = createDataService({ userData, sampleBoard: SAMPLE_BOARD, buildBoard });
  try {
    startupNotice = data.init();
  } catch (e) {
    dialog.showErrorBox('Trilho', `Não foi possível abrir o banco de dados: ${e.message}`);
    app.quit();
    return;
  }
  if (startupNotice?.kind === 'import-failed') {
    const choice = dialog.showMessageBoxSync({ type: 'warning', title: 'Trilho', message: 'A migração dos dados falhou', detail: startupNotice.message, buttons: ['Fechar o Trilho', 'Continuar sem os dados antigos'], defaultId: 0, cancelId: 0 });
    if (choice === 0) {
      data.close();
      app.quit();
      return;
    }
    data.seedSample();
  }
  data.dailyBackup();
  vault = new KeyVault(path.join(userData, 'chave.bin'));
  materialStore = createMaterialStore({ run: (op, args) => data.internal(op, args), filesDir, settings: () => ({ ...DEFAULT_SETTINGS, ...data.getSettings() }) });
  runAi = await setupAi();

  // pdf.js (visualizador de PDF com grifos) vem direto do pacote pdfjs-dist.
  const pdfjsDir = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
  const { port } = await startServer({ '/': RENDERER, '/arquivos/': filesDir, '/pdfjs/': pdfjsDir });
  origin = `http://localhost:${port}`;

  // Só notificações e tela cheia (vídeos) são permitidas.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(['notifications', 'fullscreen'].includes(permission)));
  session.fromPartition('persist:web').setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'fullscreen'));

  hardenWebContents();
  registerIpc();
  createWindow();
  createTray();
  setupReminder();
  if (appSettings().openAtLogin) applyLoginItem(true);
  await setupUpdater();
});

app.on('second-instance', () => showWindow());
app.on('before-quit', () => { quitting = true; });

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => data?.close());
