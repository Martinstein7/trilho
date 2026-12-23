// Cópias de segurança do banco com a função backup do node:sqlite.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';
import { MIGRATIONS } from './migrations.js';

const DAILY = /^trilho-(\d{4}-\d{2}-\d{2})\.db$/;

const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Uma cópia por dia; mantém as `keep` mais recentes. Devolve o caminho criado ou null.
export async function dailyBackup(db, dir, { keep = 7, date = new Date() } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `trilho-${today(date)}.db`);
  let created = null;
  if (!fs.existsSync(file)) {
    await backup(db, `${file}.tmp`);
    fs.renameSync(`${file}.tmp`, file);
    created = file;
  }
  const daily = fs.readdirSync(dir).filter((f) => DAILY.test(f)).sort().reverse();
  for (const old of daily.slice(keep)) fs.rmSync(path.join(dir, old), { force: true });
  return created;
}

export async function exportCopy(db, dest) {
  const tmp = `${dest}.tmp`;
  await backup(db, tmp);
  fs.renameSync(tmp, dest);
  return dest;
}

// Confere se um arquivo é um banco do Trilho íntegro e compatível.
export function validateCopy(file) {
  let db;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    const version = db.prepare('PRAGMA user_version').get().user_version;
    const latest = Math.max(...MIGRATIONS.map((m) => m.version));
    if (version < 1) return { ok: false, reason: 'O arquivo não é uma cópia do Trilho.' };
    if (version > latest) return { ok: false, reason: 'A cópia é de uma versão mais nova do Trilho.' };
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
    if (!['boards', 'lessons', 'cards', 'settings'].every((t) => tables.includes(t))) return { ok: false, reason: 'O arquivo não é uma cópia do Trilho.' };
    const integrity = db.prepare('PRAGMA integrity_check').get();
    if (Object.values(integrity)[0] !== 'ok') return { ok: false, reason: 'A cópia está corrompida.' };
    const boards = db.prepare('SELECT count(*) AS n FROM boards').get().n;
    return { ok: true, version, boards };
  } catch {
    return { ok: false, reason: 'Não foi possível abrir o arquivo como banco do Trilho.' };
  } finally {
    db?.close();
  }
}

// Restaura: valida, guarda o banco atual em backups/ e copia a cópia por cima.
// closeDb/openDb são do chamador, que é quem segura a conexão aberta.
export async function restoreCopy({ src, dbFile, backupsDir, db, closeDb, openDb }) {
  const check = validateCopy(src);
  if (!check.ok) throw new Error(check.reason);
  fs.mkdirSync(backupsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safety = path.join(backupsDir, `antes-de-restaurar-${stamp}.db`);
  await backup(db, safety);
  closeDb();
  for (const suffix of ['-wal', '-shm']) fs.rmSync(`${dbFile}${suffix}`, { force: true });
  fs.copyFileSync(src, `${dbFile}.tmp`);
  fs.renameSync(`${dbFile}.tmp`, dbFile);
  openDb();
  return { safety, boards: check.boards };
}
