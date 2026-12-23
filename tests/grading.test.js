import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeQuiz, isPassing, scoreToPercent, missedPoints, clampThreshold } from '../src/renderer/js/core/grading.js';

const qs = Array.from({ length: 7 }, (_, i) => ({
  question: `P${i}`,
  options: ['a', 'b', 'c', 'd'],
  answer: i % 4,
  explanation: `porque ${i}`,
  point: i < 2 ? 'Ponto A' : 'Ponto B',
}));

test('7 de 7 certas dá 100%', () => {
  const r = gradeQuiz(qs, qs.map((q) => q.answer));
  assert.equal(r.correct, 7);
  assert.equal(r.percent, 100);
});

test('5 de 7 dá 71% e passa no corte de 70%', () => {
  const answers = qs.map((q, i) => (i < 5 ? q.answer : (q.answer + 1) % 4));
  const r = gradeQuiz(qs, answers);
  assert.equal(r.percent, 71);
  assert.equal(isPassing(r.percent, 70), true);
});

test('4 de 7 dá 57% e não passa', () => {
  const answers = qs.map((q, i) => (i < 4 ? q.answer : null));
  const r = gradeQuiz(qs, answers);
  assert.equal(r.percent, 57);
  assert.equal(isPassing(r.percent), false);
  assert.equal(r.review[6].chosen, null);
  assert.equal(r.review[6].correct, false);
});

test('corte ajustável', () => {
  assert.equal(isPassing(71, 80), false);
  assert.equal(isPassing(80, 80), true);
  assert.equal(clampThreshold(150), 100);
  assert.equal(clampThreshold('abc'), 70);
});

test('nota de 0 a 10 vira porcentagem limitada', () => {
  assert.equal(scoreToPercent(7.5), 75);
  assert.equal(scoreToPercent(12), 100);
  assert.equal(scoreToPercent(-1), 0);
  assert.equal(scoreToPercent('x'), 0);
});

test('missedPoints lista pontos das erradas sem repetir', () => {
  const answers = qs.map(() => null);
  answers[2] = qs[2].answer;
  const r = gradeQuiz(qs, answers);
  assert.deepEqual(missedPoints(r.review), ['Ponto A', 'Ponto B']);
});

test('quiz vazio dá 0%', () => {
  assert.equal(gradeQuiz([], []).percent, 0);
});
