// Treino de flashcards: frente, "Mostrar resposta", depois Errei, Lembrei ou Fácil.
// Usado no fechamento da aula e na revisão espaçada.
import { h, clear, lineStyle } from './ui.js';
import { reviewCard } from './core/srs.js';
import { toDay } from './core/dates.js';
import { state, changed } from './state.js';
import { db } from './db.js';

const RATING_LABEL = { errei: 'Errei', lembrei: 'Lembrei', facil: 'Fácil' };

// cards: lista de cartões; onFinish(contagem) quando acabar.
export function cardTrainer(cards, { onFinish, color } = {}) {
  const box = h('div', { class: 'trainer', style: color ? lineStyle(color) : null });
  const queue = [...cards];
  const counts = { errei: 0, lembrei: 0, facil: 0 };
  let total = queue.length;
  let doneCount = 0;

  const keyHandler = (e) => {
    if (!box.isConnected) return document.removeEventListener('keydown', keyHandler);
    if (e.target.closest('input, textarea')) return;
    const btn = box.querySelector(`[data-key="${e.key}"]`);
    if (btn) {
      e.preventDefault();
      btn.click();
    }
  };
  document.addEventListener('keydown', keyHandler);

  function show() {
    const card = queue.shift();
    if (!card) {
      document.removeEventListener('keydown', keyHandler);
      return onFinish?.(counts);
    }
    const back = h('div', { class: 'card-back', hidden: true }, h('p', {}, card.back));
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
      h('p', { class: 'trainer-count muted' }, `Cartão ${doneCount + 1} de ${total}`),
      h('div', { class: 'flashcard' }, h('p', { class: 'card-front' }, card.front), back),
      reveal, rates,
      h('p', { class: 'muted hint' }, 'Responda mentalmente antes de virar. Atalhos: espaço vira, 1, 2 e 3 avaliam.'));
    reveal.querySelector('button').focus();
  }

  if (!queue.length) {
    box.append(h('p', { class: 'muted' }, 'Nenhum cartão.'));
  } else {
    show();
  }
  return box;
}
