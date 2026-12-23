// Executa as tarefas de IA pedidas pela interface e normaliza as respostas.
import { SYSTEM, tasks, chatPrompt } from './prompts.js';
import { GeminiError, MESSAGES } from './gemini.js';

const s = (v, max = 4000) => String(v ?? '').slice(0, max).trim();
const list = (v) => (Array.isArray(v) ? v : []);

export function normalizePlan(r) {
  const lessons = list(r?.lessons)
    .map((l) => ({ title: s(l.title, 120), objective: s(l.objective, 400), keyPoints: list(l.keyPoints).map((p) => s(p, 300)).filter(Boolean).slice(0, 4) }))
    .filter((l) => l.title);
  if (lessons.length < 3) throw new GeminiError('bad_response', MESSAGES.bad_response);
  return { lessons: lessons.slice(0, 9) };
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

export function normalizeCards(r) {
  return { cards: list(r?.cards).map((c) => ({ front: s(c.front, 400), back: s(c.back, 800) })).filter((c) => c.front && c.back).slice(0, 10) };
}

export function normalizeGrade(r) {
  const score = Math.min(10, Math.max(0, Number(r?.score) || 0));
  return { score, feedback: s(r?.feedback, 1200), strengths: list(r?.strengths).map((x) => s(x, 300)).filter(Boolean), missing: list(r?.missing).map((x) => s(x, 300)).filter(Boolean) };
}

export function createAiRunner({ gemini, settings, searchMaterials }) {
  const textModels = () => settings().textModels;
  const json = (def, temperature) => gemini.json(textModels(), { system: SYSTEM, prompt: def.prompt, schema: def.schema, temperature });

  const handlers = {
    ping: async () => {
      const r = await gemini.text(textModels(), { prompt: 'Responda apenas: ok', temperature: 0 });
      return { model: r.model };
    },
    plan: async (p) => normalizePlan(await json(tasks.plan(p), 0.5)),
    content: async (p) => {
      const r = await json(tasks.content(p), 0.7);
      const content = s(r?.content, 40000);
      if (!content) throw new GeminiError('bad_response', MESSAGES.bad_response);
      return { content, ...normalizeCards(r) };
    },
    quiz: async (p) => normalizeQuiz(await json(tasks.quiz(p), 0.8)),
    cards: async (p) => normalizeCards(await json(tasks.cards(p), 0.6)),
    grade: async (p) => normalizeGrade(await json(tasks.grade(p), 0.2)),
    reinforce: async (p) => {
      const r = await json(tasks.reinforce(p), 0.8);
      return { content: s(r?.content, 30000) };
    },
    rank: async (p) => {
      const r = await json(tasks.rank(p), 0.3);
      return { ranked: list(r?.ranked).map((x) => ({ id: s(x.id, 60), note: s(x.note, 300) })), starterId: s(r?.starterId, 60), starterReason: s(r?.starterReason, 400) };
    },
    chat: async ({ board, lesson, history }) => {
      const contents = list(history).slice(-12).map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: s(m.text, 4000) }] }));
      if (!contents.length || contents[contents.length - 1].role !== 'user') throw new GeminiError('bad_response', MESSAGES.bad_response);
      const r = await gemini.text(textModels(), { system: chatPrompt({ board, lesson }), history: contents, temperature: 0.6 });
      return { text: r.text };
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
