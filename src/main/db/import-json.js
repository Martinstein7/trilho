// Importação única dos dados da versão 0.1 (trilho-dados.json) para o SQLite.
// Tudo numa transação: se as contagens não baterem, nada é gravado. O JSON nunca é apagado.
import fs from 'node:fs';
import { transaction } from './database.js';

export class ImportError extends Error {}

export function readJsonData(file) {
  for (const f of [file, `${file}.bak`]) {
    if (!fs.existsSync(f)) continue;
    try {
      return JSON.parse(fs.readFileSync(f, 'utf8'));
    } catch {
      // tenta o backup
    }
  }
  return null;
}

export function importData(db, repo, data) {
  const boards = Array.isArray(data?.boards) ? data.boards : [];
  const boardIds = new Set(boards.map((b) => b.id));
  const lessonIds = new Set(boards.flatMap((b) => (b.lessons || []).map((l) => l.id)));
  // Cartões órfãos (de quadros ou aulas apagados) não entram.
  const cards = (data?.cards || []).filter((c) => boardIds.has(c.boardId) && lessonIds.has(c.lessonId));
  const expected = { boards: boards.length, lessons: lessonIds.size, cards: cards.length };
  const allLessons = boards.flatMap((b) => b.lessons || []);
  if (boardIds.size !== boards.length || lessonIds.size !== allLessons.length) throw new ImportError('Os dados antigos têm ids repetidos; nada foi importado.');

  transaction(db, () => {
    const before = repo.counts();
    if (before.boards || before.lessons || before.cards) throw new ImportError('O banco já tem dados; a importação foi cancelada para não misturar.');
    boards.forEach((b) => repo.createBoardTree({ ...b, lessons: b.lessons || [] }, []));
    repo.saveCards(cards);
    for (const [k, v] of Object.entries(data?.settings || {})) repo.setSetting(k, v);
    if (data?.lastBoardId) repo.setSetting('lastBoardId', data.lastBoardId);
    repo.setSetting('importedFromJson', new Date().toISOString());
    const after = repo.counts();
    for (const k of ['boards', 'lessons', 'cards']) {
      if (after[k] !== expected[k]) throw new ImportError(`Contagem diferente em ${k}: esperado ${expected[k]}, gravado ${after[k]}.`);
    }
  });
  return expected;
}

// Renomeia o JSON importado (e o .bak) para não importar de novo. Nunca apaga.
export function markImported(file) {
  const target = file.replace(/\.json$/, '.importado.json');
  if (fs.existsSync(file)) fs.renameSync(file, target);
  if (fs.existsSync(`${file}.bak`)) fs.renameSync(`${file}.bak`, `${target}.bak`);
  return target;
}
