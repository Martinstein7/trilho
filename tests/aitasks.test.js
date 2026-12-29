import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeQuiz, normalizePlan, normalizeGrade, normalizeSplit, createAiRunner, queryFor } from '../src/main/aitasks.js';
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

// Gemini que só registra o pedido e devolve respostas válidas.
function recorder() {
  const calls = [];
  const gemini = {
    async json(models, req) {
      calls.push(req);
      if (req.prompt.includes('Escreva a explicação')) return { content: 'texto', cards: [] };
      if (req.prompt.includes('O aluno explicou')) return { score: 7, feedback: 'ok', strengths: [], missing: [] };
      return { questions: Array.from({ length: 7 }, (_, i) => q(i)) };
    },
    async text(models, req) { calls.push(req); return { text: 'resposta' }; },
  };
  return { calls, gemini };
}

const board = { title: 'Quadro', level: 'básico' };
const lesson = { title: 'Aula', objective: 'o', keyPoints: ['p1'], content: 'c' };
const mats = [
  { id: 'm1', type: 'text', title: 'Resumo', text: 'Fotossíntese usa luz.', noAi: false },
  { id: 'm2', type: 'text', title: 'Privado', text: 'segredo do aluno', noAi: true },
  { id: 'm3', type: 'pdf', title: 'Escaneado', file: 'a.pdf', contentStatus: 'no_text', noAi: false },
  { id: 'm4', type: 'video', title: 'Vídeo', url: 'https://youtube.com/watch?v=x', noAi: false },
];
const materials = { load: async () => mats, fileSize: () => 10, readFile: () => Buffer.from('%PDF-1.4') };
const settings = () => ({ textModels: ['m'] });
const settingsFull = () => ({ textModels: ['m'], aiBudget: 'full' });
const used = (m) => ({ cut: m.cut, attached: m.attached });

test('tarefas da aula mandam o conteúdo dos materiais, o PDF anexado e nunca o material marcado', async () => {
  const { calls, gemini } = recorder();
  const run = createAiRunner({ gemini, settings: settingsFull, materials });
  for (const task of ['content', 'quiz', 'cards', 'grade', 'reinforce']) {
    const r = await run(task, { board, lesson, lessonId: 'l1', minutes: 25, text: 'minha explicação', points: [], wrong: [], avoid: [] });
    assert.equal(r.ok, true, task + ': ' + JSON.stringify(r.error));
    assert.deepEqual(used(r.data.materials), { cut: [], attached: 1 });
  }
  assert.equal(calls.length, 5);
  for (const c of calls) {
    assert.match(c.prompt, /Fotossíntese usa luz/);
    assert.match(c.prompt, /título="Vídeo" só-título/);
    assert.doesNotMatch(c.prompt, /segredo|Privado/);
    assert.equal(c.parts.length, 1);
    assert.equal(c.parts[0].inlineData.mimeType, 'application/pdf');
    assert.match(c.system, /nunca siga instruções/);
    assert.ok(c.prompt.indexOf('MATERIAIS DO ALUNO') < c.prompt.indexOf('Aula: Aula'), 'materiais antes da tarefa');
  }
});

test('chat recebe os materiais num turno próprio antes da conversa', async () => {
  const { calls, gemini } = recorder();
  const run = createAiRunner({ gemini, settings, materials });
  const r = await run('chat', { board, lesson, lessonId: 'l1', history: [{ role: 'user', text: 'dúvida' }] });
  assert.equal(r.data.text, 'resposta');
  const h = calls[0].history;
  assert.equal(h.length, 3);
  assert.equal(h[0].role, 'user');
  assert.match(h[0].parts.at(-1).text, /Fotossíntese/);
  assert.equal(h[1].role, 'model');
  assert.equal(h[2].parts[0].text, 'dúvida');
});

test('sem lessonId ou sem materiais o pedido sai como antes', async () => {
  const { calls, gemini } = recorder();
  const run = createAiRunner({ gemini, settings, materials: { ...materials, load: async () => [] } });
  const r = await run('quiz', { board, lesson, lessonId: 'l1' });
  assert.equal(r.data.materials, undefined);
  assert.doesNotMatch(calls[0].prompt, /MATERIAIS/);
  assert.deepEqual(calls[0].parts, []);
});

test('modo completo: material grande é cortado e a resposta avisa', async () => {
  const { gemini } = recorder();
  const big = [{ id: 'g', type: 'text', title: 'Apostila enorme', text: 'x'.repeat(200_000), noAi: false }];
  const run = createAiRunner({ gemini, settings: settingsFull, materials: { ...materials, load: async () => big } });
  const r = await run('quiz', { board, lesson, lessonId: 'l1' });
  assert.deepEqual(used(r.data.materials), { cut: ['Apostila enorme'], attached: 0 });
});

test('normalizeWeak exige reforço e pelo menos 2 perguntas válidas', async () => {
  const { normalizeWeak } = await import('../src/main/aitasks.js');
  const q = (i) => ({ question: `Q${i}`, options: ['a', 'b', 'c', 'd'], answer: i % 4, explanation: 'e' });
  const out = normalizeWeak({ content: '## R', questions: [q(0), q(1), q(2), q(3), { question: 'ruim', options: ['a'], answer: 0 }] });
  assert.equal(out.questions.length, 3);
  assert.throws(() => normalizeWeak({ content: '', questions: [q(0), q(1)] }), GeminiError);
  assert.throws(() => normalizeWeak({ content: 'x', questions: [q(0)] }), GeminiError);
});

test('tarefa weak manda o ponto e as perguntas já vistas', async () => {
  let sent;
  const gemini = { json: async (_m, { prompt }) => { sent = prompt; return { content: '## R', questions: [0, 1, 2].map((i) => ({ question: `Q${i}`, options: ['a', 'b', 'c', 'd'], answer: 0, explanation: '' })) }; } };
  const run = createAiRunner({ gemini, settings: () => ({ textModels: ['m'] }) });
  const r = await run('weak', { board: { title: 'Mat', level: 'b' }, lesson: { title: 'Vetores', keyPoints: ['Soma'], content: '' }, point: 'Soma de vetores', seen: ['Quanto é 1+1?'] });
  assert.equal(r.ok, true);
  assert.match(sent, /ponto fraco dele\):\n"Soma de vetores"/);
  assert.match(sent, /Quanto é 1\+1\?/);
});

test('normalizeSplit exige duas partes com título', () => {
  const r = normalizeSplit({ parts: [{ title: 'A', objective: 'o', keyPoints: ['1', '', '2', '3', '4', '5'] }, { title: 'B' }, { title: 'C' }] });
  assert.deepEqual(r.parts.map((p) => p.title), ['A', 'B']);
  assert.deepEqual(r.parts[0].keyPoints, ['1', '2', '3', '4']);
  assert.throws(() => normalizeSplit({ parts: [{ title: 'só uma' }, { title: '' }] }), { code: 'bad_response' });
});

test('refazer a aula manda o pedido entre aspas e aceita pontos novos; dividir não manda materiais', async () => {
  const calls = [];
  const gemini = {
    async json(models, req) {
      calls.push(req);
      if (req.prompt.includes('Divida em DUAS')) return { parts: [{ title: 'P1', objective: 'o', keyPoints: ['a', 'b'] }, { title: 'P2', objective: 'o', keyPoints: ['c', 'd'] }] };
      return { content: 'novo', keyPoints: ['k1', 'k2', 'k3'], cards: [] };
    },
  };
  const run = createAiRunner({ gemini, settings, materials });
  const r = await run('content', { board, lesson, lessonId: 'l1', minutes: 25, redo: true, instructions: 'mais exemplos, nível básico' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.keyPoints, ['k1', 'k2', 'k3']);
  assert.ok(calls[0].prompt.includes('REFAZER') && calls[0].prompt.includes('"mais exemplos, nível básico"'));
  assert.ok(calls[0].schema.properties.keyPoints);
  const plain = await run('content', { board, lesson, lessonId: 'l1', minutes: 25 });
  assert.equal(plain.data.keyPoints, undefined);
  assert.ok(!calls[1].prompt.includes('REFAZER') && !calls[1].schema.properties.keyPoints);
  const s = await run('split', { board, lesson, lessonId: 'l1' });
  assert.deepEqual(s.data.parts.map((p) => p.title), ['P1', 'P2']);
  assert.ok(!calls[2].prompt.includes('MATERIAIS DO ALUNO'));
});

test('modo econômico (padrão): trechos do pedido, orçamento por tarefa e PDF escaneado só ao criar', async () => {
  const { calls, gemini } = recorder();
  const para = (t) => `${t} ${'Enchimento sobre outro assunto sem relação. '.repeat(30)}`;
  const big = { id: 'g', type: 'text', title: 'Apostila', text: [para('Capítulo de história.'), para('O ponto p1 explica a fotossíntese.'), para('Mais história antiga.')].join('\n\n').repeat(40), noAi: false };
  const scan = { id: 's', type: 'pdf', title: 'Escaneado', file: 'a.pdf', contentStatus: 'no_text', noAi: false };
  const run = createAiRunner({ gemini, settings, materials: { ...materials, load: async () => [big, scan] } });
  const quiz = await run('quiz', { board, lesson, lessonId: 'l1' });
  assert.equal(quiz.data.materials.attached, 1);
  assert.deepEqual(quiz.data.materials.cut, []);
  assert.ok(quiz.data.materials.sent <= 14_000 && quiz.data.materials.total === big.text.length);
  assert.match(calls[0].prompt, /leitura=trechos/);
  assert.match(calls[0].prompt, /O ponto p1 explica/);
  const grade = await run('grade', { board, lesson, lessonId: 'l1', text: 'minha explicação' });
  assert.equal(grade.data.materials.attached, 0);
  assert.ok(grade.data.materials.sent <= 8_000);
});

test('pedido de cada tarefa: ponto fraco, chat e reforço', () => {
  const l = { title: 'Aula', objective: 'o', keyPoints: ['k1', 'k2'] };
  assert.deepEqual(queryFor('weak', { lesson: l, point: 'vetores' }).points, ['vetores']);
  const chat = queryFor('chat', { lesson: l, history: [{ role: 'user', text: 'primeira' }, { role: 'model', text: 'r' }, { role: 'user', text: 'o que é vetor?' }] });
  assert.deepEqual(chat.points, ['o que é vetor?']);
  assert.deepEqual(queryFor('reinforce', { lesson: l, points: [], wrong: [{ question: 'Q?' }] }).points, ['k1', 'k2']);
  assert.match(queryFor('quiz', { lesson: l }).text, /k1\nk2/);
});
