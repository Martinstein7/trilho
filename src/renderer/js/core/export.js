// Exportar as anotações de um quadro em Markdown, na ordem da trilha. Sem DOM, para testar.

const pad = (n) => String(n).padStart(2, '0');
const dayBr = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
const dayIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// "Cálculo I: derivadas" -> "calculo-i-derivadas"
export function slug(text) {
  return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'quadro';
}

export function exportName(board, ext, date = new Date()) {
  return `anotacoes-${slug(board.title)}-${dayIso(date)}.${ext}`;
}

// Uma linha de Markdown não pode quebrar a lista: junta as quebras de linha.
const oneLine = (s) => String(s || '').replace(/\s*\n+\s*/g, ' ').trim();

// Títulos dentro das anotações descem dois níveis (# vira ###) para ficar abaixo do título da aula.
export function demoteHeadings(md) {
  let fence = false;
  return md.split('\n').map((line) => {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    return !fence && /^#{1,4}\s/.test(line) ? `##${line}` : line;
  }).join('\n');
}

// options: keyPoints (pontos essenciais), myCards (cartões feitos à mão e de grifos).
// Devolve null quando não há nada para exportar.
export function notesMarkdown(board, cards, { keyPoints = true, myCards = true, date = new Date() } = {}) {
  const sections = [];
  board.lessons.forEach((lesson, i) => {
    const notes = (lesson.notes || '').trim();
    const own = myCards ? cards.filter((c) => c.lessonId === lesson.id && (c.source === 'user' || c.source === 'highlight')) : [];
    if (!notes && !own.length) return;
    const parts = [`## ${i + 1}. ${oneLine(lesson.title)}`];
    if (keyPoints && lesson.keyPoints?.length) {
      parts.push('**Pontos essenciais**', lesson.keyPoints.map((p) => `- ${oneLine(p)}`).join('\n'));
    }
    if (notes) parts.push('**Anotações**', demoteHeadings(notes));
    if (own.length) parts.push('**Meus cartões**', own.map((c) => `- **${oneLine(c.front)}**: ${oneLine(c.back)}`).join('\n'));
    sections.push(parts.join('\n\n'));
  });
  if (!sections.length) return null;
  return [`# ${oneLine(board.title)}`, `Anotações exportadas do Trilho em ${dayBr(date)}.`, ...sections].join('\n\n') + '\n';
}

// Página completa para virar PDF. body já vem limpo (HTML do Markdown passado pelo DOMPurify).
export function printableHtml(title, body) {
  const esc = String(title).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<title>${esc}</title><style>
body { font-family: Georgia, 'Times New Roman', serif; font-size: 11.5pt; line-height: 1.55; color: #1a1a1a; margin: 0; }
h1 { font-family: 'Segoe UI', Arial, sans-serif; font-size: 22pt; margin: 0 0 4pt; }
h1:first-child + p { color: #666; margin-top: 0; }
h2 { font-family: 'Segoe UI', Arial, sans-serif; font-size: 15pt; margin: 22pt 0 6pt; padding-top: 10pt; border-top: 1px solid #ddd; break-after: avoid; }
h3, h4, h5, h6 { font-family: 'Segoe UI', Arial, sans-serif; font-size: 12pt; break-after: avoid; }
h3 { font-size: 13pt; }
li { margin: 2pt 0; }
blockquote { margin: 6pt 0; padding: 2pt 10pt; border-left: 3px solid #bbb; color: #333; }
code, pre { font-family: Consolas, monospace; font-size: 10pt; }
pre { white-space: pre-wrap; background: #f4f4f4; padding: 6pt; }
img { max-width: 100%; }
</style></head><body>${body}</body></html>`;
}
