// Processo principal do Trilho.
import { app, BrowserWindow, ipcMain, dialog, Notification, shell, session } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startServer } from './server.js';
import { JsonStore } from './store.js';
import { KeyVault } from './keys.js';
import { SAMPLE_BOARD } from './sample-board.js';
import { buildBoard, defaultData, uid, DEFAULT_SETTINGS } from '../renderer/js/core/model.js';
import { Gemini } from './gemini.js';
import { createAiRunner } from './aitasks.js';
import { createSearch } from './materials.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const RENDERER = path.join(here, '..', 'renderer');

app.setAppUserModelId('br.trilho.app');
// Pasta de dados separada para testes automáticos.
if (process.env.TRILHO_USER_DATA) app.setPath('userData', process.env.TRILHO_USER_DATA);
if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let origin = '';
let store;
let vault;
let filesDir;
let runAi;

function firstRunData() {
  const data = defaultData();
  const { board, cards } = buildBoard(SAMPLE_BOARD);
  data.boards.push(board);
  data.cards.push(...cards);
  data.lastBoardId = board.id;
  return data;
}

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
  const settings = () => ({ ...DEFAULT_SETTINGS, ...(store.load().settings || {}) });
  let gemini = new Gemini({ getKey: () => vault.get() });
  let verifier;
  if (process.env.TRILHO_FAKE_AI && !app.isPackaged) {
    // Só em testes automáticos: respostas falsas, sem rede.
    const fake = await import('../../tests/e2e/fake-gemini.js');
    gemini = fake.fakeGemini(() => vault.get());
    verifier = fake.fakeVerifier();
  }
  const searchMaterials = createSearch({ gemini, settings, verifier });
  return createAiRunner({ gemini, settings, searchMaterials });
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

  handle('data:load', () => {
    const data = store.load();
    if (!data.boards) return firstRunData();
    return data;
  });
  handle('data:save', (data) => store.save(data));

  handle('key:status', () => vault.status());
  handle('key:set', (key) => vault.set(key));
  handle('key:clear', () => vault.clear());

  handle('ai:run', (task, payload) => runAi(String(task), payload));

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

  handle('app:open-external', (url) => {
    if (isHttp(url)) shell.openExternal(url);
  });
}

app.whenReady().then(async () => {
  const userData = app.getPath('userData');
  filesDir = path.join(userData, 'arquivos');
  fs.mkdirSync(filesDir, { recursive: true });
  store = new JsonStore(path.join(userData, 'trilho-dados.json'), { boards: null });
  vault = new KeyVault(path.join(userData, 'chave.bin'));
  runAi = await setupAi();

  const { port } = await startServer({ '/': RENDERER, '/arquivos/': filesDir });
  origin = `http://localhost:${port}`;

  // Só notificações e tela cheia (vídeos) são permitidas.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(['notifications', 'fullscreen'].includes(permission)));
  session.fromPartition('persist:web').setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'fullscreen'));

  hardenWebContents();
  registerIpc();
  createWindow();
});

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.on('window-all-closed', () => app.quit());
