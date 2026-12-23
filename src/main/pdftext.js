// Extrai o texto de um PDF com pdfjs-dist, no processo principal, sem renderizar páginas.
import fs from 'node:fs/promises';

let pdfjs;
async function lib() {
  pdfjs ||= await import('pdfjs-dist/legacy/build/pdf.mjs');
  return pdfjs;
}

// Junta os itens de texto de cada página, respeitando quebras de linha.
function pageText(content) {
  let out = '';
  for (const item of content.items) {
    if (typeof item.str !== 'string') continue;
    out += item.str;
    out += item.hasEOL ? '\n' : (item.str && !item.str.endsWith(' ') ? ' ' : '');
  }
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Devolve { text, pages, status }: status 'text' (tem texto) ou 'no_text' (PDF escaneado/só imagem).
// maxChars limita o quanto é guardado; maxPages evita travar em arquivos enormes.
export async function extractPdfText(file, { maxChars = 400_000, maxPages = 500 } = {}) {
  const { getDocument } = await lib();
  const data = new Uint8Array(await fs.readFile(file));
  const task = getDocument({ data, isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 });
  const doc = await task.promise;
  try {
    const parts = [];
    let size = 0;
    const pages = Math.min(doc.numPages, maxPages);
    for (let i = 1; i <= pages && size < maxChars; i++) {
      const page = await doc.getPage(i);
      const t = pageText(await page.getTextContent());
      page.cleanup();
      if (t) {
        parts.push(t);
        size += t.length;
      }
    }
    const text = parts.join('\n\n').slice(0, maxChars);
    // Menos de ~10 letras por página: considera sem texto (escaneado ou só imagem).
    const letters = (text.match(/\p{L}/gu) || []).length;
    const status = letters >= Math.max(10, pages * 10) ? 'text' : 'no_text';
    return { text: status === 'text' ? text : '', pages: doc.numPages, status };
  } finally {
    await task.destroy();
  }
}
