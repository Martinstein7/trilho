import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase } from '../src/main/db/database.js';
import { createRepo } from '../src/main/db/repo.js';
import { importData, markImported, readJsonData, ImportError } from '../src/main/db/import-json.js';
import { buildBoard } from '../src/renderer/js/core/model.js';
import { reviewCard } from '../src/renderer/js/core/srs.js';
import { SAMPLE_BOARD } from '../src/main/sample-board.js';

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'trilho-repo-'));
const fresh = () => {
  const db = openDatabase(path.join(dir(), 'trilho.db'));
  return { db, repo: createRepo(db) };
};

test('quadro completo vai e volta do banco igual', () => {
  const { repo } = fresh();
  const { board, cards } = buildBoard(SAMPLE_BOARD);
  board.lessons[0].notes = 'minha nota';
  board.lessons[0].chat = [{ role: 'user', text: 'oi' }, { role: 'model', text: 'olá' }];
  board.lessons[0].attempts = [{ kind: 'quiz', percent: 57, passed: false, forced: false, date: '2026-12-20T10:00:00.000Z' }];
  board.lessons[1].reinforcement = { content: 'reforço', points: ['p1'], materials: [{ id: 'm_rf', type: 'article', title: 'R', url: 'https://r', text: '', file: '', note: '', starter: false, reason: '', source: 'ai' }], createdAt: '2026-12-21T00:00:00.000Z', dismissed: false };
  repo.createBoardTree(board, cards);
  const data = repo.loadAll();
  const b = data.boards[0];
  assert.equal(b.title, board.title);
  assert.equal(b.lessons.length, 5);
  assert.deepEqual(b.lessons.map((l) => l.title), board.lessons.map((l) => l.title));
  assert.deepEqual(b.lessons[0].keyPoints, board.lessons[0].keyPoints);
  assert.equal(b.lessons[0].quiz.length, 7);
  assert.deepEqual(b.lessons[0].quiz[3], board.lessons[0].quiz[3]);
  assert.deepEqual(b.lessons[0].materials.map((m) => m.id), board.lessons[0].materials.map((m) => m.id));
  assert.equal(b.lessons[0].notes, 'minha nota');
  assert.deepEqual(b.lessons[0].chat, board.lessons[0].chat);
  assert.equal(b.lessons[0].attempts[0].percent, 57);
  assert.equal(b.lessons[1].reinforcement.content, 'reforço');
  assert.equal(b.lessons[1].reinforcement.materials[0].id, 'm_rf');
  assert.equal(b.lessons[1].materials.length, board.lessons[1].materials.length, 'material do reforço não entra na lista da aula');
  assert.equal(data.cards.length, 16);
});

test('operações pequenas: anotação, tentativa, materiais, cartão e ajustes', () => {
  const { db, repo } = fresh();
  const { board, cards } = buildBoard(SAMPLE_BOARD);
  repo.createBoardTree(board, cards);
  const l = board.lessons[0];
  repo.saveNote(l.id, 'v1');
  repo.saveNote(l.id, 'v2');
  repo.recordAttempt(l.id, { kind: 'quiz', percent: 86, passed: true }, { done: true, forced: false, bestPercent: 86 });
  repo.setMaterials(l.id, [l.materials[1]]);
  const reviewed = reviewCard(cards[0], 'lembrei', '2026-12-23');
  repo.reviewCard(reviewed, 'lembrei');
  repo.setSetting('passThreshold', 80);
  const data = repo.loadAll();
  const got = data.boards[0].lessons[0];
  assert.equal(got.notes, 'v2');
  assert.equal(got.done, true);
  assert.equal(got.bestPercent, 86);
  assert.equal(got.materials.length, 1);
  assert.equal(data.cards.find((c) => c.id === cards[0].id).due, '2026-12-24');
  assert.equal(db.prepare('SELECT count(*) n FROM card_reviews').get().n, 1);
  assert.equal(data.settings.passThreshold, 80);
});

test('apagar quadro apaga aulas, cartões e entradas da busca em cascata', () => {
  const { db, repo } = fresh();
  const { board, cards } = buildBoard(SAMPLE_BOARD);
  repo.createBoardTree(board, cards);
  repo.saveNote(board.lessons[0].id, 'nota');
  repo.deleteBoard(board.id);
  assert.deepEqual(repo.counts(), { boards: 0, lessons: 0, cards: 0, materials: 0 });
  assert.equal(db.prepare('SELECT count(*) n FROM search_index').get().n, 0);
  assert.equal(db.prepare('SELECT count(*) n FROM notes').get().n, 0);
});

test('busca ignora acentos e maiúsculas e acha aulas, anotações e materiais', () => {
  const { repo } = fresh();
  const { board, cards } = buildBoard(SAMPLE_BOARD);
  repo.createBoardTree(board, cards);
  repo.saveNote(board.lessons[2].id, 'Revisar a fórmula da Órbita amanhã');
  const notes = repo.search('ORBITA formula');
  assert.equal(notes.length, 1);
  assert.equal(notes[0].kind, 'note');
  assert.equal(notes[0].lessonId, board.lessons[2].id);
  assert.equal(notes[0].boardId, board.id);
  const lessons = repo.search('esquecimento');
  assert.ok(lessons.some((r) => r.kind === 'lesson' && r.lessonId === board.lessons[0].id));
  assert.ok(repo.search('Ebbinghaus').some((r) => r.kind === 'material'));
  assert.deepEqual(repo.search('" OR 1=1 --'), []);
  assert.deepEqual(repo.search('   '), []);
});

test('sessões de estudo somam minutos focados', () => {
  const { repo } = fresh();
  const { board } = buildBoard(SAMPLE_BOARD);
  repo.createBoardTree(board, []);
  const id = repo.startSession({ boardId: board.id, lessonId: board.lessons[0].id, technique: 'pomodoro', plannedMinutes: 50 });
  repo.endSession(id, 23.5);
  const s = repo.studyMinutesSince('2000-01-01');
  assert.equal(s.m, 23.5);
  assert.equal(s.n, 1);
});

test('importa o JSON da 0.1, confere contagens e renomeia sem apagar', () => {
  const { repo, db } = fresh();
  const d = dir();
  const file = path.join(d, 'trilho-dados.json');
  const { board, cards } = buildBoard(SAMPLE_BOARD);
  board.lessons[0].notes = 'nota antiga';
  const orphan = { ...cards[0], id: 'orfao', lessonId: 'nao-existe' };
  const data = { version: 1, settings: { theme: 'dark', passThreshold: 75 }, boards: [board], cards: [...cards, orphan], lastBoardId: board.id };
  fs.writeFileSync(file, JSON.stringify(data));
  const counts = importData(db, repo, readJsonData(file));
  assert.deepEqual(counts, { boards: 1, lessons: 5, cards: 16 });
  const target = markImported(file);
  assert.equal(fs.existsSync(file), false);
  assert.equal(fs.existsSync(target), true);
  const loaded = repo.loadAll();
  assert.equal(loaded.boards[0].lessons[0].notes, 'nota antiga');
  assert.equal(loaded.settings.theme, 'dark');
  assert.equal(loaded.lastBoardId, board.id);
  // Segunda importação é recusada e não mistura dados.
  assert.throws(() => importData(db, repo, data), ImportError);
  assert.equal(repo.counts().boards, 1);
});

test('importação com dado inválido desfaz tudo', () => {
  const { repo, db } = fresh();
  const { board } = buildBoard(SAMPLE_BOARD);
  const bad = structuredClone(board);
  bad.lessons[1].id = bad.lessons[0].id; // id repetido: viola a chave primária
  assert.throws(() => importData(db, repo, { boards: [board, { ...bad, id: 'outro' }], cards: [] }), ImportError);
  assert.deepEqual(repo.counts(), { boards: 0, lessons: 0, cards: 0, materials: 0 });
});

test('falha no meio da importação desfaz o que já tinha sido gravado', () => {
  const { repo, db } = fresh();
  const { board, cards } = buildBoard(SAMPLE_BOARD);
  const broken = { ...repo, saveCards: () => { throw new Error('disco cheio'); } };
  assert.throws(() => importData(db, broken, { boards: [board], cards }), /disco cheio/);
  assert.deepEqual(repo.counts(), { boards: 0, lessons: 0, cards: 0, materials: 0 });
});

test('lê o JSON antigo pelo .bak quando o principal está corrompido', () => {
  const d = dir();
  const file = path.join(d, 'trilho-dados.json');
  fs.writeFileSync(file, '{ quebrado');
  fs.writeFileSync(file + '.bak', JSON.stringify({ boards: [] }));
  assert.deepEqual(readJsonData(file), { boards: [] });
  assert.equal(readJsonData(path.join(d, 'nao-existe.json')), null);
});

test('respostas por ponto, treino e dados de progresso', () => {
  const { repo } = fresh();
  const { board, cards } = buildBoard(SAMPLE_BOARD);
  cards[0].point = 'ponto A';
  repo.createBoardTree(board, cards);
  const l = board.lessons[0];
  repo.recordAttempt(l.id, { kind: 'quiz', percent: 50, passed: false, date: '2026-12-20T10:00:00.000Z', answers: [{ point: 'ponto A', correct: false }, { point: 'ponto B', correct: true }] }, { done: false });
  repo.recordPractice(l.id, [{ point: 'ponto A', correct: true }]);
  const c = repo.loadAll().cards.find((x) => x.id === cards[0].id);
  assert.equal(c.point, 'ponto A');
  repo.reviewCard({ ...c, due: '2026-12-21' }, 'errei');
  repo.startSession({ boardId: board.id, lessonId: l.id, technique: 'pomodoro', plannedMinutes: 25 });
  const p = repo.progressData('2026-01-01');
  assert.deepEqual(p.answers.map((a) => [a.point, a.correct, a.source]), [['ponto A', false, 'quiz'], ['ponto B', true, 'quiz'], ['ponto A', true, 'weak']]);
  assert.equal(p.reviews.length, 1);
  assert.equal(p.reviews[0].point, 'ponto A');
  assert.equal(p.reviews[0].lessonId, l.id);
  assert.equal(p.attempts[0].percent, 50);
  assert.equal(p.sessions.length, 1);
  assert.equal(repo.progressData('2099-01-01').answers.length, 0);
  // Apagar a aula leva as respostas junto.
  repo.deleteLesson(l.id);
  assert.equal(repo.progressData('2026-01-01').answers.length, 0);
});

test('conta os cartões que vencem até hoje', () => {
  const { repo } = fresh();
  const { board, cards } = buildBoard(SAMPLE_BOARD);
  cards[0].due = '2026-12-28';
  cards[1].due = '2026-12-29';
  cards[2].due = '2026-12-30';
  repo.createBoardTree(board, cards);
  assert.equal(repo.dueCount('2026-12-29'), 2);
  repo.deleteBoard(board.id);
  assert.equal(repo.dueCount('2026-12-29'), 0);
});

test('cartão feito à mão guarda a origem e some com as revisões ao apagar', () => {
  const { db, repo } = fresh();
  const { board, cards } = buildBoard(SAMPLE_BOARD);
  repo.createBoardTree(board, cards);
  const mine = { ...cards[0], id: 'c_mao', front: 'Minha pergunta', back: 'Minha resposta', source: 'user', due: null };
  repo.saveCards([mine]);
  repo.reviewCard(reviewCard(mine, 'lembrei', '2026-12-20'), 'lembrei');
  const loaded = repo.loadAll().cards.find((c) => c.id === 'c_mao');
  assert.equal(loaded.source, 'user');
  assert.equal(repo.loadAll().cards.find((c) => c.id === cards[1].id).source, 'ai');
  repo.saveCards([{ ...mine, source: 'qualquer' }]);
  assert.equal(repo.loadAll().cards.find((c) => c.id === 'c_mao').source, 'ai');
  repo.deleteCard('c_mao');
  assert.equal(repo.loadAll().cards.some((c) => c.id === 'c_mao'), false);
  assert.equal(db.prepare("SELECT count(*) AS n FROM card_reviews WHERE card_id = 'c_mao'").get().n, 0);
});

test('grifos: gravar, listar por material, limitar retângulos e apagar', () => {
  const { repo } = fresh();
  const { board, cards } = buildBoard(SAMPLE_BOARD);
  const lesson = board.lessons[0];
  lesson.materials = [{ id: 'm_pdf', type: 'pdf', title: 'Apostila', file: 'a.pdf', url: '', text: '', note: '', starter: false, reason: '', source: 'user' }];
  repo.createBoardTree(board, cards);
  repo.saveHighlight({ id: 'h2', lessonId: lesson.id, materialId: 'm_pdf', page: 3, text: 'depois', rects: [[0.1, 0.2, 0.5, 0.03]] });
  repo.saveHighlight({ id: 'h1', lessonId: lesson.id, materialId: 'm_pdf', page: 1, text: 'antes', rects: [[-1, 2, 'x', 0.5]] });
  const list = repo.highlightsFor('m_pdf');
  assert.deepEqual(list.map((x) => x.id), ['h1', 'h2']);
  assert.deepEqual(list[0].rects, [[0, 1, 0, 0.5]]);
  repo.deleteHighlight('h1');
  assert.deepEqual(repo.highlightsFor('m_pdf').map((x) => x.id), ['h2']);
  repo.setMaterials(lesson.id, []);
  assert.equal(repo.highlightsFor('m_pdf').length, 0);
});
