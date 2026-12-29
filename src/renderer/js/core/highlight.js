// Grifos nos PDFs: posição do trecho na página e texto para anotações. Sem DOM, para testar.

// Texto selecionado no PDF: junta palavras quebradas por hífen no fim da linha e espaços repetidos.
export function cleanSelection(text) {
  return String(text || '')
    .replace(/(\p{L})-\s*\n\s*(\p{Ll})/gu, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

// Retângulos da seleção (em pixels da tela) -> frações da página [x, y, largura, altura],
// juntando os pedaços da mesma linha.
export function toPageRects(clientRects, box) {
  const out = [];
  for (const r of clientRects) {
    if (r.width < 1 || r.height < 1) continue;
    const x = (r.left - box.left) / box.width;
    const y = (r.top - box.top) / box.height;
    const w = r.width / box.width;
    const hgt = r.height / box.height;
    if (x + w < 0 || y + hgt < 0 || x > 1 || y > 1) continue;
    out.push([x, y, w, hgt]);
  }
  return mergeLines(out).map((r) => r.map((n) => Math.round(n * 10000) / 10000));
}

// Pedaços na mesma linha (topo e altura parecidos) e encostados viram um só.
export function mergeLines(rects) {
  const sorted = [...rects].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const out = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    const sameLine = last && Math.abs(last[1] - r[1]) < Math.min(last[3], r[3]) * 0.5;
    const touching = last && r[0] <= last[0] + last[2] + 0.02;
    if (sameLine && touching) {
      const right = Math.max(last[0] + last[2], r[0] + r[2]);
      const top = Math.min(last[1], r[1]);
      const bottom = Math.max(last[1] + last[3], r[1] + r[3]);
      last[0] = Math.min(last[0], r[0]);
      last[1] = top;
      last[2] = right - last[0];
      last[3] = bottom - top;
    } else {
      out.push([...r]);
    }
  }
  return out;
}

// Bloco de citação para as anotações da aula.
export function quoteForNotes(text, { page, title }) {
  const body = cleanSelection(text);
  return `> ${body}\n>\n> (${title ? `${title}, ` : ''}p. ${page})\n`;
}

// Junta a citação ao fim das anotações, com uma linha em branco antes.
export function appendToNotes(notes, block) {
  const base = String(notes || '').replace(/\s+$/, '');
  return base ? `${base}\n\n${block}` : block;
}
