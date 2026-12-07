import type { GeneratedQuestion, Passage } from "./QuestionGenerator.js";

/** A quote shorter than this proves little about where a question came from. */
export const MIN_QUOTE = 20;

/**
 * Text as compared for the source check: lower case, curly quotes and dashes straightened,
 * whitespace collapsed. A quote matches when it appears in its passage after both are normalized.
 */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/…/g, "...")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Keeps the questions that quote, word for word, the passage under their own label and are well formed:
 * a prompt, an explanation, 4 different non-empty options and a correct index from 0 to 3.
 */
export function checkQuestions(questions: GeneratedQuestion[], passages: Passage[]): { kept: GeneratedQuestion[]; discarded: number } {
  const byLabel = new Map(passages.map((p) => [p.label, normalize(p.text)]));
  const kept: GeneratedQuestion[] = [];
  for (const q of questions) {
    if (isUsable(q, byLabel)) kept.push(tidy(q));
  }
  return { kept, discarded: questions.length - kept.length };
}

function isUsable(q: GeneratedQuestion, byLabel: Map<string, string>): boolean {
  if (!q || typeof q !== "object") return false;
  const text = typeof q.label === "string" ? byLabel.get(q.label) : undefined;
  if (text === undefined) return false;
  if (typeof q.quote !== "string") return false;
  const quote = normalize(q.quote);
  if (quote.length < MIN_QUOTE || !text.includes(quote)) return false;
  if (typeof q.prompt !== "string" || q.prompt.trim() === "") return false;
  if (typeof q.explanation !== "string" || q.explanation.trim() === "") return false;
  if (!Array.isArray(q.options) || q.options.length !== 4) return false;
  if (!q.options.every((o) => typeof o === "string" && o.trim() !== "")) return false;
  if (new Set(q.options.map((o) => normalize(o))).size !== 4) return false;
  return Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex <= 3;
}

function tidy(q: GeneratedQuestion): GeneratedQuestion {
  return {
    label: q.label,
    quote: q.quote.trim(),
    prompt: q.prompt.trim(),
    options: q.options.map((o) => o.trim()),
    correctIndex: q.correctIndex,
    explanation: q.explanation.trim(),
  };
}

/** The options in a random order (Fisher–Yates), with the index of the right one where it landed. */
export function shuffleOptions(options: string[], correctIndex: number, random: () => number): { options: string[]; correctIndex: number } {
  const order = options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return { options: order.map((i) => options[i]!), correctIndex: order.indexOf(correctIndex) };
}
