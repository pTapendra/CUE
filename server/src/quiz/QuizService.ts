import type { MaterialService } from "../materials/MaterialService.js";
import { localDateOf, zonedTimeToUtc } from "../planner/time.js";
import type { ProgressService } from "../progress/ProgressService.js";
import { NotFoundError, type ScheduleService } from "../schedule/ScheduleService.js";
import { checkQuestions, shuffleOptions } from "./checkQuestions.js";
import { MarkerRegistry } from "./markers.js";
import { fitPassages } from "./passages.js";
import { QuestionServiceError, type GeneratorName, type Passage, type QuestionGenerator } from "./QuestionGenerator.js";
import type { QuizRepository, StoredQuestion } from "./QuizRepository.js";

/** The student made as many quizzes today as Cue allows. */
export class QuizLimitError extends Error {
  constructor() {
    super("You've made a lot of quizzes today. Try again tomorrow.");
    this.name = "QuizLimitError";
  }
}

/** No quiz: the question service failed, or none of its questions passed the check. */
export class QuestionsUnavailableError extends Error {
  constructor(readonly reason: "failed" | "nothing_usable") {
    super(
      reason === "failed"
        ? "Cue couldn't make a quiz just now. Try again."
        : "Cue couldn't make questions from this material. Try again, or choose more material.",
    );
    this.name = "QuestionsUnavailableError";
  }
}

/** A quiz request that breaks the rules (material of another course, or not attached to the exam). */
export class InvalidQuizError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidQuizError";
  }
}

export class AlreadyAnsweredError extends Error {
  constructor() {
    super("This question has already been answered");
    this.name = "AlreadyAnsweredError";
  }
}

export type FlagReason = "wrong_answer" | "not_in_material" | "unclear" | "other";

export interface QuizRequest {
  courseId: string;
  examId: string | null;
  materialIds: string[];
  count: number;
}

/** A quiz as the app gets it: the questions without their answers. */
export interface QuizStarted {
  id: string;
  generator: GeneratorName;
  trimmed: boolean;
  discarded: number;
  questions: { id: string; position: number; prompt: string; options: string[]; topicName: string }[];
}

export interface AnswerMarked {
  correct: boolean;
  correctIndex: number;
  explanation: string;
  quote: string;
  topicName: string;
}

export interface QuizResult {
  right: number;
  answered: number;
  topics: { topicId: string; name: string; right: number; answered: number }[];
}

export interface QuizOptions {
  now?: () => Date;
  /** For the random paragraph a long piece starts at, and the order of options. Math.random by default. */
  random?: () => number;
  /** The student's time zone, for when their day starts; null when Cue doesn't know it (UTC is used). */
  timeZoneOf?: (studentId: string) => string | null;
  maxChars?: number;
  maxPerDay?: number;
  /** How long the question service gets, in milliseconds. */
  timeoutMs?: number;
  log?: (message: string) => void;
}

export const QUIZ_DEFAULTS = { maxChars: 30_000, maxPerQuiz: 10, minPerQuiz: 3, maxPerDay: 20, timeoutMs: 45_000 };

/**
 * Question Generator and Quiz Runner (R6): makes a quiz on request from the material the student picked,
 * keeps only questions that quote that material, and marks each answer through the marker for its type.
 */
export class QuizService {
  private readonly now: () => Date;
  private readonly random: () => number;
  private readonly timeZoneOf: (studentId: string) => string | null;
  private readonly maxChars: number;
  private readonly maxPerDay: number;
  private readonly timeoutMs: number;
  private readonly log: (message: string) => void;
  private readonly markers = new MarkerRegistry();

  constructor(
    private readonly repo: QuizRepository,
    private readonly materials: MaterialService,
    private readonly schedule: ScheduleService,
    private readonly generator: QuestionGenerator,
    private readonly progress: ProgressService,
    opts: QuizOptions = {},
  ) {
    this.now = opts.now ?? (() => new Date());
    this.random = opts.random ?? Math.random;
    this.timeZoneOf = opts.timeZoneOf ?? (() => null);
    this.maxChars = opts.maxChars ?? QUIZ_DEFAULTS.maxChars;
    this.maxPerDay = opts.maxPerDay ?? QUIZ_DEFAULTS.maxPerDay;
    this.timeoutMs = opts.timeoutMs ?? QUIZ_DEFAULTS.timeoutMs;
    this.log = opts.log ?? ((m) => console.info(m));
  }

  async createQuiz(studentId: string, req: QuizRequest): Promise<QuizStarted> {
    const pieces = this.checkRequest(studentId, req);
    if (this.repo.countQuizzesSince(studentId, this.startOfToday(studentId)) >= this.maxPerDay) throw new QuizLimitError();

    // Only the text goes, each piece under a label that only this server can map back (N3).
    const labelled = pieces.filter((p) => p.text.trim() !== "").map((p, i) => ({ label: `M${i + 1}`, piece: p }));
    if (labelled.length === 0) throw new QuestionsUnavailableError("nothing_usable");
    const { passages, trimmed } = fitPassages(
      labelled.map(({ label, piece }) => ({ label, text: piece.text })),
      this.maxChars,
      this.random,
    );

    const generated = await this.generate(passages, req.count);
    const { kept, discarded } = checkQuestions(generated, passages);
    if (discarded > 0) this.log(`quiz: discarded ${discarded} of ${generated.length} questions that failed the source check`);
    if (kept.length === 0) throw new QuestionsUnavailableError("nothing_usable");

    const topicOf = new Map(labelled.map(({ label, piece }) => [label, piece.topicId]));
    const { quiz, questions } = this.repo.insertQuiz(
      studentId,
      { courseId: req.courseId, examId: req.examId, generator: this.generator.name },
      kept.slice(0, req.count).map((q) => ({
        type: "multiple_choice" as const,
        topicId: topicOf.get(q.label)!,
        prompt: q.prompt,
        ...shuffleOptions(q.options, q.correctIndex, this.random),
        explanation: q.explanation,
        quote: q.quote,
      })),
      this.now().toISOString(),
    );
    const names = this.materials.topicNames(studentId, questions.map((q) => q.topicId));
    return {
      id: quiz.id,
      generator: quiz.generator,
      trimmed,
      discarded,
      questions: questions.map((q) => ({ id: q.id, position: q.position, prompt: q.prompt, options: q.options, topicName: names.get(q.topicId) ?? "" })),
    };
  }

  answer(studentId: string, quizId: string, questionId: string, choice: number): AnswerMarked {
    const q = this.findQuestion(studentId, quizId, questionId);
    if (q.answeredAt !== null) throw new AlreadyAnsweredError();
    const { correct } = this.markers.mark(q, { choice });
    const answeredAt = this.now().toISOString();
    if (!this.repo.answer(studentId, q.id, choice, answeredAt)) throw new AlreadyAnsweredError();
    // A flagged question's answer doesn't count (R6).
    if (q.flaggedAt === null) this.progress.record(studentId, { questionId: q.id, topicId: q.topicId, quizId, correct, answeredAt });
    return { correct, correctIndex: q.correctIndex, explanation: q.explanation, quote: q.quote, topicName: this.topicName(studentId, q) };
  }

  /** Marks a question as bad, before or after answering it; its answer then doesn't count. */
  flag(studentId: string, quizId: string, questionId: string, reason: FlagReason | null): void {
    const q = this.findQuestion(studentId, quizId, questionId);
    this.repo.flag(studentId, q.id, reason, this.now().toISOString());
    this.progress.removeResult(studentId, q.id);
  }

  /** The score and each topic's share, weakest first, counting answered questions that aren't flagged. */
  result(studentId: string, quizId: string): QuizResult {
    if (!this.repo.findQuiz(studentId, quizId)) throw new NotFoundError("Quiz");
    const counted = this.repo.listQuestions(studentId, quizId).filter((q) => q.answeredAt !== null && q.flaggedAt === null);
    const names = this.materials.topicNames(studentId, counted.map((q) => q.topicId));
    const byTopic = new Map<string, { topicId: string; name: string; right: number; answered: number }>();
    let right = 0;
    for (const q of counted) {
      const correct = this.markers.mark(q, { choice: q.chosenIndex! }).correct;
      if (correct) right++;
      const t = byTopic.get(q.topicId) ?? { topicId: q.topicId, name: names.get(q.topicId) ?? "", right: 0, answered: 0 };
      t.answered++;
      if (correct) t.right++;
      byTopic.set(q.topicId, t);
    }
    const topics = [...byTopic.values()].sort((a, b) => a.right / a.answered - b.right / b.answered || a.name.localeCompare(b.name));
    return { right, answered: counted.length, topics };
  }

  // --- Helpers ---

  /**
   * The course and exam are the student's, and every selected piece is theirs, in the course and, for an
   * exam quiz, attached to that exam (N1). Any piece that isn't refuses the whole request.
   */
  private checkRequest(studentId: string, req: QuizRequest) {
    if (!this.schedule.findCourse(studentId, req.courseId)) throw new NotFoundError("Course");
    if (req.examId !== null) {
      const exam = this.schedule.findItem(studentId, req.examId);
      if (!exam) throw new NotFoundError("Exam");
      if (exam.kind !== "exam" || exam.courseId !== req.courseId) throw new InvalidQuizError("examId: must be an exam of this course");
    }
    const pieces = this.materials.quizMaterial(studentId, req.materialIds);
    if (pieces.length !== new Set(req.materialIds).size) throw new InvalidQuizError("materialIds: some material isn't yours");
    for (const p of pieces) {
      if (p.courseId !== req.courseId) throw new InvalidQuizError("materialIds: all material must be from this course");
      if (req.examId !== null && p.examId !== req.examId) throw new InvalidQuizError("materialIds: an exam quiz uses only the exam's material");
    }
    // Keep the order the student selected.
    const order = new Map(req.materialIds.map((id, i) => [id, i]));
    return pieces.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  }

  /** Midnight today where the student is (UTC when Cue doesn't know their time zone). */
  private startOfToday(studentId: string): string {
    const tz = this.timeZoneOf(studentId) ?? "UTC";
    return zonedTimeToUtc(localDateOf(this.now(), tz), "00:00", tz).toISOString();
  }

  /** Asks the question service, giving up after the timeout; any failure is `questions_unavailable`. */
  private async generate(passages: Passage[], count: number) {
    const abort = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        abort.abort();
        reject(new QuestionServiceError("no reply in time"));
      }, this.timeoutMs);
    });
    try {
      return await Promise.race([this.generator.generate(passages, count, abort.signal), timeout]);
    } catch (err) {
      this.log(`quiz: ${err instanceof Error ? err.message : String(err)}`);
      throw new QuestionsUnavailableError("failed");
    } finally {
      clearTimeout(timer);
    }
  }

  private findQuestion(studentId: string, quizId: string, questionId: string): StoredQuestion {
    const q = this.repo.findQuestion(studentId, quizId, questionId);
    if (!q) throw new NotFoundError("Question");
    return q;
  }

  private topicName(studentId: string, q: StoredQuestion): string {
    return this.materials.topicNames(studentId, [q.topicId]).get(q.topicId) ?? "";
  }
}
