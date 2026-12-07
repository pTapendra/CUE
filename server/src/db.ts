import Database from "better-sqlite3";

export type Db = Database.Database;

/**
 * The first schema. It isn't the current one: the migrations below change it, and migration 3
 * rebuilds `students` (its `token_hash` moves into `devices`, and it gains `canvas_identity`).
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS students (
  id            TEXT PRIMARY KEY,
  token_hash    TEXT NOT NULL UNIQUE,
  created_at    TEXT NOT NULL
);

-- No name or email is stored anywhere (privacy principle).
CREATE TABLE IF NOT EXISTS canvas_connections (
  student_id    TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  base_url      TEXT NOT NULL,
  token_sealed  TEXT NOT NULL,
  last_synced_at TEXT
);

CREATE TABLE IF NOT EXISTS courses (
  id            TEXT PRIMARY KEY,
  student_id    TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  source        TEXT NOT NULL CHECK (source IN ('canvas', 'manual')),
  external_id   TEXT,
  name          TEXT NOT NULL,
  code          TEXT,
  UNIQUE (student_id, source, external_id)
);

CREATE TABLE IF NOT EXISTS sync_previews (
  id            TEXT PRIMARY KEY,
  student_id    TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  payload       TEXT NOT NULL,
  expires_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
  id            TEXT PRIMARY KEY,
  student_id    TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  course_id     TEXT REFERENCES courses(id) ON DELETE SET NULL,
  source        TEXT NOT NULL CHECK (source IN ('canvas', 'manual')),
  external_id   TEXT,
  kind          TEXT NOT NULL CHECK (kind IN ('assignment', 'exam', 'event')),
  title         TEXT NOT NULL,
  due_at        TEXT,
  status        TEXT NOT NULL DEFAULT 'not_started'
                CHECK (status IN ('not_started', 'in_progress', 'done', 'postponed')),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  UNIQUE (student_id, source, external_id)
);

CREATE INDEX IF NOT EXISTS items_by_due ON items (student_id, due_at);
`;

const MIGRATIONS: string[] = [
  `
  ALTER TABLE items ADD COLUMN ends_at TEXT;
  ALTER TABLE items ADD COLUMN all_day INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE items ADD COLUMN study_minutes INTEGER;
  CREATE TABLE study_blocks (
    id         TEXT PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    item_id    TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    starts_at  TEXT NOT NULL,
    ends_at    TEXT NOT NULL,
    state      TEXT NOT NULL CHECK (state IN ('proposed', 'accepted', 'rejected')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX study_blocks_by_student ON study_blocks (student_id, starts_at);
  CREATE TABLE planner_settings (
    student_id          TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
    time_zone           TEXT NOT NULL,
    daily_limit_minutes INTEGER NOT NULL,
    windows             TEXT NOT NULL,
    last_planned_on     TEXT,
    shortfalls          TEXT NOT NULL DEFAULT '[]'
  );
  `,
  `
  ALTER TABLE canvas_connections ADD COLUMN refresh_sealed TEXT;
  ALTER TABLE canvas_connections ADD COLUMN access_expires_at TEXT;
  CREATE TABLE canvas_login_states (
    state_hash TEXT PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
  );
  `,
  `
  CREATE TABLE devices (
    token_hash TEXT PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL
  );
  CREATE INDEX devices_by_student ON devices (student_id);
  INSERT INTO devices (token_hash, student_id, created_at)
    SELECT token_hash, id, created_at FROM students;
  CREATE TABLE students_new (
    id              TEXT PRIMARY KEY,
    canvas_identity TEXT UNIQUE,
    created_at      TEXT NOT NULL
  );
  INSERT INTO students_new (id, created_at) SELECT id, created_at FROM students;
  DROP TABLE students;
  ALTER TABLE students_new RENAME TO students;
  `,
  `
  CREATE TABLE canvas_skipped (
    student_id  TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    external_id TEXT NOT NULL,
    PRIMARY KEY (student_id, external_id)
  );
  `,
  // Material Store: topics under a course, and the student's material under a topic.
  `
  CREATE TABLE topics (
    id         TEXT PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    course_id  TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX topics_by_course ON topics (student_id, course_id, name COLLATE NOCASE);
  CREATE TABLE materials (
    id           TEXT PRIMARY KEY,
    student_id   TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    topic_id     TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
    exam_item_id TEXT REFERENCES items(id) ON DELETE SET NULL,
    note         TEXT,
    slide_name   TEXT,
    slide_text   TEXT,
    slide_pages  INTEGER,
    little_text  INTEGER NOT NULL DEFAULT 0,
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL,
    CHECK (note IS NOT NULL OR slide_name IS NOT NULL)
  );
  CREATE INDEX materials_by_topic ON materials (student_id, topic_id);
  `,
  `
  CREATE TABLE quizzes (
    id           TEXT PRIMARY KEY,
    student_id   TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    course_id    TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    exam_item_id TEXT REFERENCES items(id) ON DELETE SET NULL,
    generator    TEXT NOT NULL,
    created_at   TEXT NOT NULL
  );
  CREATE INDEX quizzes_by_student ON quizzes (student_id, created_at);
  CREATE TABLE quiz_questions (
    id            TEXT PRIMARY KEY,
    quiz_id       TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    student_id    TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    position      INTEGER NOT NULL,
    type          TEXT NOT NULL CHECK (type IN ('multiple_choice')),
    topic_id      TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
    prompt        TEXT NOT NULL,
    options       TEXT NOT NULL,
    correct_index INTEGER NOT NULL,
    explanation   TEXT NOT NULL,
    quote         TEXT NOT NULL,
    chosen_index  INTEGER,
    answered_at   TEXT,
    flagged_at    TEXT,
    flag_reason   TEXT,
    UNIQUE (quiz_id, position)
  );
  `,
  `
  CREATE TABLE topic_results (
    question_id TEXT PRIMARY KEY,
    student_id  TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    topic_id    TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
    quiz_id     TEXT NOT NULL,
    correct     INTEGER NOT NULL,
    answered_at TEXT NOT NULL
  );
  CREATE INDEX topic_results_by_topic ON topic_results (student_id, topic_id, answered_at);
  `,
  `
  ALTER TABLE materials ADD COLUMN source TEXT NOT NULL DEFAULT 'upload' CHECK (source IN ('upload', 'canvas'));
  ALTER TABLE materials ADD COLUMN canvas_file_id TEXT;
  ALTER TABLE materials ADD COLUMN canvas_updated_at TEXT;
  CREATE UNIQUE INDEX materials_canvas_file ON materials (topic_id, canvas_file_id) WHERE canvas_file_id IS NOT NULL;
  `,
  // Reminder Service (R4, N2): the student's quiet hours, and each block's start reminder and follow-up.
  `
  CREATE TABLE reminder_settings (
    student_id  TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
    enabled     INTEGER NOT NULL DEFAULT 1,
    quiet_start INTEGER NOT NULL DEFAULT 1320,
    quiet_end   INTEGER NOT NULL DEFAULT 480
  );
  CREATE TABLE reminders (
    id              TEXT PRIMARY KEY,
    student_id      TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    block_id        TEXT REFERENCES study_blocks(id) ON DELETE SET NULL,
    item_id         TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    kind            TEXT NOT NULL CHECK (kind IN ('start', 'follow_up')),
    due_at          TEXT NOT NULL,
    notify_at       TEXT,
    held            TEXT CHECK (held IN ('quiet', 'limit', 'off')),
    block_starts_at TEXT NOT NULL,
    block_ends_at   TEXT NOT NULL,
    block_index     INTEGER NOT NULL,
    block_total     INTEGER NOT NULL,
    answered_at     TEXT,
    dismissed_at    TEXT,
    cancelled_at    TEXT,
    created_at      TEXT NOT NULL
  );
  CREATE UNIQUE INDEX reminders_live ON reminders (block_id, kind) WHERE cancelled_at IS NULL;
  CREATE INDEX reminders_by_student ON reminders (student_id, due_at);
  `,
];

/**
 * Applies each migration newer than the database's `user_version`, once, in order.
 * Foreign keys are off meanwhile (the pragma is a no-op inside a transaction) so a table
 * rebuild cannot cascade-delete child rows; they are verified before each commit.
 */
export function migrate(db: Db): void {
  const current = db.pragma("user_version", { simple: true }) as number;
  db.pragma("foreign_keys = OFF");
  try {
    for (let v = current; v < MIGRATIONS.length; v++) {
      db.transaction(() => {
        db.exec(MIGRATIONS[v]!);
        db.pragma(`user_version = ${v + 1}`);
        if ((db.pragma("foreign_key_check") as unknown[]).length > 0) {
          throw new Error(`Migration ${v + 1} left rows that break a foreign key`);
        }
      })();
    }
  } finally {
    db.pragma("foreign_keys = ON");
  }
}

export function openDb(file: string): Db {
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  migrate(db);
  return db;
}
