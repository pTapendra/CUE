import { randomUUID } from "node:crypto";
import type { Db } from "../db.js";
import type { GeneratorName } from "./QuestionGenerator.js";
import type { QuestionType } from "./markers.js";

export interface StoredQuiz {
  id: string;
  courseId: string;
  examId: string | null;
  generator: GeneratorName;
  createdAt: string;
}

export interface StoredQuestion {
  id: string;
  quizId: string;
  position: number;
  type: QuestionType;
  topicId: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  quote: string;
  chosenIndex: number | null;
  answeredAt: string | null;
  flaggedAt: string | null;
  flagReason: string | null;
}

export type NewQuestion = Pick<StoredQuestion, "type" | "topicId" | "prompt" | "options" | "correctIndex" | "explanation" | "quote">;

interface QuestionRow {
  id: string;
  quiz_id: string;
  position: number;
  type: QuestionType;
  topic_id: string;
  prompt: string;
  options: string;
  correct_index: number;
  explanation: string;
  quote: string;
  chosen_index: number | null;
  answered_at: string | null;
  flagged_at: string | null;
  flag_reason: string | null;
}

const toQuestion = (r: QuestionRow): StoredQuestion => ({
  id: r.id,
  quizId: r.quiz_id,
  position: r.position,
  type: r.type,
  topicId: r.topic_id,
  prompt: r.prompt,
  options: JSON.parse(r.options) as string[],
  correctIndex: r.correct_index,
  explanation: r.explanation,
  quote: r.quote,
  chosenIndex: r.chosen_index,
  answeredAt: r.answered_at,
  flaggedAt: r.flagged_at,
  flagReason: r.flag_reason,
});

/** Data owned by the Quiz Runner: quizzes and their questions, with each answer and flag. */
export class QuizRepository {
  constructor(private readonly db: Db) {}

  /** Saves a quiz and its questions together, in order. */
  insertQuiz(
    studentId: string,
    v: { courseId: string; examId: string | null; generator: GeneratorName },
    questions: NewQuestion[],
    now: string,
  ): { quiz: StoredQuiz; questions: StoredQuestion[] } {
    const id = randomUUID();
    this.db.transaction(() => {
      this.db
        .prepare("INSERT INTO quizzes (id, student_id, course_id, exam_item_id, generator, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(id, studentId, v.courseId, v.examId, v.generator, now);
      const insert = this.db.prepare(
        `INSERT INTO quiz_questions (id, quiz_id, student_id, position, type, topic_id, prompt, options, correct_index, explanation, quote)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      questions.forEach((q, i) =>
        insert.run(randomUUID(), id, studentId, i + 1, q.type, q.topicId, q.prompt, JSON.stringify(q.options), q.correctIndex, q.explanation, q.quote),
      );
    })();
    return { quiz: this.findQuiz(studentId, id)!, questions: this.listQuestions(studentId, id) };
  }

  findQuiz(studentId: string, id: string): StoredQuiz | null {
    return (this.db
      .prepare("SELECT id, course_id AS courseId, exam_item_id AS examId, generator, created_at AS createdAt FROM quizzes WHERE student_id = ? AND id = ?")
      .get(studentId, id) as StoredQuiz | undefined) ?? null;
  }

  /** How many quizzes the student has made since this instant. */
  countQuizzesSince(studentId: string, since: string): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM quizzes WHERE student_id = ? AND created_at >= ?").get(studentId, since) as { n: number }).n;
  }

  listQuestions(studentId: string, quizId: string): StoredQuestion[] {
    return (this.db
      .prepare("SELECT * FROM quiz_questions WHERE student_id = ? AND quiz_id = ? ORDER BY position")
      .all(studentId, quizId) as QuestionRow[]).map(toQuestion);
  }

  findQuestion(studentId: string, quizId: string, id: string): StoredQuestion | null {
    const row = this.db
      .prepare("SELECT * FROM quiz_questions WHERE student_id = ? AND quiz_id = ? AND id = ?")
      .get(studentId, quizId, id) as QuestionRow | undefined;
    return row ? toQuestion(row) : null;
  }

  /** Records the answer unless one is already there; false when it was. */
  answer(studentId: string, id: string, choice: number, now: string): boolean {
    return (
      this.db
        .prepare("UPDATE quiz_questions SET chosen_index = ?, answered_at = ? WHERE student_id = ? AND id = ? AND answered_at IS NULL")
        .run(choice, now, studentId, id).changes > 0
    );
  }

  flag(studentId: string, id: string, reason: string | null, now: string): void {
    this.db
      .prepare("UPDATE quiz_questions SET flagged_at = COALESCE(flagged_at, ?), flag_reason = COALESCE(?, flag_reason) WHERE student_id = ? AND id = ?")
      .run(now, reason, studentId, id);
  }
}
