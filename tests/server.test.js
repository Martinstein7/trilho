import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../src/main/server.js';

test('serve arquivos montados e bloqueia fuga de pasta', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trilho-srv-'));
  const ui = path.join(dir, 'ui');
  const files = path.join(dir, 'files');
  fs.mkdirSync(ui);
  fs.mkdirSync(files);
  fs.writeFileSync(path.join(ui, 'index.html'), '<h1>oi</h1>');
  fs.writeFileSync(path.join(files, 'a.pdf'), '%PDF');
  fs.writeFileSync(path.join(dir, 'segredo.txt'), 'x');
  const { server, port } = await startServer({ '/': ui, '/arquivos/': files });
  try {
    const base = `http://127.0.0.1:${port}`;
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-type'), /text\/html/);
    const pdf = await fetch(`${base}/arquivos/a.pdf`);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    const escape = await fetch(`${base}/%2e%2e/segredo.txt`);
    assert.notEqual(escape.status, 200);
    assert.equal((await fetch(`${base}/nada.js`)).status, 404);
    assert.equal((await fetch(`${base}/`, { method: 'POST' })).status, 405);
  } finally {
    server.close();
  }
});
