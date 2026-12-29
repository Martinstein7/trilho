// Ponte mínima entre a interface e o processo principal.
// A interface não tem acesso a Node; só chama estas funções.
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('trilho', {
  loadData: call('data:load'),
  // Operação pequena no banco: db('saveNote', [lessonId, texto]).
  db: (op, args = []) => ipcRenderer.invoke('db:op', op, args),
  startupNotice: call('app:startup-notice'),
  exportCopy: call('backup:export'),
  pickCopy: call('backup:pick'),
  restoreCopy: call('backup:restore'),
  keyStatus: call('key:status'),
  setKey: call('key:set'),
  clearKey: call('key:clear'),
  pickPdf: call('file:pick-pdf'),
  // Exportar anotações: kind 'md' ou 'pdf'; showExport abre a pasta do arquivo.
  saveExport: call('export:save'),
  showExport: call('export:show'),
  notify: call('app:notify'),
  openExternal: call('app:open-external'),
  ai: call('ai:run'),
  materialAccess: call('materials:access'),
  // Atualização: estado atual, procurar agora, aplicar (instalar ou abrir o download) e avisos de mudança.
  updateState: call('update:state'),
  checkUpdate: call('update:check'),
  applyUpdate: call('update:apply'),
  onUpdate: (fn) => ipcRenderer.on('update:changed', (_e, s) => fn(s)),
  // Bandeja: sair de verdade, abrir com o Windows, navegação pedida pelo aviso e gravação ao esconder.
  quitApp: call('app:quit'),
  setOpenAtLogin: call('app:login-item'),
  loginSupported: call('app:login-supported'),
  onNavigate: (fn) => ipcRenderer.on('app:navigate', (_e, view) => fn(view)),
  onFlush: (fn) => ipcRenderer.on('app:flush', () => fn()),
  // Fechamento seguro: o principal avisa, a interface grava e confirma.
  onBeforeClose: (fn) => ipcRenderer.on('app:before-close', () => fn()),
  closeReady: () => ipcRenderer.send('app:close-ready'),
});
