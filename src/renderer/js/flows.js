// Fluxos que usam a IA: criar quadro, preparar aula, avaliar materiais, perguntas, nota e reforço.
import { ai } from './ai.js';
import { toast } from './ui.js';
import { state, addBoard, addCards as storeCards, setLastBoard, changed } from './state.js';
import { db } from './db.js';
import { buildBoard, makeMaterial, uid } from './core/model.js';
import { newCard } from './core/srs.js';
import { scoreToPercent } from './core/grading.js';

export const boardCtx = (b) => ({ title: b.title, level: b.level, goal: b.goal });
// O id da aula deixa o processo principal juntar os materiais dela ao pedido.
export const lessonCtx = (l) => ({ id: l.id, title: l.title, objective: l.objective, keyPoints: l.keyPoints, content: l.content });
const preparing = new Set();

export async function createBoard({ title, level, goal, minutesPerSession }) {
  const plan = await ai('plan', { title, level, goal, minutesPerSession });
  const { board, cards } = buildBoard({ title, level, goal, minutesPerSession, lessons: plan.lessons }, state.data.boards);
  await addBoard(board, cards);
  setLastBoard(board.id);
  return board;
}

function addCards(board, lesson, cards) {
  const made = (cards || []).map((c) => newCard({ id: uid('c'), boardId: board.id, lessonId: lesson.id, front: c.front, back: c.back, point: c.point || '' }));
  if (made.length) storeCards(made);
}

// Primeira abertura: explicação, cartões, busca de materiais e escolha do "Comece por aqui".
export async function prepareLesson(board, lesson, onStep = () => {}) {
  if (preparing.has(lesson.id)) return;
  preparing.add(lesson.id);
  try {
    if (!lesson.content) {
      onStep('Escrevendo a explicação da aula…');
      const r = await ai('content', { board: boardCtx(board), lesson: lessonCtx(lesson), minutes: board.minutesPerSession });
      lesson.content = r.content;
      db.saveLesson(board, lesson);
      if (!state.data.cards.some((c) => c.lessonId === lesson.id)) addCards(board, lesson, r.cards);
    }
    onStep('Procurando vídeos, artigos e PDFs e testando cada link…');
    await searchMore(board, lesson, { quiet: true });
    onStep('Avaliando os materiais…');
    await rankMaterials(board, lesson);
  } finally {
    preparing.delete(lesson.id);
  }
}

// Busca materiais novos. Se falhar, a aula continua funcionando.
export async function searchMore(board, lesson, { extra = '', quiet = false } = {}) {
  try {
    const existing = lesson.materials.map((m) => m.url).filter(Boolean);
    const r = await ai('search', { board: boardCtx(board), lesson: lessonCtx(lesson), extra, existing });
    for (const m of r.materials) lesson.materials.push(makeMaterial({ ...m, source: 'ai' }));
    lesson.searchFailed = false;
    db.setMaterials(lesson);
    db.saveLesson(board, lesson);
    if (!r.materials.length) toast('A busca não achou materiais que abrissem. Tente "Buscar no YouTube".');
    return r.materials.length;
  } catch (e) {
    lesson.searchFailed = true;
    db.saveLesson(board, lesson);
    toast(`${e.code === 'quota' ? 'Limite da busca atingido.' : 'A busca de materiais falhou.'} A aula continua normal; use "Buscar no YouTube" para adicionar vídeos.`, quiet ? 'info' : 'error');
    return 0;
  }
}

// A IA avalia todos os materiais (inclusive os do aluno), ordena e escolhe por onde começar.
export async function rankMaterials(board, lesson) {
  if (lesson.materials.length < 1) return;
  const key = await window.trilho.keyStatus();
  if (!key.hasKey) return;
  try {
    const r = await ai('rank', {
      board: boardCtx(board),
      lesson: { id: lesson.id, title: lesson.title, objective: lesson.objective, keyPoints: lesson.keyPoints },
      // Materiais marcados como "não enviar para a IA" ficam de fora, inclusive o título.
      materials: lesson.materials.filter((m) => !m.noAi).map((m) => ({ id: m.id, type: m.type, title: m.title, url: m.url, note: m.note, source: m.source })),
    });
    const byId = new Map(lesson.materials.map((m) => [m.id, m]));
    const ordered = [];
    for (const x of r.ranked) {
      const m = byId.get(x.id);
      if (!m) continue;
      if (x.note && !m.note) m.note = x.note;
      ordered.push(m);
      byId.delete(x.id);
    }
    lesson.materials = [...ordered, ...byId.values()];
    if (lesson.materials.some((m) => m.id === r.starterId)) {
      for (const m of lesson.materials) {
        m.starter = m.id === r.starterId;
        m.reason = m.starter ? r.starterReason : '';
      }
    }
    db.setMaterials(lesson);
    changed();
  } catch {
    // Sem avaliação, os materiais ficam na ordem em que chegaram.
  }
}

export async function ensureQuiz(board, lesson, { fresh = false } = {}) {
  const avoid = fresh && lesson.quiz ? lesson.quiz.map((q) => q.question) : [];
  const r = await ai('quiz', { board: boardCtx(board), lesson: lessonCtx(lesson), avoid });
  lesson.quiz = r.questions;
  db.setQuiz(lesson.id, lesson.quiz);
  return lesson.quiz;
}

export async function ensureCards(board, lesson) {
  const r = await ai('cards', { board: boardCtx(board), lesson: lessonCtx(lesson) });
  addCards(board, lesson, r.cards);
  return state.data.cards.filter((c) => c.lessonId === lesson.id);
}

export async function gradeExplanation(board, lesson, text) {
  const r = await ai('grade', { board: boardCtx(board), lesson: lessonCtx(lesson), text });
  return { percent: scoreToPercent(r.score), score: r.score, feedback: r.feedback, strengths: r.strengths, missing: r.missing, text };
}

// Reforço: nova explicação só dos pontos errados e materiais novos.
export async function createReinforcement(board, lesson, { points, wrong, feedback }) {
  const r = await ai('reinforce', { board: boardCtx(board), lesson: lessonCtx(lesson), points, wrong, feedback });
  lesson.reinforcement = { id: uid('rf'), content: r.content, points, materials: [], createdAt: new Date().toISOString(), dismissed: false };
  db.setReinforcement(lesson.id, lesson.reinforcement);
  try {
    const existing = lesson.materials.map((m) => m.url).filter(Boolean);
    const s = await ai('search', { board: boardCtx(board), lesson: lessonCtx(lesson), extra: `reforçar: ${points.join('; ') || lesson.title}. Prefira explicações diferentes e introdutórias.`, existing });
    lesson.reinforcement.materials = s.materials.slice(0, 4).map((m) => makeMaterial({ ...m, source: 'ai' }));
    db.setReinforcement(lesson.id, lesson.reinforcement);
  } catch {
    // O reforço funciona mesmo sem materiais novos.
  }
  return lesson.reinforcement;
}
