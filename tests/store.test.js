import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JsonStore } from '../src/main/store.js';

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'trilho-'));

test('carrega padrão quando não há arquivo', () => {
  const s = new JsonStore(path.join(tmpDir(), 'd.json'), { a: 1 });
  assert.deepEqual(s.load(), { a: 1 });
});

test('salva, cria .bak na segunda gravação e não deixa .tmp', async () => {
  const f = path.join(tmpDir(), 'd.json');
  const s = new JsonStore(f, {});
  await s.save({ v: 1 });
  await s.save({ v: 2 });
  assert.deepEqual(JSON.parse(fs.readFileSync(f, 'utf8')), { v: 2 });
  assert.deepEqual(JSON.parse(fs.readFileSync(`${f}.bak`, 'utf8')), { v: 1 });
  assert.equal(fs.existsSync(`${f}.tmp`), false);
});

test('se o principal estiver corrompido, usa o .bak', () => {
  const f = path.join(tmpDir(), 'd.json');
  fs.writeFileSync(f, '{quebrado');
  fs.writeFileSync(`${f}.bak`, '{"ok":true}');
  assert.deepEqual(new JsonStore(f, {}).load(), { ok: true });
});
