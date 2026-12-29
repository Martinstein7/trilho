// Mudanças na ordem da trilha, sem DOM nem banco (para testar).

// Move a aula da posição i para i + delta. Devolve uma lista nova (ou a mesma, se não der).
export function moveLesson(lessons, i, delta) {
  const j = i + delta;
  if (i < 0 || i >= lessons.length || j < 0 || j >= lessons.length) return lessons;
  const out = [...lessons];
  const [l] = out.splice(i, 1);
  out.splice(j, 0, l);
  return out;
}

// Insere depois da posição i (i = -1 insere no começo).
export function insertAfter(lessons, i, lesson) {
  const out = [...lessons];
  out.splice(Math.max(0, Math.min(lessons.length, i + 1)), 0, lesson);
  return out;
}

// Cartões que saem ao refazer ou dividir: só os feitos pela IA. Os do aluno ficam.
export function aiCardsOf(cards, lessonId) {
  return cards.filter((c) => c.lessonId === lessonId && (!c.source || c.source === 'ai'));
}
