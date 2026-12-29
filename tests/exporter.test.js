import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { saveExport } from '../src/main/exporter.js';

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'trilho-exp-'));

test('Markdown vai para o caminho escolhido', async () => {
  const d = dir();
  let asked;
  const file = await saveExport({ kind: 'md', name: 'a.md', content: '# oi', askPath: async (o) => { asked = o; return path.join(d, 'escolhido.md'); } });
  assert.equal(asked.defaultPath, 'a.md');
  assert.deepEqual(asked.filters[0].extensions, ['md']);
  assert.equal(fs.readFileSync(file, 'utf8'), '# oi');
});

test('PDF passa pela conversão; cancelar não grava', async () => {
  const d = dir();
  const file = await saveExport({ kind: 'pdf', name: 'b.pdf', content: '<p>x</p>', testDir: d, toPdf: async (html) => Buffer.from(`PDF:${html}`) });
  assert.equal(fs.readFileSync(file, 'utf8'), 'PDF:<p>x</p>');
  assert.equal(await saveExport({ kind: 'md', name: 'c.md', content: 'x', askPath: async () => undefined }), null);
});

test('nome sem pastas nem símbolos; formato e conteúdo são conferidos', async () => {
  const d = dir();
  const file = await saveExport({ kind: 'md', name: '..\\..\\x:y.md', content: 'z', testDir: d });
  assert.equal(path.dirname(file), d);
  assert.equal(path.basename(file), 'x-y.md');
  await assert.rejects(saveExport({ kind: 'exe', name: 'a', content: 'x', testDir: d }), /Formato/);
  await assert.rejects(saveExport({ kind: 'md', name: 'a', content: '', testDir: d }), /Nada/);
});
