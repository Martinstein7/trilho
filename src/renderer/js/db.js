// Gravações pequenas no banco (processo principal). Cada função grava só o que mudou.
// As gravações entram numa fila: saem em ordem e flush() espera todas terminarem.
import { toast } from './ui.js';

let queue = Promise.resolve();
let failedOnce = false;

function op(name, ...args) {
  const p = queue.then(() => window.trilho.db(name, args));
  queue = p.catch((e) => {
    console.error(`Falha ao gravar (${name}):`, e);
    if (!failedOnce) {
      failedOnce = true;
      toast('Não foi possível gravar uma alteração. Tente de novo; se continuar, reinicie o app.', 'error');
      setTimeout(() => (failedOnce = false), 5000);
    }
  });
  return p;
}

// Espera todas as gravações pendentes.
export function flushWrites() {
  return queue;
}

const boardFields = (b) => ({ id: b.id, title: b.title, level: b.level, goal: b.goal, minutesPerSession: b.minutesPerSession, color: b.color, sample: b.sample, createdAt: b.createdAt });
const lessonFields = (l) => ({ id: l.id, title: l.title, objective: l.objective, keyPoints: l.keyPoints, content: l.content, done: l.done, forced: l.forced, bestPercent: l.bestPercent, searchFailed: l.searchFailed });

export const db = {
  createBoard: (board, cards) => op('createBoardTree', board, cards),
  saveBoard: (board) => op('saveBoard', boardFields(board)),
  deleteBoard: (id) => op('deleteBoard', id),
  saveLesson: (board, lesson) => op('saveLesson', board.id, lessonFields(lesson), board.lessons.indexOf(lesson)),
  reorderLessons: (board) => op('reorderLessons', board.id, board.lessons.map((l) => l.id)),
  deleteLesson: (id) => op('deleteLesson', id),
  setMaterials: (lesson) => op('setMaterials', lesson.id, lesson.materials),
  saveNote: (lessonId, text) => op('saveNote', lessonId, text),
  addChat: (lessonId, role, text) => op('addChat', lessonId, role, text),
  setQuiz: (lessonId, questions) => op('setQuiz', lessonId, questions),
  recordAttempt: (lesson, attempt) => op('recordAttempt', lesson.id, attempt, { done: lesson.done, forced: lesson.forced, bestPercent: lesson.bestPercent }),
  setProgress: (lesson) => op('setLessonProgress', lesson.id, { done: lesson.done, forced: lesson.forced, bestPercent: lesson.bestPercent }),
  setReinforcement: (lessonId, rf) => op('setReinforcement', lessonId, rf),
  setReinforcementDismissed: (lessonId, dismissed) => op('setReinforcementDismissed', lessonId, dismissed),
  saveCards: (cards) => op('saveCards', cards),
  reviewCard: (card, rating) => op('reviewCard', card, rating),
  setSetting: (key, value) => op('setSetting', key, value),
  startSession: (s) => op('startSession', s),
  endSession: (id, minutes) => op('endSession', id, minutes),
  studyMinutesSince: (iso) => window.trilho.db('studyMinutesSince', [iso]),
  search: (text) => window.trilho.db('search', [text]),
  recordPractice: (lessonId, answers) => op('recordPractice', lessonId, answers),
  // Leitura direta (sem fila): respostas, revisões, tentativas e sessões desde a data.
  progressData: (sinceIso) => window.trilho.db('progressData', [sinceIso]),
  deleteCard: (id) => op('deleteCard', id),
  saveHighlight: (hl) => op('saveHighlight', hl),
  deleteHighlight: (id) => op('deleteHighlight', id),
  // Leitura depois das gravações pendentes: os grifos de um material.
  highlightsFor: (materialId) => queue.then(() => window.trilho.db('highlightsFor', [materialId])),
};
