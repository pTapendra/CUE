import { describe, expect, it } from "vitest";
import { checkQuestions, normalize, shuffleOptions } from "../src/quiz/checkQuestions.js";
import { MarkerRegistry } from "../src/quiz/markers.js";
import { OfflineQuestionGenerator } from "../src/quiz/OfflineQuestionGenerator.js";
import { fitPassages } from "../src/quiz/passages.js";
import { question } from "./fakeGenerator.js";

const OBSERVER = "The Observer pattern lets a subject notify every listener when its state changes.";
const STRATEGY = "The Strategy pattern puts each algorithm behind one interface, so the caller can swap it.";
const passages = [
  { label: "M1", text: OBSERVER },
  { label: "M2", text: STRATEGY },
];

describe("the source check", () => {
  it("keeps a question quoting its own passage, ignoring case, spacing, curly quotes and dashes", () => {
    const text = "Cue’s “Observer” pattern — notify   every\nlistener when state changes.";
    const { kept, discarded } = checkQuestions(
      [question("M1", "cue's \"observer\" pattern - notify every listener")],
      [{ label: "M1", text }],
    );
    expect(discarded).toBe(0);
    expect(kept).toHaveLength(1);
    expect(normalize("A–B…")).toBe("a-b...");
  });

  it("discards a quote not in the material, or found only under another label", () => {
    const { kept, discarded } = checkQuestions(
      [question("M1", "The Adapter pattern wraps an outside service."), question("M1", STRATEGY), question("M2", STRATEGY)],
      passages,
    );
    expect(discarded).toBe(2);
    expect(kept.map((q) => q.label)).toEqual(["M2"]);
  });

  it("discards an unknown label, a short quote, and badly formed questions", () => {
    const bad = [
      question("M9", OBSERVER),
      question("M1", "The Observer"),
      question("M1", OBSERVER, " "),
      question("M1", OBSERVER, "Q?", { explanation: "" }),
      question("M1", OBSERVER, "Q?", { options: ["a", "b", "c"] }),
      question("M1", OBSERVER, "Q?", { options: ["a", "b", "c", "d", "e"] }),
      question("M1", OBSERVER, "Q?", { options: ["a", "b", "c", " "] }),
      question("M1", OBSERVER, "Q?", { options: ["Same", "same", "c", "d"] }),
      question("M1", OBSERVER, "Q?", { correctIndex: 4 }),
      question("M1", OBSERVER, "Q?", { correctIndex: 1.5 }),
      { label: "M1" } as never,
      null as never,
    ];
    const { kept, discarded } = checkQuestions(bad, passages);
    expect(kept).toEqual([]);
    expect(discarded).toBe(bad.length);
  });

  it("shuffles options and keeps the right one marked", () => {
    const options = ["Right", "B", "C", "D"];
    for (const r of [0, 0.3, 0.6, 0.99]) {
      const shuffled = shuffleOptions(options, 0, () => r);
      expect([...shuffled.options].sort()).toEqual([...options].sort());
      expect(shuffled.options[shuffled.correctIndex]).toBe("Right");
    }
    expect(shuffleOptions(options, 0, () => 0).options).not.toEqual(options);
  });
});

describe("fitting the material into one request", () => {
  it("sends everything when it fits", () => {
    expect(fitPassages(passages, 1000, () => 0.5)).toEqual({ passages, trimmed: false });
  });

  it("gives each piece an equal share, passing on what a short piece doesn't use", () => {
    const long = (n: number) => Array.from({ length: n }, (_, i) => `Paragraph ${i} has some words in it.`).join("\n\n");
    const short = { label: "M1", text: "Short note." };
    const fitted = fitPassages([short, { label: "M2", text: long(50) }, { label: "M3", text: long(80) }], 600, () => 0);
    expect(fitted.trimmed).toBe(true);
    const [a, b, c] = fitted.passages;
    expect(a).toEqual(short);
    expect(b!.text.length).toBeLessThanOrEqual(295);
    expect(c!.text.length).toBeLessThanOrEqual(295);
    expect(b!.text.length).toBeGreaterThan(250);
    expect(b!.text.startsWith("Paragraph 0 ")).toBe(true);
  });

  it("starts a long piece at the paragraph the random source picks, wrapping round", () => {
    const text = ["First part here.", "Second part here.", "Third part here.", "Fourth part here."].join("\n\n");
    const fitted = fitPassages([{ label: "M1", text }], 40, () => 0.5);
    expect(fitted.passages[0]!.text.startsWith("Third part here.")).toBe(true);
    const all = fitPassages([{ label: "M1", text }], 1000, () => 0.5);
    expect(all.passages[0]!.text).toBe(text);
  });
});

describe("the offline generator", () => {
  const text = [
    "The Observer pattern lets a subject notify every listener whenever its state changes.",
    "The Strategy pattern places each algorithm behind one interface so callers can swap them.",
    "The Adapter pattern wraps an outside service so the system never depends on it directly.",
    "Short line.",
  ].join(" ");

  it("gives the same questions for the same text, and each passes the source check", async () => {
    const gen = new OfflineQuestionGenerator();
    const p = [{ label: "M1", text }];
    const first = await gen.generate(p, 5);
    expect(await gen.generate(p, 5)).toEqual(first);
    expect(first.length).toBe(3);
    const { kept, discarded } = checkQuestions(first, p);
    expect(discarded).toBe(0);
    expect(kept).toHaveLength(3);
    expect(first[0]!.prompt).toContain("_____");
    expect(first[0]!.options[first[0]!.correctIndex]).toBe("Observer"); // the first of the longest words
  });

  it("takes questions from each passage in turn, up to the count", async () => {
    const gen = new OfflineQuestionGenerator();
    const qs = await gen.generate([{ label: "M1", text }, { label: "M2", text: text.replace(/pattern/g, "design") }], 3);
    expect(qs.map((q) => q.label)).toEqual(["M1", "M2", "M1"]);
  });
});

describe("marking", () => {
  it("marks multiple choice through its marker", () => {
    const markers = new MarkerRegistry();
    expect(markers.mark({ type: "multiple_choice", correctIndex: 2 }, { choice: 2 })).toEqual({ correct: true });
    expect(markers.mark({ type: "multiple_choice", correctIndex: 2 }, { choice: 1 })).toEqual({ correct: false });
    expect(() => markers.mark({ type: "essay" as never, correctIndex: 0 }, {})).toThrow(/No marker/);
  });
});
