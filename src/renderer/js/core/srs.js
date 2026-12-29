// Revisão espaçada simplificada (inspirada no SM-2) com três botões:
// Errei, Lembrei e Fácil.
import { addDays, toDay } from './dates.js';

export const RATINGS = ['errei', 'lembrei', 'facil'];

export function newCard({ id, boardId, lessonId, front, back, point = '', source = 'ai' }) {
  return { id, boardId, lessonId, front, back, point, source, due: null, interval: 0, ease: 2.5, reps: 0, lapses: 0 };
}

// Devolve uma cópia do cartão com a próxima data de revisão.
export function reviewCard(card, rating, today = toDay()) {
  if (!RATINGS.includes(rating)) throw new Error(`Avaliação inválida: ${rating}`);
  const c = { ...card };
  if (rating === 'errei') {
    c.reps = 0;
    c.lapses += 1;
    c.ease = Math.max(1.3, round2(c.ease - 0.2));
    c.interval = 1;
  } else if (rating === 'lembrei') {
    c.interval = c.reps === 0 ? 1 : c.reps === 1 ? 3 : Math.max(c.interval + 1, Math.round(c.interval * c.ease));
    c.reps += 1;
  } else {
    c.interval = c.reps === 0 ? 3 : c.reps === 1 ? 6 : Math.max(c.interval + 2, Math.round(c.interval * c.ease * 1.3));
    c.ease = round2(c.ease + 0.15);
    c.reps += 1;
  }
  c.due = addDays(today, c.interval);
  c.lastReview = today;
  return c;
}

// Cartões que já entraram na revisão e vencem hoje ou antes.
export function dueCards(cards, today = toDay()) {
  return cards.filter((c) => c.due && c.due <= today).sort((a, b) => a.due.localeCompare(b.due));
}

// Coloca na revisão os cartões de uma aula que ainda não foram agendados.
export function scheduleLessonCards(cards, lessonId, today = toDay()) {
  return cards.map((c) => (c.lessonId === lessonId && !c.due ? { ...c, due: addDays(today, 1) } : c));
}

function round2(n) {
  return Math.round(n * 100) / 100;
}
