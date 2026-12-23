// Abertura do banco SQLite (node:sqlite), pragmas, migrações e transações.
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from './migrations.js';

export function openDatabase(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 3000;');
  db.exec('PRAGMA synchronous = NORMAL;');
  migrate(db);
  return db;
}

export function userVersion(db) {
  return db.prepare('PRAGMA user_version').get().user_version;
}

// Aplica, em ordem, as migrações ainda não aplicadas. Cada uma em sua transação.
export function migrate(db, migrations = MIGRATIONS) {
  const current = userVersion(db);
  const latest = Math.max(0, ...migrations.map((m) => m.version));
  if (current > latest) throw new Error(`O banco é de uma versão mais nova do Trilho (schema ${current}). Atualize o app.`);
  for (const m of [...migrations].sort((a, b) => a.version - b.version)) {
    if (m.version <= current) continue;
    transaction(db, () => {
      if (m.sql) db.exec(m.sql);
      if (m.up) m.up(db);
      // PRAGMA não aceita parâmetro; a versão é um número inteiro vindo do código.
      db.exec(`PRAGMA user_version = ${Number.parseInt(m.version, 10)}`);
    });
  }
}

// Executa fn numa transação; desfaz tudo se algo falhar.
export function transaction(db, fn) {
  if (db.isTransaction) return fn();
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
