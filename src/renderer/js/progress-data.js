// Junta o que está no banco (respostas, revisões, tentativas, sessões) com as aulas em memória.
import { boards, settings } from './state.js';
import { db, flushWrites } from './db.js';
import { weakPoints, matchPoint } from './core/weak.js';

const WINDOW_DAYS = 180;

export function lessonIndex() {
  return boards().flatMap((b) => b.lessons.map((l) => ({ id: l.id, title: l.title, keyPoints: l.keyPoints || [], boardId: b.id, boardTitle: b.title, color: b.color })));
}

export async function loadProgress({ limit = 8 } = {}) {
  await flushWrites();
  const since = new Date(Date.now() - WINDOW_DAYS * 86400000).toISOString();
  const raw = await db.progressData(since);
  const weak = weakPoints({ lessons: lessonIndex(), ...raw, threshold: settings().passThreshold, limit });
  return { ...raw, weak };
}

// Cartões da aula ligados ao ponto (ou todos da aula, se o ponto não tiver cartões próprios).
export function cardsForPoint(allCards, lesson, point) {
  const mine = allCards.filter((c) => c.lessonId === lesson.id);
  if (!point) return mine;
  const exact = mine.filter((c) => c.point && matchPoint(c.point, lesson.keyPoints) === point);
  return exact.length ? exact : mine;
}
