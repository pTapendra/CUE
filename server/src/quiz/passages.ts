import type { Passage } from "./QuestionGenerator.js";

/**
 * Fits the selected text into `maxChars`. When it all fits, it goes as it is. Otherwise each piece gets
 * an equal share (a piece shorter than its share passes what it doesn't use to the others), and a piece
 * longer than its share starts at a random paragraph and wraps round to its beginning, so repeated
 * quizzes cover different parts. `random` returns a number in [0, 1), like Math.random.
 */
export function fitPassages(passages: Passage[], maxChars: number, random: () => number): { passages: Passage[]; trimmed: boolean } {
  const total = passages.reduce((n, p) => n + p.text.length, 0);
  if (total <= maxChars) return { passages, trimmed: false };

  const shares = new Map<string, number>();
  let left = maxChars;
  let open = [...passages].sort((a, b) => a.text.length - b.text.length);
  // Shortest first: each takes its whole text if that's within an equal share of what's left.
  while (open.length > 0) {
    const share = Math.floor(left / open.length);
    const [first] = open;
    if (first!.text.length > share) {
      for (const p of open) shares.set(p.label, share);
      break;
    }
    shares.set(first!.label, first!.text.length);
    left -= first!.text.length;
    open = open.slice(1);
  }

  return {
    passages: passages.map((p) => {
      const share = shares.get(p.label)!;
      return p.text.length <= share ? p : { label: p.label, text: excerpt(p.text, share, random) };
    }),
    trimmed: true,
  };
}

/** Where each paragraph starts: the beginning, and after every blank line. */
function paragraphStarts(text: string): number[] {
  const starts = [0];
  for (const m of text.matchAll(/\n\s*\n/g)) {
    const at = m.index! + m[0].length;
    if (at < text.length) starts.push(at);
  }
  return starts;
}

/** About `length` characters of `text` from a random paragraph on, ending at a word break. */
function excerpt(text: string, length: number, random: () => number): string {
  const starts = paragraphStarts(text);
  const start = starts[Math.min(starts.length - 1, Math.floor(random() * starts.length))]!;
  const wrapped = start === 0 ? text : `${text.slice(start)}\n\n${text.slice(0, start)}`;
  if (wrapped.length <= length) return wrapped;
  const cut = wrapped.slice(0, length);
  const lastBreak = cut.search(/\s\S*$/);
  return (lastBreak > length / 2 ? cut.slice(0, lastBreak) : cut).trim();
}
