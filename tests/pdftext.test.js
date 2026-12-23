import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { extractPdfText } from '../src/main/pdftext.js';
import { makePdf } from './helpers/pdf.js';

const write = (buf) => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'trilho-pdf-')), 'a.pdf');
  fs.writeFileSync(f, buf);
  return f;
};

test('extrai o texto de todas as páginas', async () => {
  const f = write(makePdf([['Capitulo 1: a curva do esquecimento', 'Revisar em intervalos crescentes.'], ['Capitulo 2: recuperacao ativa']]));
  const r = await extractPdfText(f);
  assert.equal(r.status, 'text');
  assert.equal(r.pages, 2);
  assert.match(r.text, /curva do esquecimento/);
  assert.match(r.text, /Revisar em intervalos/);
  assert.match(r.text, /recuperacao ativa/);
});

test('PDF sem texto (escaneado) é marcado como no_text', async () => {
  const r = await extractPdfText(write(makePdf([[], []])));
  assert.deepEqual(r, { text: '', pages: 2, status: 'no_text' });
});

test('respeita o limite de caracteres', async () => {
  const lines = Array.from({ length: 50 }, (_, i) => `Linha numero ${i} com bastante texto para encher a pagina`);
  const r = await extractPdfText(write(makePdf([lines, lines, lines])), { maxChars: 500 });
  assert.equal(r.text.length, 500);
});

test('arquivo que não é PDF gera erro', async () => {
  await assert.rejects(() => extractPdfText(write(Buffer.from('nada'))));
});
