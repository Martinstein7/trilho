// Diálogo "Exportar anotações" do quadro: formato e o que entra.
import { h, modal, toast, markdown } from './ui.js';
import { notesMarkdown, printableHtml, exportName } from './core/export.js';
import { state, flush } from './state.js';

export function exportNotesDialog(board) {
  return modal((close) => {
    let kind = 'pdf';
    const kinds = [['pdf', 'PDF'], ['md', 'Markdown']];
    const segs = kinds.map(([k, label]) => h('button', { type: 'button', class: 'seg', 'aria-pressed': String(k === kind), onclick: () => {
      kind = k;
      kinds.forEach(([kk], i) => segs[i].setAttribute('aria-pressed', String(kk === k)));
      hint.textContent = HINT[k];
    } }, label));
    const HINT = {
      pdf: 'Para imprimir ou ler no celular.',
      md: 'Texto simples: cola no Notion, Obsidian ou Google Docs mantendo títulos e listas.',
    };
    const hint = h('p', { class: 'field-hint' }, HINT[kind]);
    const kp = h('input', { type: 'checkbox', checked: true });
    const mine = h('input', { type: 'checkbox', checked: true });
    const submit = h('button', { type: 'submit', class: 'btn primary' }, 'Exportar');
    return h('form', { class: 'modal-body', onsubmit: async (e) => {
      e.preventDefault();
      await flush();
      const md = notesMarkdown(board, state.data.cards, { keyPoints: kp.checked, myCards: mine.checked });
      if (!md) return toast('Este quadro ainda não tem anotações nem cartões seus para exportar.');
      submit.disabled = true;
      submit.textContent = 'Exportando…';
      try {
        const content = kind === 'pdf' ? printableHtml(board.title, markdown(md).innerHTML) : md;
        const r = await window.trilho.saveExport(kind, exportName(board, kind), content);
        close(r);
        if (r) toastWithFolder(`Exportado: ${r.name}`);
      } catch (err) {
        console.error(err);
        toast('Não foi possível exportar. Tente outra pasta.', 'error');
        submit.disabled = false;
        submit.textContent = 'Exportar';
      }
    } },
      h('h2', {}, 'Exportar anotações'),
      h('p', { class: 'muted' }, `As anotações de "${board.title}", na ordem da trilha. Aulas sem anotação ficam de fora.`),
      h('div', { class: 'segmented' }, segs),
      hint,
      h('label', { class: 'check' }, kp, 'Incluir os pontos essenciais de cada aula'),
      h('label', { class: 'check' }, mine, 'Incluir os cartões que você criou'),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => close(null) }, 'Cancelar'),
        submit));
  });
}

// Aviso com botão para abrir a pasta do arquivo.
function toastWithFolder(text) {
  toast(text);
  const el = document.getElementById('toast');
  el.append(' ', h('button', { class: 'link-btn toast-action', onclick: () => window.trilho.showExport() }, 'Abrir pasta'));
}
