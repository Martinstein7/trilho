import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeQuiz, normalizePlan, normalizeGrade, createAiRunner } from '../src/main/aitasks.js';
import { GeminiError } from '../src/main/gemini.js';

const q = (i) => ({ question: `P${i}`, options: ['a', 'b', 'c', 'd'], answer: i % 4, explanation: 'e', point: 'p' });

test('normalizeQuiz descarta perguntas malformadas e limita a 7', () => {
  const bad = [{ question: 'x', options: ['a', 'b'], answer: 0 }, { question: 'y', options: ['a', 'b', 'c', 'd'], answer: 7 }];
  const r = normalizeQuiz({ questions: [...bad, ...Array.from({ length: 9 }, (_, i) => q(i))] });
  assert.equal(r.questions.length, 7);
  assert.ok(r.questions.every((x) => x.options.length === 4 && x.answer >= 0 && x.answer < 4));
});

test('normalizeQuiz com poucas perguntas válidas é erro', () => {
  assert.throws(() => normalizeQuiz({ questions: [q(1)] }), { code: 'bad_response' });
});

test('normalizePlan limita a 9 aulas e 4 pontos', () => {
  const lessons = Array.from({ length: 12 }, (_, i) => ({ title: `A${i}`, objective: 'o', keyPoints: ['1', '2', '3', '4', '5'] }));
  const r = normalizePlan({ lessons });
  assert.equal(r.lessons.length, 9);
  assert.equal(r.lessons[0].keyPoints.length, 4);
});

test('normalizeGrade limita a nota de 0 a 10', () => {
  assert.equal(normalizeGrade({ score: 14 }).score, 10);
  assert.equal(normalizeGrade({ score: 'x' }).score, 0);
});

test('runner devolve erro claro e nunca lança', async () => {
  const gemini = { json: async () => { throw new GeminiError('quota', 'Limite'); } };
  const run = createAiRunner({ gemini, settings: () => ({ textModels: ['m'] }) });
  assert.deepEqual(await run('plan', { title: 't', level: 'x' }), { ok: false, error: { code: 'quota', message: 'Limite' } });
  assert.equal((await run('nada')).ok, false);
});
