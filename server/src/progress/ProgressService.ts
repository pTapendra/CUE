import type { LastResult, NewResult, ProgressRepository } from "./ProgressRepository.js";

/**
 * Weakest first (R7): lowest share right in the last quiz first; ties, the older last quiz first, then the
 * name. Topics never quizzed come after all others, by name.
 */
export function weakestFirst<T extends { name: string; lastResult: LastResult | null }>(topics: T[]): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  return [...topics].sort((a, b) => {
    const x = a.lastResult;
    const y = b.lastResult;
    if (!x || !y) return x ? -1 : y ? 1 : byName(a, b);
    // Compared without division, so equal shares (1 of 2, 2 of 4) tie exactly.
    return x.right * y.answered - y.right * x.answered || x.quizAt.localeCompare(y.quizAt) || byName(a, b);
  });
}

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

  /** These topics, each with the result of its last quiz (null if never quizzed), weakest first. */
  weakTopics<T extends { id: string; name: string }>(studentId: string, topics: T[]): (T & { lastResult: LastResult | null })[] {
    const results = this.lastResults(studentId, topics.map((t) => t.id));
    return weakestFirst(topics.map((t) => ({ ...t, lastResult: results.get(t.id) ?? null })));
  }

  /** The result of the last quiz on each of these topics; topics never quizzed are absent. */
  lastResults(studentId: string, topicIds: string[]): Map<string, LastResult> {
    return this.repo.lastResults(studentId, [...new Set(topicIds)]);
  }
}
