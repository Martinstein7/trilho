import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase, migrate, userVersion, transaction } from '../src/main/db/database.js';
import { MIGRATIONS } from '../src/main/db/migrations.js';

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'trilho-db-')), 'trilho.db');

test('abre com WAL, foreign_keys e versão do schema', () => {
  const db = openDatabase(tmp());
  assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  assert.equal(userVersion(db), MIGRATIONS.at(-1).version);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
  for (const t of ['boards', 'lessons', 'materials', 'notes', 'chat_messages', 'questions', 'attempts', 'reinforcements', 'cards', 'card_reviews', 'study_sessions', 'settings', 'search_index']) {
    assert.ok(tables.includes(t), `falta a tabela ${t}`);
  }
});

test('migrar de novo não faz nada', () => {
  const file = tmp();
  openDatabase(file).close();
  const db = openDatabase(file);
  assert.equal(userVersion(db), MIGRATIONS.at(-1).version);
});

test('migração com erro é desfeita e não muda a versão', () => {
  const db = new DatabaseSync(':memory:');
  const bad = [{ version: 1, sql: 'CREATE TABLE a (x); CREATE TABLE a (y);' }];
  assert.throws(() => migrate(db, bad));
  assert.equal(userVersion(db), 0);
  assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name = 'a'").get().n, 0);
});

test('banco de versão mais nova é recusado', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA user_version = 999');
  assert.throws(() => migrate(db), /versão mais nova/);
});

test('transação desfaz em erro', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE t (x)');
  assert.throws(() => transaction(db, () => { db.prepare('INSERT INTO t VALUES (?)').run(1); throw new Error('x'); }));
  assert.equal(db.prepare('SELECT count(*) n FROM t').get().n, 0);
});
