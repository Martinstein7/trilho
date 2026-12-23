// Linha de metrô: cada aula é uma estação, a próxima parada fica em destaque.
import { h, lineStyle } from './ui.js';
import { lessonState, nextLessonIndex } from './core/progress.js';

const STATE_LABEL = { done: 'concluída', available: 'liberada', locked: 'bloqueada' };

// Linha horizontal compacta, usada na tela inicial.
export function lineStrip(board, onStation) {
  const next = nextLessonIndex(board);
  return h('ol', { class: 'strip', style: lineStyle(board.color), 'aria-label': `Linha ${board.title}` },
    board.lessons.map((lesson, i) => {
      const st = lessonState(board, i);
      const isNext = i === next;
      return h('li', { class: `stop ${st}${isNext ? ' next' : ''}` },
        h('button', {
          type: 'button',
          class: 'station',
          disabled: st === 'locked',
          title: `${i + 1}. ${lesson.title} (${STATE_LABEL[st]})`,
          'aria-label': `${i + 1}. ${lesson.title}, ${isNext ? 'próxima parada' : STATE_LABEL[st]}`,
          onclick: () => onStation(lesson, i),
        }),
        h('span', { class: 'stop-name' }, lesson.title));
    }));
}
