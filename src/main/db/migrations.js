// Migrações numeradas do banco. A versão fica em PRAGMA user_version.
// Cada migração roda numa transação; nunca edite uma migração já publicada, crie outra.

export const MIGRATIONS = [
  {
    version: 1,
    name: 'schema inicial',
    sql: `
      CREATE TABLE boards (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        level TEXT NOT NULL DEFAULT '',
        goal TEXT NOT NULL DEFAULT '',
        minutes_per_session INTEGER NOT NULL DEFAULT 25,
        color TEXT NOT NULL,
        sample INTEGER NOT NULL DEFAULT 0,
        position INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE lessons (
        id TEXT PRIMARY KEY,
        board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        title TEXT NOT NULL,
        objective TEXT NOT NULL DEFAULT '',
        key_points TEXT NOT NULL DEFAULT '[]',
        content TEXT NOT NULL DEFAULT '',
        done INTEGER NOT NULL DEFAULT 0,
        forced INTEGER NOT NULL DEFAULT 0,
        best_percent INTEGER,
        search_failed INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX lessons_board ON lessons(board_id, position);

      CREATE TABLE reinforcements (
        id TEXT PRIMARY KEY,
        lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
        content TEXT NOT NULL,
        points TEXT NOT NULL DEFAULT '[]',
        dismissed INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX reinforcements_lesson ON reinforcements(lesson_id, created_at);

      CREATE TABLE materials (
        id TEXT PRIMARY KEY,
        lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
        reinforcement_id TEXT REFERENCES reinforcements(id) ON DELETE CASCADE,
        position INTEGER NOT NULL DEFAULT 0,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        url TEXT NOT NULL DEFAULT '',
        file TEXT NOT NULL DEFAULT '',
        text TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        starter INTEGER NOT NULL DEFAULT 0,
        reason TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT 'user'
      );
      CREATE INDEX materials_lesson ON materials(lesson_id, position);

      CREATE TABLE notes (
        lesson_id TEXT PRIMARY KEY REFERENCES lessons(id) ON DELETE CASCADE,
        text TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK (role IN ('user', 'model')),
        text TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX chat_lesson ON chat_messages(lesson_id, id);

      CREATE TABLE questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        question TEXT NOT NULL,
        options TEXT NOT NULL,
        answer INTEGER NOT NULL,
        explanation TEXT NOT NULL DEFAULT '',
        point TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX questions_lesson ON questions(lesson_id, position);

      CREATE TABLE attempts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        percent INTEGER,
        passed INTEGER NOT NULL DEFAULT 0,
        forced INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX attempts_lesson ON attempts(lesson_id, id);

      CREATE TABLE cards (
        id TEXT PRIMARY KEY,
        board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
        lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
        front TEXT NOT NULL,
        back TEXT NOT NULL,
        due TEXT,
        interval INTEGER NOT NULL DEFAULT 0,
        ease REAL NOT NULL DEFAULT 2.5,
        reps INTEGER NOT NULL DEFAULT 0,
        lapses INTEGER NOT NULL DEFAULT 0,
        last_review TEXT
      );
      CREATE INDEX cards_due ON cards(due);
      CREATE INDEX cards_lesson ON cards(lesson_id);

      CREATE TABLE card_reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
        rating TEXT NOT NULL CHECK (rating IN ('errei', 'lembrei', 'facil')),
        reviewed_at TEXT NOT NULL,
        interval INTEGER NOT NULL,
        due TEXT NOT NULL
      );
      CREATE INDEX card_reviews_card ON card_reviews(card_id);

      CREATE TABLE study_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        board_id TEXT REFERENCES boards(id) ON DELETE SET NULL,
        lesson_id TEXT REFERENCES lessons(id) ON DELETE SET NULL,
        technique TEXT NOT NULL,
        planned_minutes REAL NOT NULL DEFAULT 0,
        focused_minutes REAL NOT NULL DEFAULT 0,
        started_at TEXT NOT NULL,
        ended_at TEXT
      );
      CREATE INDEX study_sessions_started ON study_sessions(started_at);

      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      -- Busca: aulas, anotações e materiais, sem acentos e sem diferenciar maiúsculas.
      CREATE VIRTUAL TABLE search_index USING fts5(
        kind UNINDEXED, ref_id UNINDEXED, lesson_id UNINDEXED, title, body,
        tokenize = 'unicode61 remove_diacritics 2'
      );

      CREATE TRIGGER lessons_ai AFTER INSERT ON lessons BEGIN
        INSERT INTO search_index(kind, ref_id, lesson_id, title, body)
        VALUES ('lesson', new.id, new.id, new.title, new.objective || ' ' || new.key_points || ' ' || new.content);
      END;
      CREATE TRIGGER lessons_au AFTER UPDATE OF title, objective, key_points, content ON lessons BEGIN
        DELETE FROM search_index WHERE kind = 'lesson' AND ref_id = old.id;
        INSERT INTO search_index(kind, ref_id, lesson_id, title, body)
        VALUES ('lesson', new.id, new.id, new.title, new.objective || ' ' || new.key_points || ' ' || new.content);
      END;
      CREATE TRIGGER lessons_ad AFTER DELETE ON lessons BEGIN
        DELETE FROM search_index WHERE lesson_id = old.id;
      END;

      CREATE TRIGGER notes_ai AFTER INSERT ON notes BEGIN
        INSERT INTO search_index(kind, ref_id, lesson_id, title, body) VALUES ('note', new.lesson_id, new.lesson_id, '', new.text);
      END;
      CREATE TRIGGER notes_au AFTER UPDATE ON notes BEGIN
        DELETE FROM search_index WHERE kind = 'note' AND ref_id = old.lesson_id;
        INSERT INTO search_index(kind, ref_id, lesson_id, title, body) VALUES ('note', new.lesson_id, new.lesson_id, '', new.text);
      END;
      CREATE TRIGGER notes_ad AFTER DELETE ON notes BEGIN
        DELETE FROM search_index WHERE kind = 'note' AND ref_id = old.lesson_id;
      END;

      CREATE TRIGGER materials_ai AFTER INSERT ON materials BEGIN
        INSERT INTO search_index(kind, ref_id, lesson_id, title, body) VALUES ('material', new.id, new.lesson_id, new.title, new.note || ' ' || new.text || ' ' || new.url);
      END;
      CREATE TRIGGER materials_au AFTER UPDATE ON materials BEGIN
        DELETE FROM search_index WHERE kind = 'material' AND ref_id = old.id;
        INSERT INTO search_index(kind, ref_id, lesson_id, title, body) VALUES ('material', new.id, new.lesson_id, new.title, new.note || ' ' || new.text || ' ' || new.url);
      END;
      CREATE TRIGGER materials_ad AFTER DELETE ON materials BEGIN
        DELETE FROM search_index WHERE kind = 'material' AND ref_id = old.id;
      END;
    `,
  },
  {
    version: 2,
    name: 'conteúdo dos materiais para a IA',
    sql: `
      -- Texto extraído de PDFs (fica só no processo principal) e situação da extração:
      -- '' ainda não lido, 'text' com texto, 'no_text' sem texto (escaneado), 'error' falhou.
      ALTER TABLE materials ADD COLUMN content_text TEXT NOT NULL DEFAULT '';
      ALTER TABLE materials ADD COLUMN content_status TEXT NOT NULL DEFAULT '';
      ALTER TABLE materials ADD COLUMN content_pages INTEGER;
      -- Marcado pelo aluno: este material nunca vai para a IA.
      ALTER TABLE materials ADD COLUMN no_ai INTEGER NOT NULL DEFAULT 0;

      DROP TRIGGER materials_ai;
      DROP TRIGGER materials_au;
      CREATE TRIGGER materials_ai AFTER INSERT ON materials BEGIN
        INSERT INTO search_index(kind, ref_id, lesson_id, title, body) VALUES ('material', new.id, new.lesson_id, new.title, new.note || ' ' || new.text || ' ' || new.content_text || ' ' || new.url);
      END;
      CREATE TRIGGER materials_au AFTER UPDATE ON materials BEGIN
        DELETE FROM search_index WHERE kind = 'material' AND ref_id = old.id;
        INSERT INTO search_index(kind, ref_id, lesson_id, title, body) VALUES ('material', new.id, new.lesson_id, new.title, new.note || ' ' || new.text || ' ' || new.content_text || ' ' || new.url);
      END;
    `,
  },
  {
    version: 3,
    name: 'respostas por ponto e ponto dos cartões',
    sql: `
      -- Cada resposta guardada com o ponto essencial que ela cobra: base dos pontos fracos.
      -- source: 'quiz' (perguntas do fechamento), 'explain' (explicação com as próprias palavras), 'weak' (treino de ponto fraco).
      CREATE TABLE answers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
        point TEXT NOT NULL DEFAULT '',
        correct INTEGER NOT NULL,
        source TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX answers_lesson ON answers(lesson_id, created_at);
      CREATE INDEX answers_created ON answers(created_at);
      ALTER TABLE cards ADD COLUMN point TEXT NOT NULL DEFAULT '';
      CREATE INDEX card_reviews_at ON card_reviews(reviewed_at);
    `,
  },
  {
    version: 4,
    name: 'cartões feitos à mão e grifos nos PDFs',
    sql: `
      -- Quem fez o cartão: 'ai', 'user' (à mão) ou 'highlight' (de um trecho grifado).
      -- Ao refazer uma aula, só os cartões da IA são trocados.
      ALTER TABLE cards ADD COLUMN source TEXT NOT NULL DEFAULT 'ai';
      -- Trechos grifados num PDF da aula. rects: retângulos em fração da página (0 a 1).
      CREATE TABLE highlights (
        id TEXT PRIMARY KEY,
        lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
        material_id TEXT NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
        page INTEGER NOT NULL,
        text TEXT NOT NULL,
        rects TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );
      CREATE INDEX highlights_material ON highlights(material_id, page);
    `,
  },
];