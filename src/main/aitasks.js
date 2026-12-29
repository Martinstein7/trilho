// Executa as tarefas de IA pedidas pela interface e normaliza as respostas.
import { SYSTEM, tasks, chatPrompt } from './prompts.js';
import { GeminiError, MESSAGES } from './gemini.js';
import { planMaterials, buildMaterialBlock } from './matcontext.js';

const s = (v, max = 4000) => String(v ?? '').slice(0, max).trim();
const list = (v) => (Array.isArray(v) ? v : []);

export function normalizePlan(r) {
  const lessons = list(r?.lessons)
    .map((l) => ({ title: s(l.title, 120), objective: s(l.objective, 400), keyPoints: list(l.keyPoints).map((p) => s(p, 300)).filter(Boolean).slice(0, 4) }))
    .filter((l) => l.title);
  if (lessons.length < 3) throw new GeminiError('bad_response', MESSAGES.bad_response);
  return { lessons: lessons.slice(0, 9) };
}

export function normalizeSplit(r) {
  const parts = list(r?.parts)
    .map((x) => ({ title: s(x.title, 120), objective: s(x.objective, 400), keyPoints: list(x.keyPoints).map((p) => s(p, 300)).filter(Boolean).slice(0, 4) }))
    .filter((x) => x.title);
  if (parts.length < 2) throw new GeminiError('bad_response', MESSAGES.bad_response);
  return { parts: parts.slice(0, 2) };
}

export function normalizeQuiz(r) {
  const questions = list(r?.questions)
    .map((q) => ({
      question: s(q.question, 600),
      options: list(q.options).map((o) => s(o, 300)).slice(0, 4),
      answer: Number.isInteger(q.answer) ? q.answer : Number.parseInt(q.answer, 10),
      explanation: s(q.explanation, 800),
      point: s(q.point, 300),
    }))
    .filter((q) => q.question && q.options.length === 4 && q.answer >= 0 && q.answer < 4 && q.options.every(Boolean));
  if (questions.length < 5) throw new GeminiError('bad_response', MESSAGES.bad_response);
  return { questions: questions.slice(0, 7) };
}

// Reforço de ponto fraco: explicação curta e 3 perguntas de confirmação.
export function normalizeWeak(r) {
  const content = s(r?.content, 20000);
  const questions = list(r?.questions)
    .map((q) => ({ question: s(q.question, 600), options: list(q.options).map((o) => s(o, 300)).slice(0, 4), answer: Number.isInteger(q.answer) ? q.answer : Number.parseInt(q.answer, 10), explanation: s(q.explanation, 800) }))
    .filter((q) => q.question && q.options.length === 4 && q.answer >= 0 && q.answer < 4 && q.options.every(Boolean));
  if (!content || questions.length < 2) throw new GeminiError('bad_response', MESSAGES.bad_response);
  return { content, questions: questions.slice(0, 3) };
}

export function normalizeCards(r) {
  return { cards: list(r?.cards).map((c) => ({ front: s(c.front, 400), back: s(c.back, 800), point: s(c.point, 300) })).filter((c) => c.front && c.back).slice(0, 10) };
}

export function normalizeGrade(r) {
  const score = Math.min(10, Math.max(0, Number(r?.score) || 0));
  return { score, feedback: s(r?.feedback, 1200), strengths: list(r?.strengths).map((x) => s(x, 300)).filter(Boolean), missing: list(r?.missing).map((x) => s(x, 300)).filter(Boolean) };
}

// Como cada tarefa deve usar os materiais do aluno.
const MATERIAL_HINT = {
  content: 'Use os materiais do aluno como fonte principal quando forem relevantes para a aula; complete com seu conhecimento o que faltar.',
  quiz: 'Baseie as perguntas também no que está nos materiais do aluno, quando tratarem dos pontos essenciais.',
  cards: 'Aproveite definições e exemplos dos materiais do aluno, quando forem relevantes.',
  grade: 'Ao julgar a correção, considere também o que está nos materiais do aluno.',
  reinforce: 'Use os materiais do aluno para achar outra forma de explicar, quando ajudarem.',
  rank: 'Use os trechos dos materiais para julgar a qualidade e o nível de cada um.',
  weak: 'Use os materiais do aluno como base do reforço quando tratarem desse ponto, dizendo de qual material veio a ideia.',
};

// Modo econômico: orçamento de texto de materiais por tarefa (caracteres) e tarefas que podem
// anexar PDFs escaneados (as que rodam poucas vezes: criar a aula, as perguntas e os cartões).
export const ECO_CHARS = { content: 20_000, quiz: 14_000, cards: 10_000, grade: 8_000, reinforce: 10_000, weak: 8_000, chat: 8_000 };
const ECO_INLINE = new Set(['content', 'quiz', 'cards']);
export const isEco = (s) => (s?.aiBudget ?? 'eco') !== 'full';

// O que procurar nos materiais em cada tarefa: texto do pedido e pontos que precisam de um trecho cada.
export function queryFor(task, p = {}) {
  const lesson = p.lesson || {};
  const kp = list(lesson.keyPoints).map((x) => s(x, 300));
  const base = [lesson.title, lesson.objective, ...kp].filter(Boolean).join('\n');
  if (task === 'weak') return { text: `${p.point}\n${p.point}\n${lesson.title || ''}`, points: [s(p.point, 300)] };
  if (task === 'grade') return { text: `${base}\n${s(p.text, 6000)}`, points: kp };
  if (task === 'reinforce') {
    const pts = list(p.points).map((x) => s(x, 300));
    const wrong = list(p.wrong).map((w) => s(w?.question ?? w, 600));
    return { text: [...pts, ...pts, ...wrong, base].join('\n'), points: pts.length ? pts : kp };
  }
  if (task === 'chat') {
    const last = s([...list(p.history)].reverse().find((m) => m.role === 'user')?.text, 2000);
    return { text: `${last}\n${last}\n${lesson.title || ''}`, points: last ? [last] : kp };
  }
  return { text: base, points: kp };
}

// materials: { load(lessonId) -> lista do banco (lê PDFs pendentes), fileSize(m), readFile(m) }
export function createAiRunner({ gemini, settings, searchMaterials, materials = null }) {
  const textModels = () => settings().textModels;

  // Conteúdo dos materiais da aula para este pedido. Rank recebe só o começo de cada um, sem anexos.
  // No modo econômico (padrão), vão só os trechos ligados ao pedido, dentro do orçamento da tarefa.
  async function materialBlock(task, lessonId, payload = {}) {
    if (!materials || !lessonId) return null;
    const list = await materials.load(String(lessonId));
    if (!list.length) return null;
    const eco = isEco(settings());
    const limits = task === 'rank' ? { chars: eco ? 6_000 : 12_000, inlineBytes: 0 }
      : eco ? { chars: ECO_CHARS[task] ?? 8_000, excerpts: true, query: queryFor(task, payload), inlineBytes: ECO_INLINE.has(task) ? undefined : 0 }
      : {};
    const plan = planMaterials(list, { ...limits, fileSize: materials.fileSize });
    const block = buildMaterialBlock(plan, { readFile: materials.readFile });
    return block.text ? block : null;
  }

  // Avisa a interface do que ficou de fora por causa do limite.
  const report = (block) => (block ? { cut: block.cut, attached: block.parts.length, sent: block.sent, total: block.total } : null);

  const json = async (task, def, temperature, lessonId, payload) => {
    const block = await materialBlock(task, lessonId, payload);
    const prompt = block ? `${block.text}\n\n${def.prompt}\n\n${MATERIAL_HINT[task] || ''}`.trim() : def.prompt;
    const data = await gemini.json(textModels(), { system: SYSTEM, prompt, schema: def.schema, temperature, parts: block?.parts || [] });
    return { data, materials: report(block) };
  };
  // A interface manda o id da aula junto com o contexto dela.
  const lid = (p) => p.lessonId ?? p.lesson?.id;
  const withReport = (out, r) => (r.materials ? { ...out, materials: r.materials } : out);

  const handlers = {
    ping: async () => {
      const r = await gemini.text(textModels(), { prompt: 'Responda apenas: ok', temperature: 0 });
      return { model: r.model };
    },
    plan: async (p) => normalizePlan((await json('plan', tasks.plan(p), 0.5)).data),
    content: async (p) => {
      const r = await json('content', tasks.content(p), 0.7, lid(p), p);
      const content = s(r.data?.content, 40000);
      if (!content) throw new GeminiError('bad_response', MESSAGES.bad_response);
      const keyPoints = p?.redo ? list(r.data?.keyPoints).map((x) => s(x, 300)).filter(Boolean).slice(0, 5) : [];
      return withReport({ content, ...(keyPoints.length >= 2 ? { keyPoints } : {}), ...normalizeCards(r.data) }, r);
    },
    split: async (p) => normalizeSplit((await json('split', tasks.split(p), 0.4)).data),
    quiz: async (p) => { const r = await json('quiz', tasks.quiz(p), 0.8, lid(p), p); return withReport(normalizeQuiz(r.data), r); },
    cards: async (p) => { const r = await json('cards', tasks.cards(p), 0.6, lid(p), p); return withReport(normalizeCards(r.data), r); },
    grade: async (p) => { const r = await json('grade', tasks.grade(p), 0.2, lid(p), p); return withReport(normalizeGrade(r.data), r); },
    reinforce: async (p) => {
      const r = await json('reinforce', tasks.reinforce(p), 0.8, lid(p), p);
      return withReport({ content: s(r.data?.content, 30000) }, r);
    },
    weak: async (p) => {
      const r = await json('weak', tasks.weak({ ...p, point: s(p.point, 300), seen: list(p.seen).map((x) => s(x, 300)).slice(0, 10) }), 0.7, lid(p), p);
      return withReport(normalizeWeak(r.data), r);
    },
    rank: async (p) => {
      const { data: r } = await json('rank', tasks.rank(p), 0.3, lid(p), p);
      return { ranked: list(r?.ranked).map((x) => ({ id: s(x.id, 60), note: s(x.note, 300) })), starterId: s(r?.starterId, 60), starterReason: s(r?.starterReason, 400) };
    },
    chat: async ({ board, lesson, history, lessonId = lesson?.id }) => {
      const contents = list(history).slice(-12).map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: s(m.text, 4000) }] }));
      if (!contents.length || contents[contents.length - 1].role !== 'user') throw new GeminiError('bad_response', MESSAGES.bad_response);
      // Materiais vão num turno próprio antes da conversa, marcados como dado.
      const block = await materialBlock('chat', lessonId, { lesson, history });
      const opening = block ? [
        { role: 'user', parts: [...block.parts, { text: block.text }] },
        { role: 'model', parts: [{ text: 'Entendido. Vou usar esses materiais só como referência para as dúvidas desta aula.' }] },
      ] : [];
      const r = await gemini.text(textModels(), { system: chatPrompt({ board, lesson }), history: [...opening, ...contents], temperature: 0.6 });
      return block ? { text: r.text, materials: report(block) } : { text: r.text };
    },
    search: async (p) => searchMaterials(p),
  };

  return async function run(task, payload) {
    const fn = handlers[task];
    if (!fn) return { ok: false, error: { code: 'internal', message: 'Tarefa desconhecida.' } };
    try {
      return { ok: true, data: await fn(payload || {}) };
    } catch (e) {
      if (e instanceof GeminiError) return { ok: false, error: { code: e.code, message: e.message } };
      console.error(`Erro na tarefa ${task}:`, e);
      return { ok: false, error: { code: 'internal', message: 'Algo deu errado ao falar com a IA. Tente de novo.' } };
    }
  };
}
