// Treino de flashcards: frente, "Mostrar resposta", depois Errei, Lembrei ou Fácil.
// Usado no fechamento da aula e na revisão espaçada.
import { h, clear, lineStyle } from './ui.js';
import { reviewCard } from './core/srs.js';
import { toDay } from './core/dates.js';
import { state, changed } from './state.js';
import { db } from './db.js';
import { bindKeys } from './shortcuts.js';

const RATING_LABEL = { errei: 'Errei', lembrei: 'Lembrei', facil: 'Fácil' };

// cards: lista de cartões; onFinish(contagem) quando acabar.
export function cardTrainer(cards, { onFinish, color } = {}) {
  const box = h('div', { class: 'trainer', style: color ? lineStyle(color) : null });
  const queue = [...cards];
  const counts = { errei: 0, lembrei: 0, facil: 0 };
  let total = queue.length;
  let doneCount = 0;

  // Atalhos: clicam no botão visível com a tecla correspondente.
  const press = (key) => () => box.querySelector(`.card-actions:not([hidden]) [data-key="${key}"]`)?.click();
  const visible = (key) => () => !!box.querySelector(`.card-actions:not([hidden]) [data-key="${key}"]`);
  const unbind = bindKeys(box, 'Cartões', [
    { keys: [' '], label: 'Mostrar resposta', run: press(' '), when: visible(' ') },
    { keys: ['e'], label: 'Editar ou apagar o cartão', run: () => box.querySelector('.trainer-top button')?.click() },
    ...['Errei', 'Lembrei', 'Fácil'].map((label, i) => ({ keys: [String(i + 1)], label, run: press(String(i + 1)), when: visible(String(i + 1)) })),
  ]);

  function show() {
    const card = queue.shift();
    if (!card) {
      unbind();
      return onFinish?.(counts);
    }
    const frontP = h('p', { class: 'card-front' }, card.front);
    const backP = h('p', {}, card.back);
    const back = h('div', { class: 'card-back', hidden: true }, backP);
    // Corrigir o cartão no meio do treino (ou apagar).
    const edit = async () => {
      const { cardDialog } = await import('./cardeditor.js');
      const board = state.data.boards.find((b) => b.id === card.boardId);
      const lesson = board?.lessons.find((l) => l.id === card.lessonId);
      if (!lesson) return;
      const r = await cardDialog({ board, lesson, card: state.data.cards.find((c) => c.id === card.id) ?? card });
      if (r === 'deleted') {
        for (let i = queue.length - 1; i >= 0; i -= 1) if (queue[i].id === card.id) { queue.splice(i, 1); total -= 1; }
        total -= 1;
        show();
      } else if (r) {
        Object.assign(card, { front: r.front, back: r.back, point: r.point });
        frontP.textContent = r.front;
        backP.textContent = r.back;
      }
    };
    const rate = (rating) => {
      counts[rating] += 1;
      const updated = reviewCard(card, rating, toDay());
      const i = state.data.cards.findIndex((c) => c.id === card.id);
      if (i >= 0) state.data.cards[i] = updated;
      db.reviewCard(updated, rating);
      changed();
      // Errou: o cartão volta no fim desta rodada também.
      if (rating === 'errei') { queue.push(updated); total += 1; }
      doneCount += 1;
      show();
    };
    const actions = h('div', { class: 'card-actions' },
      h('button', { class: 'btn big', 'data-key': ' ', onclick: () => { back.hidden = false; reveal.hidden = true; rates.hidden = false; rates.querySelector('button').focus(); } }, 'Mostrar resposta'));
    const reveal = actions;
    const rates = h('div', { class: 'card-actions rates', hidden: true },
      ['errei', 'lembrei', 'facil'].map((r, i) => h('button', { class: `btn big rate-${r}`, 'data-key': String(i + 1), onclick: () => rate(r) },
        RATING_LABEL[r], h('kbd', {}, String(i + 1)))));
    clear(box,
      h('div', { class: 'trainer-top' },
        h('p', { class: 'trainer-count muted' }, `Cartão ${doneCount + 1} de ${total}`),
        h('button', { class: 'btn ghost small', onclick: edit }, 'Editar', h('kbd', {}, 'E'))),
      h('div', { class: 'flashcard' }, frontP, back),
      reveal, rates,
      h('p', { class: 'muted hint' }, 'Responda mentalmente antes de virar. Atalhos: espaço vira, 1, 2 e 3 avaliam, E edita.'));
    reveal.querySelector('button').focus();
  }

  if (!queue.length) {
    box.append(h('p', { class: 'muted' }, 'Nenhum cartão.'));
  } else {
    show();
  }
  return box;
}
