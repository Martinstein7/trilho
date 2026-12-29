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

test('banco da versão 1 com dados sobe para a última sem perder nada', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db, [MIGRATIONS[0]]);
  db.prepare("INSERT INTO boards (id, title, color, created_at) VALUES ('b', 'Quadro', '#000000', 'x')").run();
  db.prepare("INSERT INTO lessons (id, board_id, position, title) VALUES ('l', 'b', 0, 'Aula')").run();
  db.prepare("INSERT INTO materials (id, lesson_id, type, title) VALUES ('m', 'l', 'pdf', 'Apostila')").run();
  migrate(db);
  assert.equal(userVersion(db), MIGRATIONS.at(-1).version);
  const m = db.prepare("SELECT title, content_text, content_status, no_ai FROM materials WHERE id = 'm'").get();
  assert.deepEqual({ ...m }, { title: 'Apostila', content_text: '', content_status: '', no_ai: 0 });
  db.prepare("UPDATE materials SET content_text = 'fotossíntese clorofila' WHERE id = 'm'").run();
  const hit = db.prepare("SELECT ref_id FROM search_index WHERE search_index MATCH 'fotossintese'").all();
  assert.deepEqual(hit.map((r) => r.ref_id), ['m']);
});

test('banco da versão 2 ganha respostas e ponto dos cartões', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db, MIGRATIONS.slice(0, 2));
  db.prepare("INSERT INTO boards (id, title, color, created_at) VALUES ('b', 'Quadro', '#000000', 'x')").run();
  db.prepare("INSERT INTO lessons (id, board_id, position, title) VALUES ('l', 'b', 0, 'Aula')").run();
  db.prepare("INSERT INTO cards (id, board_id, lesson_id, front, back) VALUES ('c', 'b', 'l', 'F', 'V')").run();
  migrate(db);
  assert.equal(db.prepare("SELECT point FROM cards WHERE id = 'c'").get().point, '');
  db.prepare("INSERT INTO answers (lesson_id, point, correct, source, created_at) VALUES ('l', 'p', 0, 'quiz', 'x')").run();
  db.prepare("DELETE FROM lessons WHERE id = 'l'").run();
  assert.equal(db.prepare('SELECT count(*) AS n FROM answers').get().n, 0);
});
test('banco da versão 3 ganha origem dos cartões e grifos', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db, MIGRATIONS.slice(0, 3));
  db.prepare("INSERT INTO boards (id, title, color, created_at) VALUES ('b', 'Quadro', '#000000', 'x')").run();
  db.prepare("INSERT INTO lessons (id, board_id, position, title) VALUES ('l', 'b', 0, 'Aula')").run();
  db.prepare("INSERT INTO materials (id, lesson_id, type, title) VALUES ('m', 'l', 'pdf', 'Apostila')").run();
  db.prepare("INSERT INTO cards (id, board_id, lesson_id, front, back) VALUES ('c', 'b', 'l', 'F', 'V')").run();
  migrate(db);
  assert.equal(db.prepare("SELECT source FROM cards WHERE id = 'c'").get().source, 'ai');
  db.prepare("INSERT INTO highlights (id, lesson_id, material_id, page, text, created_at) VALUES ('h', 'l', 'm', 1, 'trecho', 'x')").run();
  db.prepare("DELETE FROM materials WHERE id = 'm'").run();
  assert.equal(db.prepare('SELECT count(*) AS n FROM highlights').get().n, 0);
});
