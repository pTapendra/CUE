/**
 * Adapter interface for the question service (see Table 2: QuestionGenerator).
 * Text goes in, multiple-choice questions with the passage each came from come out. The Quiz Runner
 * depends on this interface only, so the service (Claude, or offline) changes here alone.
 */

/** Text sent to the question service under an opaque label; only the server can map a label back. */
export interface Passage {
  label: string;
  text: string;
}

/** A question as the service returns it, before Cue checks it against the passages. */
export interface GeneratedQuestion {
  label: string;
  quote: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export type GeneratorName = "claude" | "offline";

export interface QuestionGenerator {
  readonly name: GeneratorName;
  /** Up to `count` questions (more is fine: Cue keeps only the ones that pass its check). */
  generate(passages: Passage[], count: number, signal: AbortSignal): Promise<GeneratedQuestion[]>;
}

/** The question service failed: no reply in time, an error, a refusal, or a reply Cue can't read. */
export class QuestionServiceError extends Error {
  constructor(detail: string) {
    super(`The question service failed: ${detail}`);
    this.name = "QuestionServiceError";
  }
}
