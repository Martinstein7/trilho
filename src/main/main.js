// Processo principal do Trilho.
import { app, BrowserWindow, ipcMain, dialog, Notification, shell, session } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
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
  win.once('ready-to-show', () => win.show());

  // Antes de fechar, a interface grava o que está nos campos (ex.: anotação recém-digitada).
  // A janela só fecha quando a gravação for confirmada, ou depois de 3 segundos.
  let closeAllowed = false;
  let rendererGone = false;
  win.webContents.on('render-process-gone', () => { rendererGone = true; });
  win.on('close', (event) => {
    if (closeAllowed || rendererGone) return;
    event.preventDefault();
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

  handle('update:state', () => updater.getState());
  handle('update:check', () => updater.check());
  handle('update:apply', () => updater.apply());

  handle('app:open-external', (url) => {
    if (isHttp(url)) shell.openExternal(url);
  });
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
  materialStore = createMaterialStore({ run: (op, args) => data.internal(op, args), filesDir });
  runAi = await setupAi();

  const { port } = await startServer({ '/': RENDERER, '/arquivos/': filesDir });
  origin = `http://localhost:${port}`;

  // Só notificações e tela cheia (vídeos) são permitidas.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(['notifications', 'fullscreen'].includes(permission)));
  session.fromPartition('persist:web').setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'fullscreen'));

  hardenWebContents();
  registerIpc();
  createWindow();
  await setupUpdater();
});

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => data?.close());
