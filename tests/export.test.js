import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slug, exportName, notesMarkdown, printableHtml, demoteHeadings } from '../src/renderer/js/core/export.js';

const board = {
  title: 'Cálculo I: derivadas',
  lessons: [
    { id: 'l1', title: 'Limites', keyPoints: ['Limite lateral', 'Continuidade'], notes: '  Minha nota\n\ncom duas linhas  ' },
    { id: 'l2', title: 'Sem nada', keyPoints: ['X'], notes: '' },
    { id: 'l3', title: 'Regra da\ncadeia', keyPoints: [], notes: '' },
  ],
};
const cards = [
  { lessonId: 'l3', front: 'Derivada de f(g(x))?', back: "f'(g(x))\n· g'(x)", source: 'user' },
  { lessonId: 'l3', front: 'Da IA', back: 'fica de fora', source: 'ai' },
  { lessonId: 'l1', front: 'Trecho grifado', back: 'resposta', source: 'highlight' },
];
const date = new Date(2026, 11, 29);

test('nome do arquivo sem acentos nem símbolos', () => {
  assert.equal(slug('Cálculo I: derivadas'), 'calculo-i-derivadas');
  assert.equal(slug('???'), 'quadro');
  assert.equal(exportName(board, 'md', date), 'anotacoes-calculo-i-derivadas-2026-12-29.md');
});

test('Markdown na ordem da trilha, só aulas com anotação ou cartão próprio', () => {
  const md = notesMarkdown(board, cards, { date });
  assert.equal(md, [
    '# Cálculo I: derivadas',
    'Anotações exportadas do Trilho em 29/12/2026.',
    '## 1. Limites',
    '**Pontos essenciais**',
    '- Limite lateral\n- Continuidade',
    '**Anotações**',
    'Minha nota\n\ncom duas linhas',
    '**Meus cartões**',
    '- **Trecho grifado**: resposta',
    '## 3. Regra da cadeia',
    '**Meus cartões**',
    "- **Derivada de f(g(x))?**: f'(g(x)) · g'(x)",
  ].join('\n\n') + '\n');
});

test('opções tiram pontos e cartões; sem nada, devolve null', () => {
  const md = notesMarkdown(board, cards, { keyPoints: false, myCards: false, date });
  assert.ok(!md.includes('Pontos essenciais') && !md.includes('Meus cartões') && !md.includes('Regra'));
  assert.equal(notesMarkdown({ title: 'V', lessons: [{ id: 'a', title: 'A', notes: ' ' }] }, []), null);
});

test('página para PDF escapa o título e bloqueia scripts', () => {
  const html = printableHtml('<b>x</b>', '<p>oi</p>');
  assert.ok(html.includes('<title>&lt;b&gt;x&lt;/b&gt;</title>'));
  assert.ok(html.includes("default-src 'none'"));
  assert.ok(html.includes('<body><p>oi</p></body>'));
});

test('títulos das anotações descem dois níveis, menos dentro de código', () => {
  assert.equal(demoteHeadings('# Resumo\ntexto #1\n```\n# comentário\n```\n#### Fim'), '### Resumo\ntexto #1\n```\n# comentário\n```\n###### Fim');
});
