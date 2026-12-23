import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase } from '../src/main/db/database.js';
import { createRepo } from '../src/main/db/repo.js';
import { dailyBackup, exportCopy, validateCopy, restoreCopy } from '../src/main/db/backups.js';
import { buildBoard } from '../src/renderer/js/core/model.js';
import { SAMPLE_BOARD } from '../src/main/sample-board.js';
import { MIGRATIONS } from '../src/main/db/migrations.js';

const setup = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trilho-bk-'));
  const dbFile = path.join(dir, 'trilho.db');
  const db = openDatabase(dbFile);
  const repo = createRepo(db);
  const { board, cards } = buildBoard(SAMPLE_BOARD);
  repo.createBoardTree(board, cards);
  return { dir, dbFile, db, repo, board };
};

test('uma cópia por dia e só as 7 mais recentes', async () => {
  const { dir, db } = setup();
  const bk = path.join(dir, 'backups');
  for (let d = 1; d <= 10; d++) await dailyBackup(db, bk, { date: new Date(2026, 11, d) });
  assert.equal(await dailyBackup(db, bk, { date: new Date(2026, 11, 10) }), null, 'mesmo dia não duplica');
  const files = fs.readdirSync(bk).sort();
  assert.equal(files.length, 7);
  assert.equal(files[0], 'trilho-2026-12-04.db');
  assert.equal(validateCopy(path.join(bk, files[6])).ok, true);
});

test('exportar, validar e restaurar guardando o banco atual antes', async () => {
  const s = setup();
  const { dir, dbFile, board } = s;
  let db = s.db;
  let r = s.repo;
  const copy = path.join(dir, 'minha-copia.db');
  await exportCopy(db, copy);
  assert.deepEqual(validateCopy(copy), { ok: true, version: MIGRATIONS.at(-1).version, boards: 1 });

  r.deleteBoard(board.id);
  assert.equal(r.counts().boards, 0);
  const out = await restoreCopy({
    src: copy, dbFile, backupsDir: path.join(dir, 'backups'), db,
    closeDb: () => db.close(),
    openDb: () => { db = openDatabase(dbFile); r = createRepo(db); },
  });
  assert.equal(r.counts().boards, 1);
  assert.equal(fs.existsSync(out.safety), true);
  assert.equal(validateCopy(out.safety).boards, 0, 'a cópia de segurança tem o estado de antes de restaurar');
});

test('arquivo que não é do Trilho é recusado', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trilho-bk-'));
  const f = path.join(dir, 'x.db');
  fs.writeFileSync(f, 'isto não é um banco');
  assert.equal(validateCopy(f).ok, false);
});
