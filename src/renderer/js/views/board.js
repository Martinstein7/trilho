// Tela do quadro: a linha inteira na vertical, com as aulas como estações.
import { h, promptDialog, confirmDialog, toast, joinSep, lineStyle, openMenu } from '../ui.js';
import { icon } from '../icons.js';
import { go } from '../app.js';
import { state, getBoard, changed } from '../state.js';
import { db } from '../db.js';
import { lessonState, nextLessonIndex, boardProgress } from '../core/progress.js';
import { makeLesson, LINE_COLORS } from '../core/model.js';

export const name = 'board';

const edit = () => import('../trackedit.js');

const STATE_TEXT = { done: 'Concluída', available: 'Liberada', locked: 'Bloqueada' };

export function render({ boardId }) {
  const board = getBoard(boardId);
  if (!board) return h('div', { class: 'page' }, h('p', {}, 'Quadro não encontrado.'));
  const p = boardProgress(board);
  const next = nextLessonIndex(board);
  const rerender = () => go('board', { boardId });

  const header = h('header', { class: 'board-head', style: lineStyle(board.color) },
    h('button', { class: 'link-btn', onclick: () => go('home') }, 'Início'),
    h('div', { class: 'row board-title' },
      h('span', { class: 'line-badge big' }, board.title.slice(0, 1).toUpperCase()),
      h('div', {},
        h('h1', {}, board.title),
        h('p', { class: 'muted' }, joinSep([board.level && `Nível ${board.level}`, `${board.minutesPerSession} min por sessão`, `${p.done} de ${p.total} estações`])))),
    board.goal ? h('p', { class: 'board-goal' }, `Objetivo: ${board.goal}`) : null,
    h('div', { class: 'row wrap' },
      next >= 0 ? h('button', { class: 'btn line', onclick: () => go('lesson', { boardId, lessonId: board.lessons[next].id }) }, 'Continuar', icon('arrow')) : null,
      h('button', { class: 'btn', onclick: async () => {
        const t = await promptDialog('Renomear quadro', 'Nome do quadro', board.title);
        if (t) { board.title = t; db.saveBoard(board); rerender(); }
      } }, icon('edit'), 'Renomear'),
      h('button', { class: 'btn', onclick: async () => { const { exportNotesDialog } = await import('../exportnotes.js'); exportNotesDialog(board); } }, icon('file'), 'Exportar anotações'),
      colorPicker(board, rerender),
      h('button', { class: 'btn ghost danger', onclick: async () => {
        if (!(await confirmDialog('Remover quadro?', `"${board.title}" e todos os seus cartões serão apagados.`, 'Remover'))) return;
        state.data.boards = state.data.boards.filter((b) => b.id !== board.id);
        state.data.cards = state.data.cards.filter((c) => c.boardId !== board.id);
        db.deleteBoard(board.id);
        changed();
        toast('Quadro removido.');
        go('home');
      } }, icon('trash'), 'Remover')));

  const list = h('ol', { class: 'vline', style: lineStyle(board.color) },
    board.lessons.map((lesson, i) => {
      const st = lessonState(board, i);
      const isNext = i === next;
      return h('li', { class: `vstop ${st}${isNext ? ' next' : ''}` },
        h('span', { class: 'vstation', 'aria-hidden': 'true' }),
        h('div', { class: 'vstop-body' },
          h('button', { class: 'vstop-title', disabled: st === 'locked', onclick: () => go('lesson', { boardId, lessonId: lesson.id }) },
            h('span', { class: 'vstop-num' }, String(i + 1)), lesson.title),
          lesson.objective ? h('p', { class: 'vstop-obj' }, lesson.objective) : null,
          h('p', { class: 'vstop-meta' },
            isNext ? h('strong', {}, 'Próxima parada') : STATE_TEXT[st],
            lesson.bestPercent ? ` · melhor nota ${lesson.bestPercent}%` : '',
            lesson.forced ? ' · passou sem a nota mínima' : '')),
        h('div', { class: 'vstop-actions' },
          h('button', { class: 'btn ghost small icon-only', title: 'Editar aula', 'aria-label': `Editar ${lesson.title}`, onclick: (e) => openMenu(e.currentTarget, [
            { label: 'Renomear', icon: 'edit', onSelect: async () => {
              const t = await promptDialog('Renomear aula', 'Título da aula', lesson.title);
              if (t) { lesson.title = t; db.saveLesson(board, lesson); rerender(); }
            } },
            { label: 'Refazer com a IA', icon: 'spark', onSelect: async () => { const { redoDialog } = await edit(); if (await redoDialog(board, lesson)) rerender(); } },
            { label: 'Dividir em duas', icon: 'cards', onSelect: async () => { const { splitDialog } = await edit(); if (await splitDialog(board, lesson)) rerender(); } },
            { label: 'Inserir aula depois desta', icon: 'plus', onSelect: async () => { const { insertLessonAfter } = await edit(); if (await insertLessonAfter(board, i)) rerender(); } },
            'sep',
            i > 0 ? { label: 'Mover para cima', icon: 'up', onSelect: async () => { (await edit()).moveLesson(board, i, -1); rerender(); } } : null,
            i < board.lessons.length - 1 ? { label: 'Mover para baixo', icon: 'down', onSelect: async () => { (await edit()).moveLesson(board, i, 1); rerender(); } } : null,
            'sep',
            { label: 'Remover aula', icon: 'trash', danger: true, onSelect: async () => {
              if (!(await confirmDialog('Remover aula?', `"${lesson.title}" e seus cartões serão apagados.`, 'Remover'))) return;
              board.lessons = board.lessons.filter((l) => l.id !== lesson.id);
              state.data.cards = state.data.cards.filter((c) => c.lessonId !== lesson.id);
              db.deleteLesson(lesson.id);
              db.reorderLessons(board);
              changed();
              rerender();
            } },
          ].filter(Boolean).filter((x, k, all) => !(x === 'sep' && all[k - 1] === 'sep')), { iconFn: icon }) }, icon('more', 'icon dots'))));
    }));

  const add = h('button', { class: 'btn', onclick: async () => {
    const t = await promptDialog('Adicionar aula', 'Título da nova aula (entra no fim da linha)', '');
    if (!t) return;
    const lesson = makeLesson({ title: t });
    board.lessons.push(lesson);
    db.saveLesson(board, lesson);
    rerender();
  } }, icon('plus'), 'Adicionar aula');

  return h('div', { class: 'page narrow' }, header, list, add);
}

function colorPicker(board, rerender) {
  const sel = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Cor da linha' },
    LINE_COLORS.map((c) => h('button', {
      class: 'swatch', role: 'radio', 'aria-checked': String(board.color === c), 'aria-label': `Cor ${c}`,
      style: { background: c },
      onclick: () => { board.color = c; db.saveBoard(board); rerender(); },
    })));
  return sel;
}
