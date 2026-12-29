// Exportar anotações: grava Markdown ou transforma a página pronta em PDF.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const KINDS = {
  md: { name: 'Markdown', extensions: ['md'] },
  pdf: { name: 'PDF', extensions: ['pdf'] },
};

// Página HTML -> PDF numa janela escondida, sem scripts e em sandbox.
export async function htmlToPdf(BrowserWindow, html) {
  const file = path.join(os.tmpdir(), `trilho-export-${process.pid}-${Date.now()}.html`);
  fs.writeFileSync(file, html, 'utf8');
  const w = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  try {
    await w.loadFile(file);
    return await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0.7, bottom: 0.7, left: 0.8, right: 0.8 } });
  } finally {
    w.destroy();
    fs.rmSync(file, { force: true });
  }
}

// Pergunta onde salvar (ou usa a pasta dos testes) e grava. Devolve o caminho ou null.
export async function saveExport({ kind, name, content, askPath, toPdf, testDir }) {
  const k = KINDS[kind];
  if (!k) throw new Error('Formato inválido.');
  if (typeof content !== 'string' || !content) throw new Error('Nada para exportar.');
  const base = path.basename(String(name || `anotacoes.${kind}`)).replace(/[<>:"/\\|?*]/g, '-');
  const file = testDir ? path.join(testDir, base) : await askPath({ defaultPath: base, filters: [k] });
  if (!file) return null;
  const bytes = kind === 'pdf' ? await toPdf(content) : content;
  fs.writeFileSync(file, bytes);
  return file;
}
