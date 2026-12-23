// Nota das perguntas de múltipla escolha e regra de aprovação.

export const DEFAULT_THRESHOLD = 70;

// questions: [{ question, options: [..], answer: índice, explanation }]
// answers: índice escolhido por pergunta (null se em branco)
export function gradeQuiz(questions, answers) {
  const review = questions.map((q, i) => {
    const chosen = answers[i] ?? null;
    return {
      question: q.question,
      options: q.options,
      chosen,
      answer: q.answer,
      correct: chosen === q.answer,
      explanation: q.explanation || '',
      point: q.point || '',
    };
  });
  const correct = review.filter((r) => r.correct).length;
  return { correct, total: questions.length, percent: toPercent(correct, questions.length), review };
}

export function toPercent(correct, total) {
  if (!total) return 0;
  return Math.round((correct / total) * 100);
}

// Nota de 0 a 10 dada pela IA na explicação com as próprias palavras.
export function scoreToPercent(score10) {
  const n = Number(score10);
  if (!Number.isFinite(n)) return 0;
  return Math.round(Math.min(10, Math.max(0, n)) * 10);
}

export function isPassing(percent, threshold = DEFAULT_THRESHOLD) {
  return percent >= clampThreshold(threshold);
}

export function clampThreshold(t) {
  const n = Number(t);
  if (!Number.isFinite(n)) return DEFAULT_THRESHOLD;
  return Math.min(100, Math.max(0, Math.round(n)));
}

// Pontos essenciais ligados às perguntas erradas, sem repetição.
export function missedPoints(review) {
  const set = new Set();
  for (const r of review) if (!r.correct && r.point) set.add(r.point);
  return [...set];
}
