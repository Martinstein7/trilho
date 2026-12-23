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
  notify: call('app:notify'),
  openExternal: call('app:open-external'),
  ai: call('ai:run'),
  materialAccess: call('materials:access'),
  // Fechamento seguro: o principal avisa, a interface grava e confirma.
  onBeforeClose: (fn) => ipcRenderer.on('app:before-close', () => fn()),
  closeReady: () => ipcRenderer.send('app:close-ready'),
});
