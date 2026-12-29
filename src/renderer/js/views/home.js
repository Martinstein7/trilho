// Tela inicial: a próxima parada com "Continuar", o tempo estudado na semana
// e um mapa único com todas as linhas.
import { h, lineStyle, plural, joinSep } from '../ui.js';
import { icon } from '../icons.js';
import { go } from '../app.js';
import { state, boards, pendingCards } from '../state.js';
import { nextStop, boardProgress } from '../core/progress.js';
import { lineStrip } from '../subway.js';
import { openNewBoard } from '../newboard.js';
import { db } from '../db.js';
import { weekStart, formatMinutes } from '../core/dates.js';
import { loadProgress } from '../progress-data.js';

export const name = 'home';

function weekStats() {
  const el = h('p', { class: 'week' }, '\u00a0');
  db.studyMinutesSince(weekStart().toISOString()).then((r) => {
    const min = Math.round(r?.m || 0);
    el.replaceChildren(...(min >= 1
      ? ['Você estudou ', h('strong', {}, formatMinutes(min)), ` esta semana, em ${plural(r.n, 'sessão', 'sessões')}.`]
      : ['Nenhuma sessão de estudo nesta semana ainda.']));
  }).catch(() => el.replaceChildren());
  return el;
}

// Uma linha com o ponto mais fraco agora, quando houver.
function weakHint() {
  const el = h('p', { class: 'weak-hint', hidden: true });
  loadProgress({ limit: 1 }).then(({ weak }) => {
    const w = weak[0];
    if (!w) return;
    el.replaceChildren(
      icon('chart'),
      h('span', {}, 'Seu ponto mais fraco agora: ', h('strong', {}, w.label), ` · ${w.boardTitle}`),
      h('button', { class: 'link-btn', type: 'button', onclick: () => go('practice', { boardId: w.boardId, lessonId: w.lessonId, point: w.point }) }, 'Revisar'),
      h('button', { class: 'link-btn', type: 'button', onclick: () => go('progress') }, 'Ver todos'));
    el.hidden = false;
  }).catch(() => {});
  return el;
}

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
            h('button', { class: 'btn primary big', onclick: openNewBoard }, icon('plus'), 'Novo quadro'))));

  const stats = h('div', { class: 'home-stats' },
    weekStats(),
    due ? h('button', { class: 'review-note', onclick: () => go('review') }, icon('cards'), `${plural(due, 'cartão', 'cartões')} para revisar hoje`, icon('arrow')) : null,
    weakHint());

  // Mapa único: cada quadro é uma linha; só a próxima parada geral fica em destaque.
  const map = h('section', { class: 'lines', 'aria-label': 'Mapa das linhas' },
    h('div', { class: 'section-head' },
      h('h2', {}, 'Mapa das linhas'),
      h('button', { class: 'btn', onclick: openNewBoard }, icon('plus'), 'Novo quadro')),
    h('div', { class: 'map' },
      all.length
        ? h('div', { class: 'map-scroll' }, all.map((b) => {
            const p = boardProgress(b);
            const highlight = stop && stop.board.id === b.id ? stop.index : -1;
            return h('div', { class: 'map-row', style: lineStyle(b.color) },
              h('button', { class: 'map-label', onclick: () => go('board', { boardId: b.id }), title: b.title },
                h('span', { class: 'line-badge', 'aria-hidden': 'true' }, b.title.slice(0, 1).toUpperCase()),
                h('span', { class: 'map-name' }, b.title),
                h('span', { class: 'map-progress' }, `${p.done} de ${p.total} estações`)),
              lineStrip(b, (lesson) => go('lesson', { boardId: b.id, lessonId: lesson.id }), { highlight, pin: highlight >= 0 ? 'Próxima parada' : '' }));
          }))
        : h('p', { class: 'map-empty' }, 'Nenhuma linha ainda. Crie um quadro e ele aparece aqui.')));

  // Sem quadros, só o convite para criar o primeiro: nada de mapa vazio nem botão repetido.
  if (!all.length) return h('div', { class: 'page home' }, hero);
  // Linhas longas: o mapa já abre mostrando a próxima parada.
  requestAnimationFrame(() => {
    const scroller = map.querySelector('.map-scroll');
    const next = map.querySelector('.stop.next');
    if (!scroller || !next) return;
    const label = map.querySelector('.map-label')?.offsetWidth || 0;
    const s = scroller.getBoundingClientRect();
    const n = next.getBoundingClientRect();
    if (n.right > s.right - 24) scroller.scrollLeft += n.left - s.left - label - 2 * n.width;
  });
  return h('div', { class: 'page home' }, hero, stats, map);
}

// "Tenho 10 minutos": revisa os cartões pendentes ou abre a aula atual em 80/20 por 10 minutos.
function tenMinutes(stop) {
  if (pendingCards().length) go('review', { quick: true });
  else go('lesson', { boardId: stop.board.id, lessonId: stop.lesson.id, quick: true });
}
