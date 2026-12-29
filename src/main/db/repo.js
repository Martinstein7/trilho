// Operações do banco usadas pela interface. Sempre com parâmetros, nunca SQL montado com texto.
import { transaction } from './database.js';

const now = () => new Date().toISOString();
const json = (v, fallback = []) => JSON.stringify(v ?? fallback);
const parse = (s, fallback) => {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
};
const str = (v, max = 2_000_000) => String(v ?? '').slice(0, max);
const int = (v) => (v == null || v === '' ? null : Math.round(Number(v)));
const bool = (v) => (v ? 1 : 0);
const CARD_SOURCES = new Set(['ai', 'user', 'highlight']);

export function createRepo(db) {
  const stmts = new Map();
  const q = (sql) => {
    if (!stmts.has(sql)) stmts.set(sql, db.prepare(sql));
    return stmts.get(sql);
  };
  const tx = (fn) => transaction(db, fn);

  // ---------- leitura ----------
  function loadAll() {
    const boards = q('SELECT * FROM boards ORDER BY position, created_at').all().map((b) => ({
      id: b.id, title: b.title, level: b.level, goal: b.goal, minutesPerSession: b.minutes_per_session,
      color: b.color, sample: !!b.sample, createdAt: b.created_at, lessons: [],
    }));
    const byBoard = new Map(boards.map((b) => [b.id, b]));
    const lessons = new Map();
    for (const l of q('SELECT * FROM lessons ORDER BY board_id, position').all()) {
      const lesson = {
        id: l.id, title: l.title, objective: l.objective, keyPoints: parse(l.key_points, []), content: l.content,
        materials: [], quiz: null, notes: '', chat: [], attempts: [], reinforcement: null,
        done: !!l.done, forced: !!l.forced, bestPercent: l.best_percent ?? undefined, searchFailed: !!l.search_failed,
      };
      lessons.set(l.id, lesson);
      byBoard.get(l.board_id)?.lessons.push(lesson);
    }
    const reinforcements = new Map();
    for (const r of q('SELECT * FROM reinforcements ORDER BY created_at').all()) {
      const rf = { id: r.id, content: r.content, points: parse(r.points, []), materials: [], createdAt: r.created_at, dismissed: !!r.dismissed };
      reinforcements.set(r.id, rf);
      const l = lessons.get(r.lesson_id);
      if (l) l.reinforcement = rf; // o mais recente vence
    }
    for (const m of q('SELECT * FROM materials ORDER BY lesson_id, position').all()) {
      const mat = materialOut(m);
      if (m.reinforcement_id) reinforcements.get(m.reinforcement_id)?.materials.push(mat);
      else lessons.get(m.lesson_id)?.materials.push(mat);
    }
    for (const n of q('SELECT lesson_id, text FROM notes').all()) {
      const l = lessons.get(n.lesson_id);
      if (l) l.notes = n.text;
    }
    for (const c of q('SELECT lesson_id, role, text FROM chat_messages ORDER BY id').all()) lessons.get(c.lesson_id)?.chat.push({ role: c.role, text: c.text });
    for (const x of q('SELECT * FROM questions ORDER BY lesson_id, position').all()) {
      const l = lessons.get(x.lesson_id);
      if (!l) continue;
      (l.quiz ||= []).push({ question: x.question, options: parse(x.options, []), answer: x.answer, explanation: x.explanation, point: x.point });
    }
    for (const a of q('SELECT * FROM attempts ORDER BY id').all()) {
      lessons.get(a.lesson_id)?.attempts.push({ kind: a.kind, percent: a.percent, passed: !!a.passed, forced: !!a.forced, date: a.created_at });
    }
    const cards = q('SELECT * FROM cards').all().map((c) => ({
      id: c.id, boardId: c.board_id, lessonId: c.lesson_id, front: c.front, back: c.back, point: c.point, source: c.source, due: c.due,
      interval: c.interval, ease: c.ease, reps: c.reps, lapses: c.lapses, ...(c.last_review ? { lastReview: c.last_review } : {}),
    }));
    const settings = getSettings();
    const lastBoardId = settings.lastBoardId ?? null;
    delete settings.lastBoardId;
    return { version: 2, settings, boards, cards, lastBoardId };
  }

  function materialOut(m) {
    return { id: m.id, type: m.type, title: m.title, url: m.url, file: m.file, text: m.text, note: m.note, starter: !!m.starter, reason: m.reason, source: m.source, noAi: !!m.no_ai };
  }

  function counts() {
    const c = (t) => q(`SELECT count(*) AS n FROM ${t}`).get().n;
    return { boards: c('boards'), lessons: c('lessons'), cards: c('cards'), materials: c('materials') };
  }

  // ---------- quadros ----------
  function saveBoard(b) {
    const pos = q('SELECT position FROM boards WHERE id = ?').get(b.id)?.position ?? (q('SELECT coalesce(max(position), -1) + 1 AS p FROM boards').get().p);
    q(`INSERT INTO boards (id, title, level, goal, minutes_per_session, color, sample, position, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET title = excluded.title, level = excluded.level, goal = excluded.goal,
         minutes_per_session = excluded.minutes_per_session, color = excluded.color, sample = excluded.sample`)
      .run(str(b.id, 80), str(b.title, 500), str(b.level, 80), str(b.goal, 2000), int(b.minutesPerSession) ?? 25, str(b.color, 20), bool(b.sample), pos, b.createdAt || now());
  }

  function deleteBoard(id) {
    q('DELETE FROM boards WHERE id = ?').run(str(id, 80));
  }

  // Quadro completo com aulas, materiais, anotações, conversa, perguntas, tentativas, reforço e cartões.
  function createBoardTree(board, cards = []) {
    return tx(() => {
      saveBoard(board);
      board.lessons.forEach((l, i) => insertLessonTree(board.id, l, i));
      saveCards(cards);
    });
  }

  function insertLessonTree(boardId, l, position) {
    saveLesson(boardId, l, position);
    setMaterials(l.id, l.materials || []);
    if (l.notes) saveNote(l.id, l.notes);
    for (const m of l.chat || []) addChat(l.id, m.role, m.text);
    if (l.quiz?.length) setQuiz(l.id, l.quiz);
    for (const a of l.attempts || []) {
      q('INSERT INTO attempts (lesson_id, kind, percent, passed, forced, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(l.id, str(a.kind || 'quiz', 20), int(a.percent), bool(a.passed), bool(a.forced), a.date || now());
    }
    if (l.reinforcement?.content) setReinforcement(l.id, l.reinforcement);
  }

  // ---------- aulas ----------
  function saveLesson(boardId, l, position) {
    q(`INSERT INTO lessons (id, board_id, position, title, objective, key_points, content, done, forced, best_percent, search_failed)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET position = excluded.position, title = excluded.title, objective = excluded.objective,
         key_points = excluded.key_points, content = excluded.content, done = excluded.done, forced = excluded.forced,
         best_percent = excluded.best_percent, search_failed = excluded.search_failed`)
      .run(str(l.id, 80), str(boardId, 80), int(position) ?? 0, str(l.title, 500), str(l.objective, 4000), json(l.keyPoints), str(l.content),
        bool(l.done), bool(l.forced), int(l.bestPercent), bool(l.searchFailed));
  }

  function reorderLessons(boardId, ids) {
    tx(() => ids.forEach((id, i) => q('UPDATE lessons SET position = ? WHERE id = ? AND board_id = ?').run(i, str(id, 80), str(boardId, 80))));
  }

  function deleteLesson(id) {
    q('DELETE FROM lessons WHERE id = ?').run(str(id, 80));
  }

  // ---------- materiais ----------
  function upsertMaterial(lessonId, m, position, reinforcementId = null) {
    // O texto extraído (content_*) não vem da interface e nunca é sobrescrito aqui.
    q(`INSERT INTO materials (id, lesson_id, reinforcement_id, position, type, title, url, file, text, note, starter, reason, source, no_ai)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET position = excluded.position, type = excluded.type, title = excluded.title, url = excluded.url,
         file = excluded.file, text = excluded.text, note = excluded.note, starter = excluded.starter, reason = excluded.reason, source = excluded.source,
         no_ai = excluded.no_ai`)
      .run(str(m.id, 80), str(lessonId, 80), reinforcementId, position, str(m.type, 20), str(m.title, 1000), str(m.url, 4000), str(m.file, 300),
        str(m.text), str(m.note, 2000), bool(m.starter), str(m.reason, 2000), str(m.source || 'user', 20), bool(m.noAi));
  }

  // Grava a lista de materiais da aula na ordem dada e remove os que saíram.
  function setMaterials(lessonId, materials) {
    tx(() => {
      const keep = new Set(materials.map((m) => m.id));
      for (const r of q('SELECT id FROM materials WHERE lesson_id = ? AND reinforcement_id IS NULL').all(lessonId)) {
        if (!keep.has(r.id)) q('DELETE FROM materials WHERE id = ?').run(r.id);
      }
      materials.forEach((m, i) => upsertMaterial(lessonId, m, i));
    });
  }

  // Materiais da aula com o conteúdo que a IA pode ler (só no processo principal).
  function materialsForAi(lessonId) {
    return q(`SELECT id, type, title, url, file, text, no_ai AS noAi, content_text AS contentText, content_status AS contentStatus, content_pages AS contentPages
              FROM materials WHERE lesson_id = ? AND reinforcement_id IS NULL ORDER BY position`).all(str(lessonId, 80))
      .map((m) => ({ ...m, noAi: !!m.noAi }));
  }

  function setMaterialContent(id, { text = '', status, pages = null }) {
    q('UPDATE materials SET content_text = ?, content_status = ?, content_pages = ? WHERE id = ?').run(str(text, 2_000_000), str(status, 20), int(pages), str(id, 80));
  }

  // ---------- anotações e conversa ----------
  function saveNote(lessonId, text) {
    q(`INSERT INTO notes (lesson_id, text, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(lesson_id) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at`).run(str(lessonId, 80), str(text), now());
  }

  function addChat(lessonId, role, text) {
    q('INSERT INTO chat_messages (lesson_id, role, text, created_at) VALUES (?, ?, ?, ?)').run(str(lessonId, 80), role === 'user' ? 'user' : 'model', str(text, 200_000), now());
  }

  // ---------- perguntas, tentativas e reforço ----------
  function setQuiz(lessonId, questions) {
    tx(() => {
      q('DELETE FROM questions WHERE lesson_id = ?').run(lessonId);
      questions.forEach((x, i) => q('INSERT INTO questions (lesson_id, position, question, options, answer, explanation, point) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(str(lessonId, 80), i, str(x.question, 4000), json(x.options), int(x.answer) ?? 0, str(x.explanation, 4000), str(x.point, 2000)));
    });
  }

  function setLessonProgress(lessonId, { done, forced, bestPercent }) {
    q('UPDATE lessons SET done = ?, forced = ?, best_percent = ? WHERE id = ?').run(bool(done), bool(forced), int(bestPercent), str(lessonId, 80));
  }

  function recordAttempt(lessonId, attempt, progress) {
    tx(() => {
      q('INSERT INTO attempts (lesson_id, kind, percent, passed, forced, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(str(lessonId, 80), str(attempt.kind || 'quiz', 20), int(attempt.percent), bool(attempt.passed), bool(attempt.forced), attempt.date || now());
      insertAnswers(lessonId, attempt.answers, attempt.kind || 'quiz', attempt.date);
      setLessonProgress(lessonId, progress);
    });
  }

  // Respostas por ponto essencial: [{ point, correct }].
  function insertAnswers(lessonId, answers, source, date) {
    if (!Array.isArray(answers)) return;
    const at = date || now();
    for (const a of answers.slice(0, 50)) {
      q('INSERT INTO answers (lesson_id, point, correct, source, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(str(lessonId, 80), str(a?.point, 300), bool(a?.correct), str(source, 20), at);
    }
  }

  // Treino de um ponto fraco: só guarda as respostas, não mexe no progresso da aula.
  function recordPractice(lessonId, answers) {
    tx(() => insertAnswers(lessonId, answers, 'weak'));
  }

  // Tudo o que a tela de progresso precisa desde uma data (ISO).
  function progressData(sinceIso) {
    const since = str(sinceIso, 40);
    return {
      sessions: q('SELECT board_id AS boardId, focused_minutes AS minutes, started_at AS at FROM study_sessions WHERE started_at >= ? ORDER BY started_at').all(since),
      answers: q('SELECT lesson_id AS lessonId, point, correct, source, created_at AS at FROM answers WHERE created_at >= ? ORDER BY created_at').all(since)
        .map((a) => ({ ...a, correct: !!a.correct })),
      reviews: q(`SELECT c.lesson_id AS lessonId, c.point, c.id AS cardId, r.rating, r.reviewed_at AS at
                 FROM card_reviews r JOIN cards c ON c.id = r.card_id WHERE r.reviewed_at >= ? ORDER BY r.reviewed_at`).all(since),
      attempts: q('SELECT lesson_id AS lessonId, kind, percent, passed, forced, created_at AS at FROM attempts WHERE created_at >= ? ORDER BY created_at').all(since)
        .map((a) => ({ ...a, passed: !!a.passed, forced: !!a.forced })),
    };
  }

  function setReinforcement(lessonId, rf) {
    tx(() => {
      q('DELETE FROM reinforcements WHERE lesson_id = ?').run(lessonId);
      if (!rf) return;
      const id = rf.id || `rf_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      q('INSERT INTO reinforcements (id, lesson_id, content, points, dismissed, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, str(lessonId, 80), str(rf.content), json(rf.points), bool(rf.dismissed), rf.createdAt || now());
      (rf.materials || []).forEach((m, i) => upsertMaterial(lessonId, m, i, id));
      return id;
    });
  }

  function setReinforcementDismissed(lessonId, dismissed) {
    q('UPDATE reinforcements SET dismissed = ? WHERE lesson_id = ?').run(bool(dismissed), str(lessonId, 80));
  }

  // ---------- cartões ----------
  function saveCards(cards) {
    tx(() => {
      for (const c of cards) {
        q(`INSERT INTO cards (id, board_id, lesson_id, front, back, point, due, interval, ease, reps, lapses, last_review, source)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET front = excluded.front, back = excluded.back, point = excluded.point, source = excluded.source, due = excluded.due, interval = excluded.interval,
             ease = excluded.ease, reps = excluded.reps, lapses = excluded.lapses, last_review = excluded.last_review`)
          .run(str(c.id, 80), str(c.boardId, 80), str(c.lessonId, 80), str(c.front, 4000), str(c.back, 8000), str(c.point, 300), c.due ?? null,
            int(c.interval) ?? 0, Number(c.ease) || 2.5, int(c.reps) ?? 0, int(c.lapses) ?? 0, c.lastReview ?? null, CARD_SOURCES.has(c.source) ? c.source : 'ai');
      }
    });
  }

  function deleteCard(id) {
    q('DELETE FROM cards WHERE id = ?').run(str(id, 80));
  }

  // ---------- grifos ----------
  function highlightsFor(materialId) {
    return q('SELECT id, lesson_id AS lessonId, material_id AS materialId, page, text, rects, created_at AS createdAt FROM highlights WHERE material_id = ? ORDER BY page, created_at')
      .all(str(materialId, 80)).map((r) => ({ ...r, rects: parse(r.rects, []) }));
  }

  function saveHighlight(hl) {
    const rects = (Array.isArray(hl.rects) ? hl.rects : []).slice(0, 200)
      .map((r) => [r[0], r[1], r[2], r[3]].map((n) => Math.min(1, Math.max(0, Number(n) || 0))));
    q(`INSERT INTO highlights (id, lesson_id, material_id, page, text, rects, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET text = excluded.text, rects = excluded.rects`)
      .run(str(hl.id, 80), str(hl.lessonId, 80), str(hl.materialId, 80), int(hl.page) ?? 1, str(hl.text, 8000), JSON.stringify(rects), hl.createdAt || now());
  }

  function deleteHighlight(id) {
    q('DELETE FROM highlights WHERE id = ?').run(str(id, 80));
  }

  function reviewCard(card, rating) {
    tx(() => {
      saveCards([card]);
      q('INSERT INTO card_reviews (card_id, rating, reviewed_at, interval, due) VALUES (?, ?, ?, ?, ?)')
        .run(str(card.id, 80), rating, now(), int(card.interval) ?? 0, str(card.due, 20));
    });
  }

  // Cartões que vencem até o dia (AAAA-MM-DD), para o lembrete.
  function dueCount(today) {
    return q('SELECT count(*) AS n FROM cards WHERE due IS NOT NULL AND due <= ?').get(str(today, 10)).n;
  }

  // ---------- ajustes ----------
  function getSettings() {
    const out = {};
    for (const r of q('SELECT key, value FROM settings').all()) out[r.key] = parse(r.value, null);
    return out;
  }

  function setSetting(key, value) {
    q('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(str(key, 100), JSON.stringify(value ?? null));
  }

  // ---------- sessões de estudo ----------
  function startSession({ boardId, lessonId, technique, plannedMinutes }) {
    const r = q('INSERT INTO study_sessions (board_id, lesson_id, technique, planned_minutes, started_at) VALUES (?, ?, ?, ?, ?)')
      .run(boardId ?? null, lessonId ?? null, str(technique, 20), Number(plannedMinutes) || 0, now());
    return Number(r.lastInsertRowid);
  }

  function endSession(id, focusedMinutes) {
    q('UPDATE study_sessions SET focused_minutes = ?, ended_at = ? WHERE id = ?').run(Math.max(0, Number(focusedMinutes) || 0), now(), int(id));
  }

  // Minutos focados desde uma data (ISO).
  function studyMinutesSince(sinceIso) {
    return q('SELECT coalesce(sum(focused_minutes), 0) AS m, count(*) AS n FROM study_sessions WHERE started_at >= ?').get(str(sinceIso, 40));
  }

  // ---------- busca ----------
  // Cada palavra vira um termo entre aspas com prefixo (*), para não interpretar sintaxe do FTS.
  function search(text, limit = 20) {
    const terms = String(text || '').normalize('NFC').match(/[\p{L}\p{N}]+/gu) || [];
    if (!terms.length) return [];
    const match = terms.slice(0, 8).map((t) => `"${t.replace(/"/g, '')}"*`).join(' ');
    return q(`SELECT s.kind, s.ref_id AS refId, s.lesson_id AS lessonId, l.board_id AS boardId, l.title AS lessonTitle, b.title AS boardTitle,
                     s.title, snippet(search_index, 4, '[', ']', '…', 12) AS snippet
              FROM search_index s
              JOIN lessons l ON l.id = s.lesson_id
              JOIN boards b ON b.id = l.board_id
              WHERE search_index MATCH ?
              ORDER BY rank LIMIT ?`).all(match, Math.min(50, int(limit) || 20));
  }

  return {
    loadAll, counts, createBoardTree, saveBoard, deleteBoard, saveLesson, reorderLessons, deleteLesson,
    setMaterials, materialsForAi, setMaterialContent, saveNote, addChat, setQuiz, recordAttempt, setLessonProgress, setReinforcement, setReinforcementDismissed,
    saveCards, reviewCard, getSettings, setSetting, startSession, endSession, studyMinutesSince, search,
    recordPractice, progressData, dueCount, deleteCard, highlightsFor, saveHighlight, deleteHighlight,
  };
}
