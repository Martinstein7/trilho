// Progresso de um quadro: quais aulas estão concluídas, liberadas ou bloqueadas.
// A aula i fica liberada quando é a primeira ou quando a anterior foi concluída.
import { isPassing } from './grading.js';

export function lessonState(board, index) {
  const l = board.lessons[index];
  if (!l) return 'locked';
  if (l.done) return 'done';
  if (index === 0 || board.lessons[index - 1].done) return 'available';
  return 'locked';
}

export function nextLessonIndex(board) {
  const i = board.lessons.findIndex((l) => !l.done);
  return i;
}

export function boardProgress(board) {
  const total = board.lessons.length;
  const done = board.lessons.filter((l) => l.done).length;
  return { done, total, percent: total ? Math.round((done / total) * 100) : 0, finished: total > 0 && done === total };
}

// Registra uma tentativa com nota e conclui a aula se passou (ou se forçado).
// Devolve um novo quadro e se a aula passou.
export function recordAttempt(board, lessonId, attempt, threshold, { force = false } = {}) {
  let passed = false;
  const lessons = board.lessons.map((l) => {
    if (l.id !== lessonId) return l;
    passed = force || (attempt.percent != null && isPassing(attempt.percent, threshold));
    const attempts = [...(l.attempts || []), { ...attempt, passed, forced: force && !isPassing(attempt.percent ?? 0, threshold) }];
    return { ...l, attempts, done: l.done || passed, bestPercent: Math.max(l.bestPercent ?? 0, attempt.percent ?? 0) };
  });
  return { board: { ...board, lessons }, passed };
}

// Marca a aula como concluída mesmo sem nota suficiente ("Passar mesmo assim").
export function forcePass(board, lessonId) {
  return { ...board, lessons: board.lessons.map((l) => (l.id === lessonId ? { ...l, done: true, forced: true } : l)) };
}

// A próxima parada entre todos os quadros: a próxima aula do quadro usado por último,
// ou do primeiro quadro que ainda tem aulas.
export function nextStop(boards, lastBoardId) {
  const ordered = [...boards].sort((a, b) => (a.id === lastBoardId ? -1 : b.id === lastBoardId ? 1 : 0));
  for (const b of ordered) {
    const i = nextLessonIndex(b);
    if (i >= 0) return { board: b, lesson: b.lessons[i], index: i };
  }
  return null;
}
