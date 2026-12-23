// Revisão espaçada: os cartões que vencem hoje, de todos os quadros, misturados.
import { h, clear, plural } from '../ui.js';
import { icon } from '../icons.js';
import { go } from '../app.js';
import { pendingCards, state } from '../state.js';
import { addDays, toDay } from '../core/dates.js';

export const name = 'review';

export function render({ quick = false } = {}) {
  const root = h('div', { class: 'page narrow review' });
  const due = pendingCards();
  const cards = quick ? due.slice(0, 20) : due;

  if (!cards.length) {
    const tomorrow = addDays(toDay(), 1);
    const soon = state.data.cards.filter((c) => c.due && c.due <= tomorrow).length;
    const scheduled = state.data.cards.filter((c) => c.due).length;
    clear(root,
      h('p', { class: 'eyebrow' }, 'Revisão'),
      h('h1', {}, 'Nada para revisar hoje.'),
      h('p', { class: 'lead' }, scheduled
        ? `${plural(scheduled, 'cartão agendado', 'cartões agendados')}. ${soon ? `Amanhã: ${plural(soon, 'cartão', 'cartões')}.` : ''}`
        : 'Os cartões entram na revisão quando você conclui uma aula ou treina os flashcards no fechamento.'),
      h('button', { class: 'btn primary', onclick: () => go('home') }, 'Voltar ao início'));
    return root;
  }

  // Mistura os cartões para intercalar temas.
  const shuffled = [...cards].sort(() => Math.random() - 0.5);
  const boardsById = Object.fromEntries(state.data.boards.map((b) => [b.id, b]));
  const color = shuffled.length && new Set(shuffled.map((c) => c.boardId)).size === 1 ? boardsById[shuffled[0].boardId]?.color : null;

  import('../cardtrainer.js').then(({ cardTrainer }) => {
    clear(root,
      h('p', { class: 'eyebrow' }, quick ? 'Tenho 10 minutos' : 'Revisão de hoje'),
      h('h1', {}, plural(cards.length, 'cartão', 'cartões')),
      cardTrainer(shuffled, { color, onFinish: (c) => clear(root,
        h('p', { class: 'eyebrow' }, 'Revisão concluída'),
        h('h1', {}, 'Feito por hoje.'),
        h('p', { class: 'lead' }, `Errei: ${c.errei}. Lembrei: ${c.lembrei}. Fácil: ${c.facil}.`),
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn primary', onclick: () => go('home') }, 'Voltar ao início', icon('arrow')))) }));
  });
  return root;
}
