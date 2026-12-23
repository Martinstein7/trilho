import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lessonState, nextLessonIndex, recordAttempt, forcePass, boardProgress, nextStop } from '../src/renderer/js/core/progress.js';

const mk = (id, n = 3) => ({ id, lessons: Array.from({ length: n }, (_, i) => ({ id: `${id}-l${i}`, done: false })) });

test('só a primeira aula começa liberada', () => {
  const b = mk('b');
  assert.deepEqual([0, 1, 2].map((i) => lessonState(b, i)), ['available', 'locked', 'locked']);
});

test('nota acima do corte conclui a aula e libera a próxima', () => {
  const { board, passed } = recordAttempt(mk('b'), 'b-l0', { kind: 'quiz', percent: 71 }, 70);
  assert.equal(passed, true);
  assert.deepEqual([0, 1, 2].map((i) => lessonState(board, i)), ['done', 'available', 'locked']);
  assert.equal(nextLessonIndex(board), 1);
});

test('nota abaixo do corte não libera', () => {
  const { board, passed } = recordAttempt(mk('b'), 'b-l0', { kind: 'quiz', percent: 57 }, 70);
  assert.equal(passed, false);
  assert.equal(lessonState(board, 1), 'locked');
  assert.equal(board.lessons[0].attempts.length, 1);
  assert.equal(board.lessons[0].attempts[0].passed, false);
});

test('corte ajustável muda a liberação', () => {
  assert.equal(recordAttempt(mk('b'), 'b-l0', { percent: 75 }, 80).passed, false);
  assert.equal(recordAttempt(mk('b'), 'b-l0', { percent: 80 }, 80).passed, true);
});

test('Passar mesmo assim libera a próxima', () => {
  const b = forcePass(mk('b'), 'b-l0');
  assert.equal(lessonState(b, 1), 'available');
  assert.equal(b.lessons[0].forced, true);
});

test('tentativa ruim depois de aprovada não bloqueia de novo', () => {
  let { board } = recordAttempt(mk('b'), 'b-l0', { percent: 90 }, 70);
  ({ board } = recordAttempt(board, 'b-l0', { percent: 10 }, 70));
  assert.equal(board.lessons[0].done, true);
  assert.equal(board.lessons[0].bestPercent, 90);
});

test('progresso e próxima parada entre quadros', () => {
  let a = mk('a', 1);
  a = forcePass(a, 'a-l0');
  const b = mk('b', 2);
  assert.deepEqual(boardProgress(a), { done: 1, total: 1, percent: 100, finished: true });
  assert.equal(nextStop([a, b], 'a').lesson.id, 'b-l0');
  assert.equal(nextStop([b, mk('c')], 'c').board.id, 'c');
  assert.equal(nextStop([a], 'a'), null);
});
