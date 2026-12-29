import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchPoint, weakPoints, describeWeak, explainAnswers } from '../src/renderer/js/core/weak.js';

const NOW = Date.parse('2026-12-29T12:00:00Z');
const daysAgo = (n) => new Date(NOW - n * 86400000).toISOString();
const KP = ['Soma de vetores pela regra do paralelogramo', 'Produto escalar mede o alinhamento', 'Módulo é o comprimento do vetor'];
const lessons = [
  { id: 'l1', title: 'Vetores', keyPoints: KP, boardId: 'b1', boardTitle: 'Matemática', color: '#d00' },
  { id: 'l2', title: 'Derivadas', keyPoints: ['Regra da cadeia'], boardId: 'b1', boardTitle: 'Matemática', color: '#d00' },
];

test('liga o texto da IA ao ponto essencial', () => {
  assert.equal(matchPoint('soma de vetores pela regra do paralelogramo.', KP), KP[0]);
  assert.equal(matchPoint('Soma de vetores', KP), KP[0]);
  assert.equal(matchPoint('produto escalar mede alinhamento', KP), KP[1]);
  assert.equal(matchPoint('Algo bem diferente', KP), 'Algo bem diferente');
  assert.equal(matchPoint('', KP), '');
});

test('aponta o ponto com mais erros recentes, com o resumo do que aconteceu', () => {
  const answers = [
    ...[1, 1, 1, 2].map((d) => ({ lessonId: 'l1', point: KP[0], correct: false, source: 'quiz', at: daysAgo(d) })),
    { lessonId: 'l1', point: KP[0], correct: true, source: 'quiz', at: daysAgo(3) },
    { lessonId: 'l1', point: KP[0], correct: true, source: 'quiz', at: daysAgo(4) },
    { lessonId: 'l1', point: KP[1], correct: false, source: 'quiz', at: daysAgo(1) },
    { lessonId: 'l1', point: KP[1], correct: true, source: 'quiz', at: daysAgo(1) },
  ];
  const reviews = [
    { lessonId: 'l1', point: 'soma de vetores', cardId: 'c1', rating: 'errei', at: daysAgo(1) },
    { lessonId: 'l1', point: 'soma de vetores', cardId: 'c2', rating: 'errei', at: daysAgo(1) },
    { lessonId: 'l1', point: 'soma de vetores', cardId: 'c2', rating: 'errei', at: daysAgo(0) },
  ];
  const list = weakPoints({ lessons, answers, reviews, now: NOW });
  assert.equal(list.length, 1, 'só a soma de vetores é fraca; produto escalar tem 1 erro só');
  assert.equal(list[0].point, KP[0]);
  assert.equal(list[0].boardTitle, 'Matemática');
  assert.deepEqual(list[0].counts, { questionsWrong: 4, questionsTotal: 6, explainMissed: 0, cardsForgot: 2, lowAttempts: 0 });
  assert.equal(describeWeak(list[0]), 'Você errou 4 de 6 perguntas e esqueceu 2 cartões.');
});

test('sai da lista ao acertar duas vezes seguidas', () => {
  const answers = [
    ...[5, 5, 5].map((d) => ({ lessonId: 'l1', point: KP[0], correct: false, source: 'quiz', at: daysAgo(d) })),
    { lessonId: 'l1', point: KP[0], correct: true, source: 'weak', at: daysAgo(0.2) },
  ];
  assert.equal(weakPoints({ lessons, answers, now: NOW }).length, 1);
  answers.push({ lessonId: 'l1', point: KP[0], correct: true, source: 'weak', at: daysAgo(0.1) });
  assert.equal(weakPoints({ lessons, answers, now: NOW }).length, 0);
});

test('erros antigos pesam menos', () => {
  const old = [1, 2].map(() => ({ lessonId: 'l1', point: KP[2], correct: false, source: 'quiz', at: daysAgo(60) }));
  assert.equal(weakPoints({ lessons, answers: old, now: NOW }).length, 0);
  const recent = [1, 2].map(() => ({ lessonId: 'l1', point: KP[2], correct: false, source: 'quiz', at: daysAgo(1) }));
  assert.equal(weakPoints({ lessons, answers: recent, now: NOW }).length, 1);
});

test('dados antigos: tentativas abaixo da nota e cartões sem ponto contam para a aula', () => {
  const attempts = [
    { lessonId: 'l2', percent: 40, forced: false, at: daysAgo(2) },
    { lessonId: 'l2', percent: 71, forced: true, at: daysAgo(1) },
  ];
  const reviews = [{ lessonId: 'l2', point: '', cardId: 'c9', rating: 'errei', at: daysAgo(1) }];
  const [w] = weakPoints({ lessons, attempts, reviews, now: NOW });
  assert.equal(w.label, 'Derivadas');
  assert.equal(w.point, '');
  assert.deepEqual([w.counts.lowAttempts, w.counts.cardsForgot], [2, 1]);
  assert.equal(describeWeak(w), 'Você esqueceu 1 cartão e ficou abaixo da nota em 2 tentativas.');
  // Com respostas por pergunta, as tentativas da aula deixam de contar (não conta duas vezes).
  const answers = [{ lessonId: 'l2', point: 'Regra da cadeia', correct: true, source: 'quiz', at: daysAgo(1) }];
  assert.equal(weakPoints({ lessons, attempts, answers, now: NOW }).length, 0);
});

test('aulas apagadas não aparecem', () => {
  const answers = [1, 1, 1].map(() => ({ lessonId: 'sumiu', point: 'x', correct: false, source: 'quiz', at: daysAgo(1) }));
  assert.equal(weakPoints({ lessons, answers, now: NOW }).length, 0);
});

test('explicação vira uma resposta por ponto essencial', () => {
  const out = explainAnswers(KP, ['Produto escalar mede o alinhamento.', 'Unidades de medida']);
  assert.deepEqual(out, [
    { point: KP[0], correct: true },
    { point: KP[1], correct: false },
    { point: KP[2], correct: true },
    { point: 'Unidades de medida', correct: false },
  ]);
});
