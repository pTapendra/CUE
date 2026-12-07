import { randomUUID } from "node:crypto";
import type { Db } from "../db.js";
import { hashToken, newDeviceToken } from "../crypto.js";

/** Accounts and their devices. An account may carry a Canvas identity; each phone has its own device token. */
export class AccountRepository {
  constructor(private readonly db: Db) {}

  /** An unlinked account with one device. */
  create(): { studentId: string; deviceToken: string } {
    const studentId = this.insertStudent(null);
    return { studentId, deviceToken: this.addDevice(studentId) };
  }

  /** A new account with this Canvas identity and no device yet. */
  createLinked(identity: string): string {
    return this.insertStudent(identity);
  }

  findByToken(deviceToken: string): string | null {
    const row = this.db
      .prepare("SELECT student_id FROM devices WHERE token_hash = ?")
      .get(hashToken(deviceToken)) as { student_id: string } | undefined;
    return row?.student_id ?? null;
  }

  addDevice(studentId: string): string {
    const deviceToken = newDeviceToken();
    this.db
      .prepare("INSERT INTO devices (token_hash, student_id, created_at) VALUES (?, ?, ?)")
      .run(hashToken(deviceToken), studentId, new Date().toISOString());
    return deviceToken;
  }

  removeDevice(deviceToken: string): void {
    this.db.prepare("DELETE FROM devices WHERE token_hash = ?").run(hashToken(deviceToken));
  }

  identityOf(studentId: string): string | null {
    const row = this.db.prepare("SELECT canvas_identity FROM students WHERE id = ?").get(studentId) as
      | { canvas_identity: string | null }
      | undefined;
    return row?.canvas_identity ?? null;
  }

  findByIdentity(identity: string): string | null {
    const row = this.db.prepare("SELECT id FROM students WHERE canvas_identity = ?").get(identity) as
      | { id: string }
      | undefined;
    return row?.id ?? null;
  }

  /** Links an unlinked account. Throws when it already has an identity (that never changes) or another account has this one. */
  setIdentity(studentId: string, identity: string): void {
    const { changes } = this.db
      .prepare("UPDATE students SET canvas_identity = ? WHERE id = ? AND canvas_identity IS NULL")
      .run(identity, studentId);
    if (changes === 0) throw new Error("Only an existing unlinked account can take a Canvas identity");
  }

  /**
   * Moves what the student made on this account to another: hand-added courses and items (with their study
   * blocks), and every topic, material, quiz, question and result. Data from Canvas stays, as the other
   * account has its own; but a topic, material or quiz on a Canvas course or exam is re-pointed to the other
   * account's course or exam with the same Canvas ID, and when it has none, that course or exam moves too.
   * A topic whose name the other account already uses in that course is merged into it. Nothing the student
   * wrote is lost. Returns the hand-added items moved.
   */
  moveManualData(fromStudentId: string, toStudentId: string): number {
    return this.transaction(() => {
      const args = { from: fromStudentId, to: toStudentId };
      const run = (sql: string, params: object = args) => this.db.prepare(sql).run(params);
      // Reminders are rebuilt for the account the blocks move to; the old account's are dropped first.
      run("DELETE FROM reminders WHERE student_id = @from");
      const all = <T>(sql: string, params: object = args) => this.db.prepare(sql).all(params) as T[];

      // Canvas courses and exams the student's own data hangs on: re-pointed, or moved when the other account lacks them.
      const courseMap = new Map<string, string>();
      const canvasCourses = all<{ id: string; external_id: string }>(
        `SELECT id, external_id FROM courses WHERE student_id = @from AND source = 'canvas' AND id IN (
           SELECT course_id FROM topics WHERE student_id = @from UNION SELECT course_id FROM quizzes WHERE student_id = @from)`,
      );
      for (const c of canvasCourses) {
        const same = this.db
          .prepare("SELECT id FROM courses WHERE student_id = ? AND source = 'canvas' AND external_id = ?")
          .get(toStudentId, c.external_id) as { id: string } | undefined;
        if (same) courseMap.set(c.id, same.id);
        else run("UPDATE courses SET student_id = @to WHERE id = @id", { to: toStudentId, id: c.id });
      }
      const course = (id: string | null) => (id && courseMap.get(id)) || id;

      const itemMap = new Map<string, string>();
      const canvasExams = all<{ id: string; external_id: string; course_id: string | null }>(
        `SELECT id, external_id, course_id FROM items WHERE student_id = @from AND source = 'canvas' AND id IN (
           SELECT exam_item_id FROM materials WHERE student_id = @from UNION SELECT exam_item_id FROM quizzes WHERE student_id = @from)`,
      );
      for (const i of canvasExams) {
        const same = this.db
          .prepare("SELECT id FROM items WHERE student_id = ? AND source = 'canvas' AND external_id = ?")
          .get(toStudentId, i.external_id) as { id: string } | undefined;
        if (same) {
          itemMap.set(i.id, same.id);
        } else {
          run("UPDATE items SET student_id = @to, course_id = @course WHERE id = @id", { to: toStudentId, course: course(i.course_id), id: i.id });
          run("UPDATE study_blocks SET student_id = @to WHERE item_id = @id", { to: toStudentId, id: i.id });
        }
      }
      const item = (id: string | null) => (id && itemMap.get(id)) || id;

      // Hand-added courses, items and their blocks keep their IDs.
      run("UPDATE courses SET student_id = @to WHERE student_id = @from AND source = 'manual'");
      run(
        `UPDATE study_blocks SET student_id = @to
         WHERE student_id = @from AND item_id IN (SELECT id FROM items WHERE student_id = @from AND source = 'manual')`,
      );
      const movedItems = run("UPDATE items SET student_id = @to WHERE student_id = @from AND source = 'manual'").changes;

      // Topics: moved, or merged into the other account's topic of the same name in that course.
      const topics = all<{ id: string; course_id: string; name: string }>("SELECT id, course_id, name FROM topics WHERE student_id = @from");
      for (const t of topics) {
        const courseId = course(t.course_id)!;
        const same = this.db
          .prepare("SELECT id FROM topics WHERE student_id = ? AND course_id = ? AND name = ? COLLATE NOCASE")
          .get(toStudentId, courseId, t.name) as { id: string } | undefined;
        if (!same) {
          run("UPDATE topics SET student_id = @to, course_id = @course WHERE id = @id", { to: toStudentId, course: courseId, id: t.id });
          continue;
        }
        // The merged topic takes each Canvas file once; a second copy stays, as an upload, with its note.
        run(
          `UPDATE materials SET source = 'upload', canvas_file_id = NULL, canvas_updated_at = NULL
           WHERE topic_id = @old AND canvas_file_id IN (SELECT canvas_file_id FROM materials WHERE topic_id = @new)`,
          { old: t.id, new: same.id },
        );
        for (const table of ["materials", "quiz_questions", "topic_results"]) {
          run(`UPDATE ${table} SET topic_id = @new WHERE topic_id = @old`, { old: t.id, new: same.id });
        }
        run("DELETE FROM topics WHERE id = @id", { id: t.id });
      }

      for (const m of all<{ id: string; exam_item_id: string | null }>("SELECT id, exam_item_id FROM materials WHERE student_id = @from")) {
        run("UPDATE materials SET student_id = @to, exam_item_id = @exam WHERE id = @id", { to: toStudentId, exam: item(m.exam_item_id), id: m.id });
      }
      for (const q of all<{ id: string; course_id: string; exam_item_id: string | null }>(
        "SELECT id, course_id, exam_item_id FROM quizzes WHERE student_id = @from",
      )) {
        run("UPDATE quizzes SET student_id = @to, course_id = @course, exam_item_id = @exam WHERE id = @id", {
          to: toStudentId,
          course: course(q.course_id),
          exam: item(q.exam_item_id),
          id: q.id,
        });
      }
      run("UPDATE quiz_questions SET student_id = @to WHERE student_id = @from");
      run("UPDATE topic_results SET student_id = @to WHERE student_id = @from");
      return movedItems;
    });
  }

  delete(studentId: string): void {
    this.db.prepare("DELETE FROM students WHERE id = ?").run(studentId);
  }

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }

  private insertStudent(identity: string | null): string {
    const studentId = randomUUID();
    this.db
      .prepare("INSERT INTO students (id, canvas_identity, created_at) VALUES (?, ?, ?)")
      .run(studentId, identity, new Date().toISOString());
    return studentId;
  }
}
