import { test } from 'node:test';
import assert from 'node:assert/strict';
import { terms, chunkText, scoreChunks, selectExcerpts } from '../src/main/excerpts.js';

test('termos sem acento, sem palavras vazias e reduzidos ao começo', () => {
  assert.deepEqual(terms('A fotossíntese e os fotossintéticos são da célula'), ['fotoss', 'fotoss', 'celula']);
});

test('pedaços respeitam parágrafos, frases e o tamanho', () => {
  const text = ['Parágrafo um.', 'Parágrafo dois.', 'x'.repeat(30) + '. ' + 'y'.repeat(30) + '.'].join('\n\n');
  const chunks = chunkText(text, 40);
  assert.deepEqual(chunks, ['Parágrafo um.\n\nParágrafo dois.', 'x'.repeat(30) + '.', 'y'.repeat(30) + '.']);
  assert.ok(chunkText('z'.repeat(100), 40).every((c) => c.length <= 40));
  assert.deepEqual(chunkText('  \n\n '), []);
});

test('BM25 favorece o pedaço que fala do assunto', () => {
  const docs = ['a mitocondria produz energia', 'o cloroplasto faz fotossintese com luz', 'historia da biologia'].map(terms);
  const s = scoreChunks(docs, terms('fotossíntese e luz'));
  assert.ok(s[1] > s[0] && s[1] > s[2]);
  assert.equal(s[2], 0);
});

test('escolha garante um trecho por ponto, respeita o orçamento e cai no começo se nada combina', () => {
  const pool = [
    { key: 'a', text: 'Mitocôndria produz ATP na respiração celular.' },
    { key: 'a', text: 'Receitas de bolo de cenoura com cobertura.' },
    { key: 'b', text: 'Cloroplasto faz fotossíntese usando luz solar.' },
    { key: 'b', text: 'Fotossíntese libera oxigênio e produz glicose.' },
  ];
  const sel = selectExcerpts(pool, { text: 'fotossíntese glicose oxigênio', points: ['respiração celular', 'cloroplasto'] }, 500);
  assert.ok(sel.has(0) && sel.has(2) && sel.has(3));
  assert.ok(!sel.has(1));
  const tight = selectExcerpts(pool, { text: 'fotossíntese', points: [] }, 50);
  assert.equal(tight.size, 1);
  const none = selectExcerpts(pool, { text: 'xadrez', points: [] }, 100);
  assert.deepEqual([...none].sort(), [0, 2]);
});
