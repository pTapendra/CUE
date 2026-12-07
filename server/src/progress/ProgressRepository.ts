import type { Db } from "../db.js";

export interface NewResult {
  questionId: string;
  topicId: string;
  quizId: string;
  correct: boolean;
  answeredAt: string;
}

/** A topic's result in its last quiz. */
export interface LastResult {
  right: number;
  answered: number;
  /** When the last counted answer of that quiz was given. */
  quizAt: string;
}

/** Data owned by the Progress Tracker: one result per counted answer, against its topic. */
export class ProgressRepository {
  constructor(private readonly db: Db) {}

  insert(studentId: string, r: NewResult): void {
    this.db
      .prepare(
        `INSERT INTO topic_results (question_id, student_id, topic_id, quiz_id, correct, answered_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (question_id) DO NOTHING`,
      )
      .run(r.questionId, studentId, r.topicId, r.quizId, r.correct ? 1 : 0, r.answeredAt);
  }

  remove(studentId: string, questionId: string): void {
    this.db.prepare("DELETE FROM topic_results WHERE student_id = ? AND question_id = ?").run(studentId, questionId);
  }

  /** Each topic's result in the most recent quiz that has a result for it (ties: the later quiz ID). */
  lastResults(studentId: string, topicIds: string[]): Map<string, LastResult> {
    if (topicIds.length === 0) return new Map();
    const rows = this.db
      .prepare(
        `WITH per_quiz AS (
           SELECT topic_id, quiz_id, SUM(correct) AS right, COUNT(*) AS answered, MAX(answered_at) AS quiz_at
           FROM topic_results
           WHERE student_id = ? AND topic_id IN (${topicIds.map(() => "?").join(", ")})
           GROUP BY topic_id, quiz_id
         ), ranked AS (
           SELECT *, ROW_NUMBER() OVER (PARTITION BY topic_id ORDER BY quiz_at DESC, quiz_id DESC) AS n FROM per_quiz
         )
         SELECT topic_id, right, answered, quiz_at FROM ranked WHERE n = 1`,
      )
      .all(studentId, ...topicIds) as { topic_id: string; right: number; answered: number; quiz_at: string }[];
    return new Map(rows.map((r) => [r.topic_id, { right: r.right, answered: r.answered, quizAt: r.quiz_at }]));
  }
}
