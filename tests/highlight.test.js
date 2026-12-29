import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanSelection, toPageRects, mergeLines, quoteForNotes, appendToNotes } from '../src/renderer/js/core/highlight.js';

test('texto do PDF: junta hífen de quebra de linha e espaços', () => {
  assert.equal(cleanSelection('A fotos-\nsíntese   produz\n glicose.'), 'A fotossíntese produz glicose.');
  assert.equal(cleanSelection('Rio-\nGrande'), 'Rio- Grande');
  assert.equal(cleanSelection(null), '');
});

test('retângulos viram frações da página e pedaços da mesma linha se juntam', () => {
  const box = { left: 100, top: 50, width: 400, height: 800 };
  const rects = [
    { left: 140, top: 130, width: 80, height: 16 },
    { left: 220, top: 131, width: 100, height: 15 },
    { left: 140, top: 150, width: 60, height: 16 },
    { left: 0, top: 0, width: 0, height: 0 },
  ];
  assert.deepEqual(toPageRects(rects, box), [[0.1, 0.1, 0.45, 0.02], [0.1, 0.125, 0.15, 0.02]]);
});

test('pedaços longe na mesma linha ficam separados', () => {
  assert.equal(mergeLines([[0.1, 0.1, 0.1, 0.02], [0.6, 0.1, 0.1, 0.02]]).length, 2);
});

test('citação para as anotações com página e material', () => {
  const block = quoteForNotes('Ebbinghaus mediu o\nesquecimento.', { page: 3, title: 'Apostila' });
  assert.equal(block, '> Ebbinghaus mediu o esquecimento.\n>\n> (Apostila, p. 3)\n');
  assert.equal(appendToNotes('', block), block);
  assert.equal(appendToNotes('Minha nota\n\n', block), `Minha nota\n\n${block}`);
});
