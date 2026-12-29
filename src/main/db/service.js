// Serviço de dados do processo principal: abre o banco, importa a 0.1, semeia o exemplo,
// faz a cópia diária e expõe só as operações permitidas para a interface.
import fs from 'node:fs';
import path from 'node:path';
import { openDatabase } from './database.js';
import { createRepo } from './repo.js';
import { importData, markImported, readJsonData } from './import-json.js';
import { dailyBackup, exportCopy, restoreCopy, validateCopy } from './backups.js';

// Operações que a interface pode pedir, com o número de argumentos esperado.
const OPS = {
  saveBoard: 1, deleteBoard: 1, createBoardTree: 2, saveLesson: 3, reorderLessons: 2, deleteLesson: 1,
  setMaterials: 2, saveNote: 2, addChat: 3, setQuiz: 2, recordAttempt: 3, setLessonProgress: 2,
  setReinforcement: 2, setReinforcementDismissed: 2, saveCards: 1, reviewCard: 2, setSetting: 2,
  startSession: 1, endSession: 2, studyMinutesSince: 1, search: 1,
  recordPractice: 2, progressData: 1,
  deleteCard: 1, highlightsFor: 1, saveHighlight: 1, deleteHighlight: 1,
};

export function createDataService({ userData, sampleBoard, buildBoard }) {
  const dbFile = path.join(userData, 'trilho.db');
  const jsonFile = path.join(userData, 'trilho-dados.json');
  const backupsDir = path.join(userData, 'backups');
  let db;
  let repo;
  const open = () => {
    db = openDatabase(dbFile);
    repo = createRepo(db);
  };

  // Primeira abertura: importa a 0.1 ou cria o quadro de exemplo. Devolve um aviso, se houver.
  function init() {
    open();
    const empty = repo.counts().boards === 0;
    const settings = repo.getSettings();
    if (!empty || settings.seeded) return null;
    const json = fs.existsSync(jsonFile) || fs.existsSync(`${jsonFile}.bak`) ? readJsonData(jsonFile) : null;
    if (json?.boards) {
      try {
        const c = importData(db, repo, json);
        const renamed = markImported(jsonFile);
        repo.setSetting('seeded', true);
        return { kind: 'imported', message: `Seus dados foram migrados para o novo banco: ${c.boards} quadros, ${c.lessons} aulas e ${c.cards} cartões. O arquivo antigo foi guardado como ${path.basename(renamed)}.` };
      } catch (e) {
        return { kind: 'import-failed', message: `Não foi possível migrar seus dados antigos (${e.message}). Nada foi alterado: o arquivo trilho-dados.json continua intacto.` };
      }
    }
    seedSample();
    return null;
  }

  function seedSample() {
    const { board, cards } = buildBoard(sampleBoard);
    repo.createBoardTree(board, cards);
    repo.setSetting('lastBoardId', board.id);
    repo.setSetting('seeded', true);
  }

  function run(op, args) {
    if (!Object.hasOwn(OPS, op)) throw new Error(`Operação desconhecida: ${op}`);
    if (!Array.isArray(args) || args.length > OPS[op]) throw new Error(`Argumentos inválidos para ${op}`);
    return repo[op](...args);
  }

  return {
    init,
    seedSample,
    loadAll: () => repo.loadAll(),
    getSettings: () => repo.getSettings(),
    run,
    // Só para o processo principal (ex.: texto extraído de PDFs); a interface não chega aqui.
    internal: (op, args) => repo[op](...args),
    dailyBackup: () => dailyBackup(db, backupsDir).catch((e) => console.error('Falha na cópia diária:', e)),
    exportCopy: (dest) => exportCopy(db, dest),
    validateCopy,
    restoreCopy: (src) => restoreCopy({ src, dbFile, backupsDir, db, closeDb: () => db.close(), openDb: open }),
    close: () => db?.close(),
    paths: { dbFile, jsonFile, backupsDir },
  };
}
