// Formato dos dados do app e funções para criar quadros, aulas e cartões.
import { newCard } from './srs.js';
import { DEFAULT_THRESHOLD } from './grading.js';

// Cores de linha, como num mapa de metrô.
export const LINE_COLORS = ['#D7263D', '#1B6FD1', '#1F9D55', '#E8A317', '#7B3FA0', '#E26D1C', '#0E9AA7', '#8A5A3B'];

export const DEFAULT_SETTINGS = {
  theme: 'system',
  passThreshold: DEFAULT_THRESHOLD,
  pomodoro: { focus: 25, pause: 5, cycles: 4 },
  textModels: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'],
  searchModels: ['gemini-2.5-flash', 'gemini-2.5-flash-lite'],
  // Lembrete diário e bandeja.
  reminderOn: true,
  reminderTime: '19:00',
  closeToTray: true,
  openAtLogin: false,
  // Materiais para a IA: 'eco' (trechos ligados a cada pedido) ou 'full' (o máximo, gasta mais cota).
  aiBudget: 'eco',
};

export function defaultData() {
  return { version: 1, settings: structuredClone(DEFAULT_SETTINGS), boards: [], cards: [], lastBoardId: null };
}

export function uid(prefix = 'id') {
  const rnd = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  return `${prefix}_${rnd.replace(/-/g, '').slice(0, 12)}`;
}

export function nextColor(boards) {
  const used = new Set(boards.map((b) => b.color));
  return LINE_COLORS.find((c) => !used.has(c)) ?? LINE_COLORS[boards.length % LINE_COLORS.length];
}

export function makeMaterial(m) {
  return {
    id: uid('m'),
    type: m.type || 'link',
    title: m.title || m.url || 'Material',
    url: m.url || '',
    text: m.text || '',
    file: m.file || '',
    note: m.note || '',
    starter: !!m.starter,
    reason: m.reason || '',
    source: m.source || 'user',
    noAi: !!m.noAi,
  };
}

export function makeLesson(l) {
  return {
    id: uid('l'),
    title: l.title || 'Nova aula',
    objective: l.objective || '',
    keyPoints: Array.isArray(l.keyPoints) ? l.keyPoints : [],
    content: l.content || '',
    materials: (l.materials || []).map(makeMaterial),
    quiz: l.quiz || null,
    notes: '',
    chat: [],
    attempts: [],
    reinforcement: null,
    done: false,
  };
}

// Recebe um modelo de quadro (com aulas e cartões opcionais) e devolve o quadro e seus cartões.
export function buildBoard(template, existingBoards = []) {
  const board = {
    id: uid('b'),
    title: template.title,
    level: template.level || '',
    goal: template.goal || '',
    minutesPerSession: Number(template.minutesPerSession) || 25,
    color: template.color || nextColor(existingBoards),
    sample: !!template.sample,
    createdAt: new Date().toISOString(),
    lessons: [],
  };
  const cards = [];
  for (const t of template.lessons || []) {
    const lesson = makeLesson(t);
    board.lessons.push(lesson);
    for (const c of t.cards || []) {
      cards.push(newCard({ id: uid('c'), boardId: board.id, lessonId: lesson.id, front: c.front, back: c.back }));
    }
  }
  return { board, cards };
}
