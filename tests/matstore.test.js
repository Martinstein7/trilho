import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase } from '../src/main/db/database.js';
import { createRepo } from '../src/main/db/repo.js';
import { createMaterialStore } from '../src/main/matstore.js';
import { buildBoard, makeMaterial } from '../src/renderer/js/core/model.js';
import { makePdf } from './helpers/pdf.js';

function setup(materials) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trilho-ms-'));
  const filesDir = path.join(dir, 'arquivos');
  fs.mkdirSync(filesDir);
  const repo = createRepo(openDatabase(path.join(dir, 'trilho.db')));
  const { board } = buildBoard({ title: 'Q', lessons: [{ title: 'Aula' }] });
  board.lessons[0].materials = materials;
  repo.createBoardTree(board, []);
  return { repo, filesDir, lessonId: board.lessons[0].id, run: (op, args) => repo[op](...args) };
}

test('lê o PDF uma única vez, guarda o texto no banco e informa o acesso', async () => {
  const pdf = makeMaterial({ type: 'pdf', title: 'Apostila', file: 'pdf_a.pdf' });
  const link = makeMaterial({ type: 'link', title: 'Site', url: 'https://x.org' });
  const priv = makeMaterial({ type: 'text', title: 'Meu diário', text: 'privado', noAi: true });
  const s = setup([pdf, link, priv]);
  fs.writeFileSync(path.join(s.filesDir, 'pdf_a.pdf'), makePdf([['Fotossintese usa luz do sol para produzir glicose']]));
  let calls = 0;
  const store = createMaterialStore({ run: s.run, filesDir: s.filesDir, extract: async (f) => { calls++; const { extractPdfText } = await import('../src/main/pdftext.js'); return extractPdfText(f); } });
  const [a1, a2] = await Promise.all([store.access(s.lessonId), store.access(s.lessonId)]);
  assert.equal(calls, 1, 'extração em paralelo não duplica');
  assert.deepEqual(a1, a2);
  assert.deepEqual(a1[pdf.id], { access: 'full', status: 'text', pages: 1 });
  assert.equal(a1[link.id].access, 'title');
  assert.equal(a1[priv.id].access, 'off');
  await store.access(s.lessonId);
  assert.equal(calls, 1, 'já lido não é lido de novo');
  const rows = s.repo.materialsForAi(s.lessonId);
  assert.match(rows.find((m) => m.id === pdf.id).contentText, /Fotossintese/);
  assert.ok(s.repo.search('glicose').some((r) => r.refId === pdf.id), 'texto do PDF entra na busca');
  // Mudar a ordem ou o título pela interface não apaga o texto extraído.
  s.repo.setMaterials(s.lessonId, [{ ...pdf, title: 'Apostila nova' }, link, priv]);
  assert.match(s.repo.materialsForAi(s.lessonId)[0].contentText, /Fotossintese/);
});

test('PDF ausente ou nome suspeito vira erro e a IA vê só o título', async () => {
  const sumido = makeMaterial({ type: 'pdf', title: 'Sumido', file: 'pdf_x.pdf' });
  const fora = makeMaterial({ type: 'pdf', title: 'Fora', file: '../../segredo.pdf' });
  const s = setup([sumido, fora]);
  const store = createMaterialStore({ run: s.run, filesDir: s.filesDir });
  const a = await store.access(s.lessonId);
  assert.deepEqual(a[sumido.id], { access: 'title', status: 'error', pages: null });
  assert.equal(a[fora.id].status, 'error');
  assert.equal(store.readFile(fora), null);
});

test('PDF escaneado vai como anexo', async () => {
  const scan = makeMaterial({ type: 'pdf', title: 'Escaneado', file: 'pdf_s.pdf' });
  const s = setup([scan]);
  fs.writeFileSync(path.join(s.filesDir, 'pdf_s.pdf'), makePdf([[]]));
  const store = createMaterialStore({ run: s.run, filesDir: s.filesDir });
  const a = await store.access(s.lessonId);
  assert.deepEqual(a[scan.id], { access: 'full', status: 'no_text', pages: 1 });
  assert.ok(store.readFile(scan).length > 0);
});
