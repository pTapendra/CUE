import type { GeneratedQuestion, Passage, QuestionGenerator } from "../src/quiz/QuestionGenerator.js";

/**
 * A question service for tests: records what it was sent and answers with `reply`, which by default
 * makes one good question per sentence of 20+ characters, quoting it under its passage's label.
 */
export class FakeGenerator implements QuestionGenerator {
  readonly name = "claude" as const;
  readonly calls: { passages: Passage[]; count: number }[] = [];
  reply: (passages: Passage[], count: number, signal: AbortSignal) => Promise<GeneratedQuestion[]> = async (passages, count) =>
    passages.flatMap((p) => goodQuestions(p)).slice(0, count + 2);

  async generate(passages: Passage[], count: number, signal: AbortSignal): Promise<GeneratedQuestion[]> {
    this.calls.push({ passages, count });
    return this.reply(passages, count, signal);
  }
}

export function goodQuestions(p: Passage): GeneratedQuestion[] {
  return p.text
    .split(/(?<=\.)\s+/)
    .filter((s) => s.length >= 20)
    .map((s, i) => question(p.label, s, `Question ${p.label}-${i + 1}?`));
}

export function question(label: string, quote: string, prompt = "What does the material say?", fields: Partial<GeneratedQuestion> = {}): GeneratedQuestion {
  return { label, quote, prompt, options: ["Right", "Wrong one", "Wrong two", "Wrong three"], correctIndex: 0, explanation: "Because the material says so.", ...fields };
}
