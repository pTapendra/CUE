import type { GeneratedQuestion, Passage, QuestionGenerator } from "./QuestionGenerator.js";

const MIN_WORDS = 8;
const MAX_WORDS = 40;
const MIN_ANSWER = 5;

/**
 * Practice questions made without the question service, used in tests and when no key is set.
 * The same text always gives the same questions. Each takes one sentence of 8–40 words from the
 * material, blanks out its longest word, and offers that word with three others of similar length
 * from the same passage. The quote is the sentence, so every question passes the source check.
 */
export class OfflineQuestionGenerator implements QuestionGenerator {
  readonly name = "offline" as const;

  async generate(passages: Passage[], count: number): Promise<GeneratedQuestion[]> {
    const perPassage = passages.map((p) => this.fromPassage(p));
    // Take one from each passage in turn, so every selected piece is used.
    const out: GeneratedQuestion[] = [];
    for (let i = 0; out.length < count && perPassage.some((qs) => i < qs.length); i++) {
      for (const qs of perPassage) {
        if (i < qs.length && out.length < count) out.push(qs[i]!);
      }
    }
    return out;
  }

  private fromPassage(p: Passage): GeneratedQuestion[] {
    const vocabulary = words(p.text);
    const used = new Set<string>();
    const out: GeneratedQuestion[] = [];
    for (const sentence of sentences(p.text)) {
      const answer = longestWord(sentence);
      if (!answer || used.has(answer.toLowerCase())) continue;
      const others = distractors(answer, vocabulary);
      if (others.length < 3) continue;
      used.add(answer.toLowerCase());
      out.push({
        label: p.label,
        quote: sentence,
        prompt: `Which word completes this sentence from your material? "${blankOut(sentence, answer)}"`,
        options: [answer, ...others],
        correctIndex: 0,
        explanation: `Your material says: "${sentence}"`,
      });
    }
    return out;
  }
}

/** Sentences of 8–40 words, split at . ! ? or a line break, as they appear in the text. */
function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => {
      const n = s.split(/\s+/).length;
      return n >= MIN_WORDS && n <= MAX_WORDS;
    });
}

const WORD = /[A-Za-z][A-Za-z'-]*[A-Za-z]/g;

/** Every distinct word of letters (ignoring case), in order of first use. */
function words(text: string): string[] {
  const seen = new Map<string, string>();
  for (const w of text.match(WORD) ?? []) if (!seen.has(w.toLowerCase())) seen.set(w.toLowerCase(), w);
  return [...seen.values()];
}

/** The longest word of at least 5 letters; the first one on a tie. */
function longestWord(sentence: string): string | null {
  let best: string | null = null;
  for (const w of sentence.match(WORD) ?? []) {
    if (w.length >= MIN_ANSWER && (!best || w.length > best.length)) best = w;
  }
  return best;
}

/** Three other words closest in length to the answer, then alphabetical: the same text gives the same ones. */
function distractors(answer: string, vocabulary: string[]): string[] {
  return vocabulary
    .filter((w) => w.length >= 4 && w.toLowerCase() !== answer.toLowerCase())
    .sort((a, b) => Math.abs(a.length - answer.length) - Math.abs(b.length - answer.length) || a.localeCompare(b))
    .slice(0, 3);
}

function blankOut(sentence: string, answer: string): string {
  return sentence.replace(new RegExp(`\\b${answer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`), "_____");
}
