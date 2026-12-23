// Tela inicial: a próxima parada em destaque, "Continuar" e as linhas dos quadros.
import { h, lineStyle } from '../ui.js';
import { icon } from '../icons.js';
import { go } from '../app.js';
import { state, boards, pendingCards } from '../state.js';
import { nextStop, boardProgress } from '../core/progress.js';
import { lineStrip } from '../subway.js';
import { plural, joinSep } from '../ui.js';
import { openNewBoard } from '../newboard.js';

export const name = 'home';

export function render() {
  const all = boards();
  const stop = nextStop(all, state.data.lastBoardId);
  const due = pendingCards().length;

  const hero = stop
    ? h('section', { class: 'hero', style: lineStyle(stop.board.color) },
        h('div', { class: 'hero-line', 'aria-hidden': 'true' }, h('span', { class: 'hero-dot' })),
        h('div', { class: 'hero-body' },
          h('p', { class: 'eyebrow' }, joinSep(['Próxima parada', `Linha ${stop.board.title}`, `Estação ${stop.index + 1} de ${stop.board.lessons.length}`])),
          h('h1', {}, stop.lesson.title),
          stop.lesson.objective ? h('p', { class: 'hero-objective' }, stop.lesson.objective) : null,
          h('div', { class: 'row wrap hero-actions' },
            h('button', { class: 'btn line big', onclick: () => go('lesson', { boardId: stop.board.id, lessonId: stop.lesson.id }) }, 'Continuar', icon('arrow')),
            h('button', { class: 'btn big', onclick: () => tenMinutes(stop) }, icon('clock'), 'Tenho 10 minutos'))))
    : h('section', { class: 'hero empty' },
        h('div', { class: 'hero-body' },
          h('p', { class: 'eyebrow' }, all.length ? 'Todas as linhas concluídas' : 'Comece por aqui'),
          h('h1', {}, all.length ? 'Você chegou ao fim de todas as linhas.' : 'Crie seu primeiro quadro de estudo.'),
          h('p', { class: 'hero-objective' }, 'Diga um tema e a IA monta a trilha de aulas em ordem.'),
          h('div', { class: 'row wrap hero-actions' },
            h('button', { class: 'btn primary big', onclick: openNewBoard }, icon('plus'), 'Novo quadro'),
            due ? h('button', { class: 'btn big', onclick: () => go('review') }, icon('cards'), `Revisar ${plural(due, 'cartão', 'cartões')}`) : null)));

  const reviewNote = due && stop
    ? h('button', { class: 'review-note', onclick: () => go('review') },
        icon('cards'), h('span', {}, h('strong', {}, plural(due, 'cartão para revisar', 'cartões para revisar')), ' hoje. Leva poucos minutos.'), icon('arrow'))
    : null;

  const lines = h('section', { class: 'lines' },
    h('div', { class: 'section-head' },
      h('h2', {}, 'Suas linhas'),
      h('button', { class: 'btn', onclick: openNewBoard }, icon('plus'), 'Novo quadro')),
    all.length
      ? all.map((b) => {
          const p = boardProgress(b);
          return h('article', { class: 'line-card', style: lineStyle(b.color) },
            h('div', { class: 'line-head' },
              h('button', { class: 'line-title', onclick: () => go('board', { boardId: b.id }) },
                h('span', { class: 'line-badge' }, b.title.slice(0, 1).toUpperCase()), b.title),
              h('span', { class: 'muted' }, `${p.done} de ${p.total} estações`)),
            lineStrip(b, (lesson) => go('lesson', { boardId: b.id, lessonId: lesson.id })));
        })
      : h('p', { class: 'muted' }, 'Nenhum quadro ainda.'));

  return h('div', { class: 'page' }, hero, reviewNote, lines);
}

// "Tenho 10 minutos": revisa os cartões pendentes ou abre a aula atual em 80/20 por 10 minutos.
function tenMinutes(stop) {
  if (pendingCards().length) go('review', { quick: true });
  else go('lesson', { boardId: stop.board.id, lessonId: stop.lesson.id, quick: true });
}
