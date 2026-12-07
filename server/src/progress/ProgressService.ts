import type { LastResult, NewResult, ProgressRepository } from "./ProgressRepository.js";

/**
 * Progress Tracker (R6, R7): every counted quiz answer, recorded against its question's topic.
 * It knows topics and quizzes only by ID; names and order come from whoever asks.
 */
export class ProgressService {
  constructor(private readonly repo: ProgressRepository) {}

  /** Records one counted answer; recording the same question again changes nothing. */
  record(studentId: string, result: NewResult): void {
    this.repo.insert(studentId, result);
  }

  /** Takes a question's answer out of the results (it was flagged). */
  removeResult(studentId: string, questionId: string): void {
    this.repo.remove(studentId, questionId);
  }

  /** The result of the last quiz on each of these topics; topics never quizzed are absent. */
  lastResults(studentId: string, topicIds: string[]): Map<string, LastResult> {
    return this.repo.lastResults(studentId, [...new Set(topicIds)]);
  }
}
