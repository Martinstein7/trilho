import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveLesson, insertAfter, aiCardsOf } from '../src/renderer/js/core/track.js';

const L = ['a', 'b', 'c'];

test('mover aula para cima e para baixo, sem sair da lista', () => {
  assert.deepEqual(moveLesson(L, 1, -1), ['b', 'a', 'c']);
  assert.deepEqual(moveLesson(L, 1, 1), ['a', 'c', 'b']);
  assert.equal(moveLesson(L, 0, -1), L);
  assert.equal(moveLesson(L, 2, 1), L);
  assert.deepEqual(L, ['a', 'b', 'c']);
});

test('inserir depois de uma aula, no começo e no fim', () => {
  assert.deepEqual(insertAfter(L, 0, 'x'), ['a', 'x', 'b', 'c']);
  assert.deepEqual(insertAfter(L, -1, 'x'), ['x', 'a', 'b', 'c']);
  assert.deepEqual(insertAfter(L, 2, 'x'), ['a', 'b', 'c', 'x']);
  assert.deepEqual(insertAfter(L, 99, 'x'), ['a', 'b', 'c', 'x']);
});

test('só os cartões da IA saem ao refazer', () => {
  const cards = [
    { id: 1, lessonId: 'l', source: 'ai' }, { id: 2, lessonId: 'l', source: 'user' },
    { id: 3, lessonId: 'l', source: 'highlight' }, { id: 4, lessonId: 'l' }, { id: 5, lessonId: 'm', source: 'ai' },
  ];
  assert.deepEqual(aiCardsOf(cards, 'l').map((c) => c.id), [1, 4]);
});
