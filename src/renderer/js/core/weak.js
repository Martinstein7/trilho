// Pontos fracos: onde o aluno mais erra, por ponto essencial de cada aula.
// Junta perguntas erradas, pontos que faltaram na explicação, cartões esquecidos e, para o que
// veio antes da 0.3 (sem resposta por pergunta), as tentativas abaixo da nota.
// Erros recentes pesam mais (meia-vida de 14 dias). Um ponto sai da lista quando as duas
// últimas respostas sobre ele estão certas.

const HALF_LIFE_DAYS = 14;
const MIN_WEIGHTED_MISSES = 1.5;
const MIN_MISS_RATE = 0.4;

export function normalizeText(s) {
  return String(s || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const words = (s) => new Set(normalizeText(s).split(' ').filter((w) => w.length > 2));

// Liga o texto que a IA devolveu ao ponto essencial da aula, mesmo com pequenas diferenças.
export function matchPoint(text, keyPoints = []) {
  const n = normalizeText(text);
  if (!n) return '';
  for (const p of keyPoints) if (normalizeText(p) === n) return p;
  for (const p of keyPoints) {
    const np = normalizeText(p);
    if (np.length >= 12 && n.length >= 12 && (np.includes(n) || n.includes(np))) return p;
  }
  const a = words(text);
  let best = null;
  let bestScore = 0;
  for (const p of keyPoints) {
    const b = words(p);
    const inter = [...a].filter((w) => b.has(w)).length;
    const score = inter / (new Set([...a, ...b]).size || 1);
    if (score > bestScore) { best = p; bestScore = score; }
  }
  return bestScore >= 0.6 ? best : String(text).trim();
}

const weight = (at, now) => 0.5 ** (Math.max(0, now - Date.parse(at)) / 86400000 / HALF_LIFE_DAYS);

// lessons: [{ id, title, keyPoints, boardId, boardTitle, color }]
// answers: [{ lessonId, point, correct, source, at }]
// reviews: [{ lessonId, point, cardId, rating, at }]
// attempts: [{ lessonId, percent, forced, at }]
export function weakPoints({ lessons, answers = [], reviews = [], attempts = [], threshold = 70, now = Date.now(), limit = 8 }) {
  const byId = new Map(lessons.map((l) => [l.id, l]));
  const groups = new Map();
  const add = (lessonId, rawPoint, ev) => {
    const lesson = byId.get(lessonId);
    if (!lesson) return;
    const point = rawPoint ? matchPoint(rawPoint, lesson.keyPoints) : '';
    const key = `${lessonId}|${point}`;
    if (!groups.has(key)) groups.set(key, { lesson, point, events: [] });
    groups.get(key).events.push(ev);
  };

  for (const a of answers) add(a.lessonId, a.point, { at: a.at, miss: !a.correct, kind: a.source === 'explain' ? 'explain' : 'question' });
  for (const r of reviews) add(r.lessonId, r.point, { at: r.at, miss: r.rating === 'errei', kind: 'card', cardId: r.cardId });
  // Tentativas só contam para aulas sem respostas por pergunta (dados de antes da 0.3).
  const withAnswers = new Set(answers.map((a) => a.lessonId));
  for (const t of attempts) {
    if (withAnswers.has(t.lessonId)) continue;
    const low = t.forced || (t.percent != null && t.percent < threshold);
    add(t.lessonId, '', { at: t.at, miss: low, kind: 'attempt' });
  }

  const out = [];
  for (const [key, g] of groups) {
    const ev = g.events.sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
    const lastTwo = ev.slice(-2);
    if (lastTwo.length === 2 && lastTwo.every((e) => !e.miss)) continue;
    let wm = 0;
    let wh = 0;
    for (const e of ev) {
      const w = weight(e.at, now);
      if (e.miss) wm += w; else wh += w;
    }
    const rate = wm / (wm + wh || 1);
    if (wm < MIN_WEIGHTED_MISSES || rate < MIN_MISS_RATE) continue;
    const questions = ev.filter((e) => e.kind === 'question');
    out.push({
      key,
      lessonId: g.lesson.id,
      boardId: g.lesson.boardId,
      boardTitle: g.lesson.boardTitle,
      lessonTitle: g.lesson.title,
      color: g.lesson.color,
      point: g.point,
      label: g.point || g.lesson.title,
      score: wm * rate,
      lastAt: ev.at(-1).at,
      counts: {
        questionsWrong: questions.filter((e) => e.miss).length,
        questionsTotal: questions.length,
        explainMissed: ev.filter((e) => e.kind === 'explain' && e.miss).length,
        cardsForgot: new Set(ev.filter((e) => e.kind === 'card' && e.miss).map((e) => e.cardId)).size,
        lowAttempts: ev.filter((e) => e.kind === 'attempt' && e.miss).length,
      },
    });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// "Você errou 4 de 6 perguntas, faltou 1 vez na sua explicação e esqueceu 3 cartões."
export function describeWeak({ counts: c }) {
  const parts = [];
  if (c.questionsWrong) parts.push(`errou ${c.questionsWrong} de ${plural(c.questionsTotal, 'pergunta', 'perguntas')}`);
  if (c.explainMissed) parts.push(`deixou de fora na explicação ${c.explainMissed === 1 ? '1 vez' : `${c.explainMissed} vezes`}`);
  if (c.cardsForgot) parts.push(`esqueceu ${plural(c.cardsForgot, 'cartão', 'cartões')}`);
  if (c.lowAttempts) parts.push(`ficou abaixo da nota em ${plural(c.lowAttempts, 'tentativa', 'tentativas')}`);
  if (!parts.length) return '';
  const text = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}`;
  return `Você ${text}.`;
}

// Respostas da explicação: cada ponto essencial vira uma resposta certa ou errada,
// conforme a IA disse que faltou. Pontos "faltantes" que não batem com a lista entram como erro.
export function explainAnswers(keyPoints = [], missing = []) {
  const missed = new Set(missing.map((m) => matchPoint(m, keyPoints)));
  const out = keyPoints.map((p) => ({ point: p, correct: !missed.has(p) }));
  for (const m of missed) if (!keyPoints.includes(m)) out.push({ point: m, correct: false });
  return out;
}
