// Estado do app em memória, gravado pelo processo principal com atraso curto.
import { debounce } from './ui.js';
import { dueCards } from './core/srs.js';
import { toDay } from './core/dates.js';
import { DEFAULT_SETTINGS } from './core/model.js';

export const state = { data: null };

const persist = debounce(() => window.trilho.saveData(state.data), 400);

export async function loadState() {
  state.data = await window.trilho.loadData();
  state.data.settings = { ...structuredClone(DEFAULT_SETTINGS), ...(state.data.settings || {}) };
  state.data.cards ||= [];
}

export function save() {
  persist();
  document.dispatchEvent(new CustomEvent('trilho:saved'));
}

// Grava agora e devolve a promessa que só resolve depois que o principal gravou.
export function flush() {
  return persist.flush();
}

export const settings = () => state.data.settings;
export const boards = () => state.data.boards;
export const getBoard = (id) => state.data.boards.find((b) => b.id === id);

export function getLesson(boardId, lessonId) {
  const board = getBoard(boardId);
  const index = board ? board.lessons.findIndex((l) => l.id === lessonId) : -1;
  return { board, lesson: index >= 0 ? board.lessons[index] : null, index };
}

export function replaceBoard(board) {
  const i = state.data.boards.findIndex((b) => b.id === board.id);
  if (i >= 0) state.data.boards[i] = board;
  else state.data.boards.push(board);
  save();
}

export function updateLesson(boardId, lessonId, patch) {
  const { board, lesson } = getLesson(boardId, lessonId);
  if (!lesson) return null;
  Object.assign(lesson, typeof patch === 'function' ? patch(lesson) : patch);
  save();
  return lesson;
}

export function pendingCards() {
  const ids = new Set(state.data.boards.map((b) => b.id));
  return dueCards(state.data.cards.filter((c) => ids.has(c.boardId)), toDay());
}

export function lessonCards(lessonId) {
  return state.data.cards.filter((c) => c.lessonId === lessonId);
}
