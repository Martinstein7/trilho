// Progresso: ritmo de estudo (dias seguidos, calendário, tempo) e pontos fracos com o que fazer.
import { h, clear, lineStyle, plural, joinSep } from '../ui.js';
import { icon } from '../icons.js';
import { go } from '../app.js';
import { state, boards, getLesson } from '../state.js';
import { toDay, formatMinutes, weekStart } from '../core/dates.js';
import { activityByDay, streak, calendar, minutesByWeek, minutesByBoard } from '../core/stats.js';
import { describeWeak } from '../core/weak.js';
import { loadProgress, cardsForPoint } from '../progress-data.js';

export const name = 'progress';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const dayLabel = (d) => { const [y, m, dd] = d.split('-').map(Number); return `${dd} de ${MONTHS[m - 1]}${y !== new Date().getFullYear() ? ` de ${y}` : ''}`; };

function stat(value, label) {
  return h('div', { class: 'stat' }, h('strong', {}, value), h('span', {}, label));
}

function calendarView(act) {
  const today = toDay();
  const cols = calendar(act, { weeks: 26, today });
  const title = (c) => (c.minutes ? `${dayLabel(c.date)}: ${formatMinutes(c.minutes)}` : act.active.has(c.date) ? `${dayLabel(c.date)}: revisão` : `${dayLabel(c.date)}: sem estudo`);
  // Nome do mês na coluna em que ele começa; o primeiro só aparece se tiver espaço até o próximo.
  const monthOf = (i) => Number(cols[i][0].date.slice(5, 7));
  const starts = cols.map((_, i) => i === 0 || monthOf(i) !== monthOf(i - 1));
  const months = cols.map((_, i) => {
    if (!starts[i]) return h('span', {});
    const nextStart = starts.findIndex((s, j) => j > i && s);
    const room = (nextStart < 0 ? cols.length : nextStart) - i;
    return h('span', {}, room >= 3 ? MONTHS[monthOf(i) - 1] : '');
  });
  return h('div', { class: 'cal', role: 'img', 'aria-label': 'Calendário dos dias estudados nas últimas 26 semanas' },
    h('div', { class: 'cal-months', 'aria-hidden': 'true' }, months),
    h('div', { class: 'cal-body' },
      h('div', { class: 'cal-days', 'aria-hidden': 'true' }, ['Seg', '', 'Qua', '', 'Sex', '', ''].map((d) => h('span', {}, d))),
      h('div', { class: 'cal-grid' }, cols.map((col) => h('div', { class: 'cal-col' },
        col.map((c) => h('span', { class: `cal-cell l${c.level}${c.future ? ' future' : ''}${c.date === today ? ' today' : ''}`, title: c.future ? null : title(c) })))))),
    h('div', { class: 'cal-legend', 'aria-hidden': 'true' }, 'Menos', [0, 1, 2, 3, 4].map((l) => h('span', { class: `cal-cell l${l}` })), 'Mais'));
}

function weeksView(sessions) {
  const weeks = minutesByWeek(sessions, { weeks: 8 });
  const max = Math.max(30, ...weeks.map((w) => w.minutes));
  const current = toDay(weekStart());
  return h('div', { class: 'bars', role: 'list', 'aria-label': 'Minutos estudados por semana' },
    weeks.map((w) => h('div', { class: `bar${w.week === current ? ' now' : ''}`, role: 'listitem', title: `Semana de ${dayLabel(w.week)}: ${formatMinutes(w.minutes)}` },
      h('span', { class: 'bar-value' }, w.minutes ? formatMinutes(w.minutes) : '—'),
      h('span', { class: 'bar-track' }, h('span', { class: 'bar-fill', style: { height: `${Math.round((w.minutes / max) * 100)}%` } })),
      h('span', { class: 'bar-label' }, w.week === current ? 'Esta' : dayLabel(w.week).replace(/ de \d+$/, '')))));
}

function boardsView(sessions) {
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const rows = minutesByBoard(sessions, boards(), since);
  if (!rows.length) return h('p', { class: 'muted' }, 'Nenhuma sessão nos últimos 30 dias.');
  const max = rows[0].minutes;
  return h('ul', { class: 'board-time' }, rows.map((r) => h('li', { style: lineStyle(r.color) },
    h('span', { class: 'board-time-name' }, r.title),
    h('span', { class: 'board-time-track' }, h('span', { class: 'board-time-fill', style: { width: `${Math.max(4, Math.round((r.minutes / max) * 100))}%` } })),
    h('span', { class: 'board-time-min' }, formatMinutes(r.minutes)))));
}

export function weakItem(w, { compact = false } = {}) {
  const { lesson } = getLesson(w.boardId, w.lessonId);
  const cards = lesson ? cardsForPoint(state.data.cards, lesson, w.point) : [];
  return h('li', { class: 'weak-item', style: lineStyle(w.color) },
    h('span', { class: 'line-badge', 'aria-hidden': 'true' }, (w.boardTitle || '?').slice(0, 1).toUpperCase()),
    h('div', { class: 'weak-body' },
      h('p', { class: 'eyebrow' }, joinSep([w.boardTitle, w.point ? w.lessonTitle : 'Aula inteira'])),
      h('h3', {}, w.label),
      compact ? null : h('p', { class: 'weak-why' }, describeWeak(w)),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn line small', type: 'button', onclick: () => go('practice', { boardId: w.boardId, lessonId: w.lessonId, point: w.point }) }, icon('spark'), 'Revisar com material'),
        cards.length ? h('button', { class: 'btn small', type: 'button', onclick: () => go('practice', { boardId: w.boardId, lessonId: w.lessonId, point: w.point, cardsOnly: true }) }, icon('cards'), `Treinar ${plural(cards.length, 'cartão', 'cartões')}`) : null)));
}

export async function render() {
  const root = h('div', { class: 'page progress' }, h('h1', {}, 'Progresso'), h('p', { class: 'muted' }, 'Carregando…'));
  let data;
  try {
    data = await loadProgress();
  } catch (e) {
    console.error(e);
    clear(root, h('h1', {}, 'Progresso'), h('p', { class: 'muted' }, 'Não foi possível carregar seu progresso agora.'));
    return root;
  }
  const act = activityByDay(data);
  const today = toDay();
  const monthAgo = toDay(new Date(Date.now() - 29 * 86400000));
  const daysMonth = [...act.active].filter((d) => d >= monthAgo && d <= today).length;
  const weekMin = minutesByWeek(data.sessions, { weeks: 1 })[0].minutes;
  const st = streak(act.active, today);

  const weak = data.weak.length
    ? h('ol', { class: 'weak-list' }, data.weak.map((w) => weakItem(w)))
    : h('div', { class: 'empty-note' },
        h('p', {}, h('strong', {}, 'Nenhum ponto fraco agora.')),
        h('p', { class: 'muted' }, 'Eles aparecem quando você erra perguntas, deixa pontos de fora na explicação ou esquece cartões sobre o mesmo assunto.'));

  clear(root,
    h('h1', {}, 'Progresso'),
    h('section', { class: 'card-section weak-section', 'aria-labelledby': 'weak-title' },
      h('div', { class: 'section-head' }, h('h2', { id: 'weak-title' }, 'Onde concentrar o estudo')),
      data.weak.length ? h('p', { class: 'muted' }, 'Do que você mais erra para o que menos erra. Erros recentes pesam mais; um ponto sai da lista quando você acerta duas vezes seguidas.') : null,
      weak),
    h('section', { class: 'card-section' },
      h('h2', {}, 'Ritmo'),
      h('div', { class: 'stats' },
        stat(plural(st, 'dia', 'dias'), st === 1 ? 'seguido' : 'seguidos'),
        stat(formatMinutes(weekMin), 'nesta semana'),
        stat(String(daysMonth), daysMonth === 1 ? 'dia estudado em 30' : 'dias estudados em 30')),
      calendarView(act)),
    h('div', { class: 'progress-cols' },
      h('section', { class: 'card-section' }, h('h2', {}, 'Tempo por semana'), weeksView(data.sessions)),
      h('section', { class: 'card-section' }, h('h2', {}, 'Tempo por quadro'), h('p', { class: 'muted' }, 'Últimos 30 dias.'), boardsView(data.sessions))));
  return root;
}
