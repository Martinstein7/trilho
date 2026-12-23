import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCard, reviewCard, dueCards, scheduleLessonCards } from '../src/renderer/js/core/srs.js';

const today = '2026-12-23';
const base = () => newCard({ id: 'c1', boardId: 'b', lessonId: 'l1', front: 'F', back: 'V' });

test('cartão novo ainda não está agendado', () => {
  assert.equal(base().due, null);
  assert.deepEqual(dueCards([base()], today), []);
});

test('Lembrei: 1 dia, depois 3, depois cresce pela facilidade', () => {
  let c = reviewCard(base(), 'lembrei', today);
  assert.equal(c.interval, 1);
  assert.equal(c.due, '2026-12-24');
  c = reviewCard(c, 'lembrei', c.due);
  assert.equal(c.interval, 3);
  assert.equal(c.due, '2026-12-27');
  c = reviewCard(c, 'lembrei', c.due);
  assert.equal(c.interval, 8); // round(3 * 2.5)
  assert.equal(c.due, '2027-01-04');
});

test('Fácil espaça mais e aumenta a facilidade', () => {
  const c = reviewCard(base(), 'facil', today);
  assert.equal(c.interval, 3);
  assert.equal(c.ease, 2.65);
  assert.equal(c.due, '2026-12-26');
});

test('Errei volta amanhã, zera repetições e reduz facilidade', () => {
  let c = reviewCard(base(), 'lembrei', today);
  c = reviewCard(c, 'lembrei', c.due);
  c = reviewCard(c, 'errei', c.due);
  assert.equal(c.interval, 1);
  assert.equal(c.reps, 0);
  assert.equal(c.lapses, 1);
  assert.equal(c.ease, 2.3);
  assert.equal(c.due, '2026-12-28');
});

test('facilidade nunca fica abaixo de 1,3', () => {
  let c = base();
  for (let i = 0; i < 20; i++) c = reviewCard(c, 'errei', today);
  assert.equal(c.ease, 1.3);
});

test('dueCards traz vencidos em ordem e ignora futuros', () => {
  const cards = [
    { ...base(), id: 'a', due: '2026-12-23' },
    { ...base(), id: 'b', due: '2026-12-20' },
    { ...base(), id: 'c', due: '2026-12-24' },
  ];
  assert.deepEqual(dueCards(cards, today).map((c) => c.id), ['b', 'a']);
});

test('scheduleLessonCards agenda só os cartões novos da aula para amanhã', () => {
  const cards = [base(), { ...base(), id: 'c2', due: '2026-12-30' }, { ...base(), id: 'c3', lessonId: 'l2' }];
  const out = scheduleLessonCards(cards, 'l1', today);
  assert.equal(out[0].due, '2026-12-24');
  assert.equal(out[1].due, '2026-12-30');
  assert.equal(out[2].due, null);
});

test('avaliação inválida gera erro', () => {
  assert.throws(() => reviewCard(base(), 'talvez', today));
});
