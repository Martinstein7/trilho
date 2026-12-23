// Diálogo de novo quadro: tema, nível, objetivo e minutos por sessão.
import { h, modal, toast } from './ui.js';
import { icon } from './icons.js';
import { go } from './app.js';
import { showAiError } from './ai.js';

const LEVELS = ['iniciante', 'intermediário', 'avançado'];

export function openNewBoard() {
  return modal((close) => {
    const topic = h('input', { type: 'text', class: 'field', placeholder: 'Ex.: Física Quântica, Cibersegurança, Excel', required: true });
    const level = h('select', { class: 'field' }, LEVELS.map((l) => h('option', { value: l }, l[0].toUpperCase() + l.slice(1))));
    const goal = h('input', { type: 'text', class: 'field', placeholder: 'Opcional. Ex.: passar na prova de março' });
    const minutes = h('input', { type: 'number', class: 'field', min: 5, max: 180, value: 25 });
    const submit = h('button', { type: 'submit', class: 'btn primary' }, icon('spark'), 'Montar trilha');
    const status = h('p', { class: 'muted', hidden: true });
    setTimeout(() => topic.focus(), 0);
    return h('form', { class: 'modal-body', onsubmit: async (e) => {
      e.preventDefault();
      if (!topic.value.trim()) return topic.focus();
      submit.disabled = true;
      status.hidden = false;
      status.textContent = 'A IA está montando as aulas em ordem…';
      try {
        const { createBoard } = await import('./flows.js');
        const board = await createBoard({
          title: topic.value.trim(),
          level: level.value,
          goal: goal.value.trim(),
          minutesPerSession: Math.min(180, Math.max(5, Number(minutes.value) || 25)),
        });
        close(true);
        toast(`Linha "${board.title}" criada com ${board.lessons.length} estações.`);
        go('board', { boardId: board.id });
      } catch (err) {
        submit.disabled = false;
        status.hidden = true;
        showAiError(err);
        if (err.code === 'no_key' || err.code === 'invalid_key') close(false);
      }
    } },
      h('h2', {}, 'Novo quadro'),
      h('label', { class: 'label' }, 'Tema', topic),
      h('div', { class: 'grid2' },
        h('label', { class: 'label' }, 'Nível', level),
        h('label', { class: 'label' }, 'Minutos por sessão', minutes)),
      h('label', { class: 'label' }, 'Objetivo', goal),
      status,
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => close(false) }, 'Cancelar'),
        submit));
  });
}
