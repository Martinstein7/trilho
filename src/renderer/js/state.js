// Estado do app em memória, carregado do banco uma vez.
// As gravações são operações pequenas (ver db.js); aqui só ficam leitura e avisos de mudança.
import { dueCards } from './core/srs.js';
import { toDay } from './core/dates.js';
import { DEFAULT_SETTINGS } from './core/model.js';
import { db, flushWrites } from './db.js';

export const state = { data: null };

export async function loadState() {
  state.data = await window.trilho.loadData();
  state.data.settings = { ...structuredClone(DEFAULT_SETTINGS), ...(state.data.settings || {}) };
  state.data.cards ||= [];
}

// Avisa a interface (menu, contadores) que algo mudou.
export function changed() {
  document.dispatchEvent(new CustomEvent('trilho:saved'));
}

// Espera todas as gravações pendentes chegarem ao banco.
export function flush() {
  return flushWrites();
}

export const settings = () => state.data.settings;
export const boards = () => state.data.boards;
export const getBoard = (id) => state.data.boards.find((b) => b.id === id);

export function setSetting(key, value) {
  state.data.settings[key] = value;
  db.setSetting(key, value);
}

export function setLastBoard(id) {
  if (state.data.lastBoardId === id) return;
  state.data.lastBoardId = id;
  db.setSetting('lastBoardId', id);
}

export function getLesson(boardId, lessonId) {
  const board = getBoard(boardId);
  const index = board ? board.lessons.findIndex((l) => l.id === lessonId) : -1;
  return { board, lesson: index >= 0 ? board.lessons[index] : null, index };
}

// Troca o quadro na memória (as funções de progresso devolvem cópias). Não grava.
export function replaceBoard(board) {
  const i = state.data.boards.findIndex((b) => b.id === board.id);
  if (i >= 0) state.data.boards[i] = board;
  changed();
}

export function addBoard(board, cards = []) {
  state.data.boards.push(board);
  state.data.cards.push(...cards);
  changed();
  return db.createBoard(board, cards);
}

export function addCards(cards) {
  state.data.cards.push(...cards);
  changed();
  return db.saveCards(cards);
}

// Troca cartões alterados (mesmo id) no estado e grava.
export function updateCards(cards) {
  const byId = new Map(cards.map((c) => [c.id, c]));
  state.data.cards = state.data.cards.map((c) => byId.get(c.id) ?? c);
  changed();
  return db.saveCards(cards);
}

export function pendingCards() {
  const ids = new Set(state.data.boards.map((b) => b.id));
  return dueCards(state.data.cards.filter((c) => ids.has(c.boardId)), toDay());
}

export function lessonCards(lessonId) {
  return state.data.cards.filter((c) => c.lessonId === lessonId);
}
