import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBoard, defaultData, nextColor, LINE_COLORS } from '../src/renderer/js/core/model.js';
import { SAMPLE_BOARD } from '../src/main/sample-board.js';

test('quadro de exemplo vira quadro completo com cartões ligados às aulas', () => {
  const { board, cards } = buildBoard(SAMPLE_BOARD);
  assert.equal(board.lessons.length, 5);
  assert.ok(board.lessons.every((l) => l.content && l.quiz.length === 7));
  assert.ok(board.lessons.every((l) => l.quiz.every((q) => q.options.length === 4 && q.answer >= 0 && q.answer < 4)));
  assert.ok(board.lessons.every((l) => l.materials.filter((m) => m.starter).length === 1));
  assert.equal(cards.length, 16);
  assert.ok(cards.every((c) => board.lessons.some((l) => l.id === c.lessonId) && c.due === null));
});

test('cada quadro novo ganha uma cor de linha ainda não usada', () => {
  const a = buildBoard({ title: 'A', lessons: [] }).board;
  assert.equal(a.color, LINE_COLORS[0]);
  assert.equal(nextColor([a]), LINE_COLORS[1]);
});

test('dados padrão começam vazios com ajustes', () => {
  const d = defaultData();
  assert.equal(d.settings.passThreshold, 70);
  assert.deepEqual(d.boards, []);
});
