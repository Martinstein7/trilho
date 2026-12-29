// Criar, editar e apagar cartões à mão. Usado na aula (aba Cartões), no treino e nos grifos.
import { h, modal, toast, confirmDialog } from './ui.js';
import { newCard } from './core/srs.js';
import { uid } from './core/model.js';
import { addDays, toDay } from './core/dates.js';
import { state, addCards, updateCards, changed } from './state.js';
import { db } from './db.js';

export const SOURCE_LABEL = { user: 'Feito por você', highlight: 'Do grifo' };

// Cartão novo de uma aula já concluída entra na revisão de amanhã; senão espera a aula acabar.
export function createCard({ board, lesson, front, back, point = '', source = 'user' }) {
  const card = newCard({ id: uid('c'), boardId: board.id, lessonId: lesson.id, front, back, point, source });
  if (lesson.done) card.due = addDays(toDay(), 1);
  addCards([card]);
  return card;
}

export async function deleteCard(card) {
  if (!(await confirmDialog('Apagar cartão?', card.front, 'Apagar'))) return false;
  state.data.cards = state.data.cards.filter((c) => c.id !== card.id);
  db.deleteCard(card.id);
  changed();
  toast('Cartão apagado.');
  return true;
}

// Abre o editor. Devolve o cartão salvo, 'deleted' ou null (cancelou).
export function cardDialog({ board, lesson, card = null, front = '', back = '', point = '', source = 'user' }) {
  return modal((close) => {
    const f = h('textarea', { class: 'field', rows: 3, maxlength: 4000, placeholder: 'A pergunta ou o termo' });
    const b = h('textarea', { class: 'field', rows: 4, maxlength: 8000, placeholder: 'A resposta' });
    f.value = card?.front ?? front;
    b.value = card?.back ?? back;
    const current = card?.point ?? point;
    const points = [...new Set([...(lesson.keyPoints || []), ...(current ? [current] : [])])];
    const sel = h('select', { class: 'field' },
      h('option', { value: '' }, 'Nenhum'),
      points.map((p) => h('option', { value: p, selected: p === current }, p)));
    const remove = card ? h('button', { type: 'button', class: 'btn ghost danger', onclick: async () => {
      if (await deleteCard(card)) close('deleted');
    } }, 'Apagar') : null;
    setTimeout(() => f.focus(), 0);
    return h('form', { class: 'modal-body card-editor', onsubmit: (e) => {
      e.preventDefault();
      const fv = f.value.trim();
      const bv = b.value.trim();
      if (!fv) return f.focus();
      if (!bv) return b.focus();
      if (card) {
        const updated = { ...card, front: fv, back: bv, point: sel.value };
        updateCards([updated]);
        close(updated);
      } else {
        close(createCard({ board, lesson, front: fv, back: bv, point: sel.value, source }));
      }
    } },
      h('h2', {}, card ? 'Editar cartão' : 'Novo cartão'),
      h('label', { class: 'label' }, 'Frente', f),
      h('label', { class: 'label' }, 'Verso', b),
      h('label', { class: 'label' }, 'Ponto essencial', sel,
        h('span', { class: 'field-hint' }, 'Com o ponto, os erros neste cartão contam nos seus pontos fracos.')),
      h('div', { class: 'actions' },
        remove,
        h('span', { class: 'spacer' }),
        h('button', { type: 'button', class: 'btn ghost', onclick: () => close(null) }, 'Cancelar'),
        h('button', { type: 'submit', class: 'btn primary' }, 'Salvar')));
  });
}
