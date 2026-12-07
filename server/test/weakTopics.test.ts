import { describe, expect, it } from "vitest";
import { weakestFirst } from "../src/progress/ProgressService.js";
import { FakeGenerator } from "./fakeGenerator.js";
import { NOW, setup, type Student } from "./helpers.js";

const result = (right: number, answered: number, quizAt = "2026-11-02T15:00:00.000Z") => ({ right, answered, quizAt });
const topic = (name: string, lastResult: ReturnType<typeof result> | null) => ({ name, lastResult });
const names = (list: { name: string }[]) => list.map((t) => t.name);

describe("weakest first", () => {
  it("puts the lowest share right first, and never-quizzed topics last by name", () => {
    const list = [
      topic("Zeta", null),
      topic("Testing", result(4, 5)),
      topic("Alpha", null),
      topic("UML", result(1, 4)),
      topic("Patterns", result(1, 2)),
    ];
    expect(names(weakestFirst(list))).toEqual(["UML", "Patterns", "Testing", "Alpha", "Zeta"]);
  });

  it("breaks ties by the older last quiz, then by name", () => {
    const list = [
      topic("B newer", result(2, 4, "2026-11-03T10:00:00.000Z")),
      topic("A older", result(1, 2, "2026-11-01T10:00:00.000Z")),
      topic("D same", result(3, 6, "2026-11-02T10:00:00.000Z")),
      topic("c same", result(1, 2, "2026-11-02T10:00:00.000Z")),
    ];
    expect(names(weakestFirst(list))).toEqual(["A older", "c same", "D same", "B newer"]);
  });
});

/** Evenings on weekdays and days at the weekend, so exams and assignments get study blocks. */
const DEFAULT_WINDOWS = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  enabled: true,
  start: weekday === 0 || weekday === 6 ? "10:00" : "18:00",
  end: weekday === 0 || weekday === 6 ? "16:00" : "22:00",
}));

type Quiz = { id: string; questions: { id: string; options: string[]; topicName: string }[] };

const NOTES: Record<string, string> = {
  Patterns: "The Observer pattern lets a subject notify every listener when its state changes.",
  Testing: "A unit test checks one small part of the program on its own, with its inputs fixed.",
  UML: "A class diagram shows the classes of a system, their fields and how they relate.",
};

async function course() {
  const env = setup({ generator: new FakeGenerator() });
  const s = await env.newStudent();
  await s.put("/api/planner/settings", { timeZone: "America/Chicago", dailyLimitMinutes: 180, windows: DEFAULT_WINDOWS }).expect(200);
  const c = (await s.post("/api/courses", { name: "Software Engineering", code: "CS 4350" }).expect(201)).body.id as string;
  const exam = (await s.post("/api/items", { courseId: c, kind: "exam", title: "Midterm", dueAt: "2026-11-20T15:00:00.000Z" }).expect(201)).body
    .id as string;
  const add = async (topicName: string, examId: string | null) =>
    (await s.post("/api/materials", { courseId: c, topicName, note: NOTES[topicName], examId }).expect(201)).body.material as { id: string; topicId: string };
  return { ...env, s, c, exam, add };
}

/** Takes a quiz on these materials, answering each question right or wrong as listed. */
async function quiz(s: Student, courseId: string, materialIds: string[], rightOrWrong: boolean[]) {
  const q = (await s.post("/api/quizzes", { courseId, materialIds, count: 3 }).expect(201)).body as Quiz;
  for (const [i, right] of rightOrWrong.entries()) {
    const question = q.questions[i]!;
    const correct = question.options.indexOf("Right");
    await s.post(`/api/quizzes/${q.id}/questions/${question.id}/answer`, { choice: right ? correct : (correct + 1) % 4 }).expect(200);
  }
}

describe("weak topics on a course and an exam", () => {
  it("lists a course's topics weakest first, each with its last result", async () => {
    const { s, c, add } = await course();
    const patterns = await add("Patterns", null);
    const testing = await add("Testing", null);
    await add("UML", null);
    // FakeGenerator asks one question per note sentence: Patterns, then Testing.
    await quiz(s, c, [patterns.id, testing.id], [false, true]);

    const { topics } = (await s.get(`/api/courses/${c}/topics`).expect(200)).body;
    expect(topics).toEqual([
      { id: patterns.topicId, name: "Patterns", materialCount: 1, lastResult: { right: 0, answered: 1, quizAt: NOW.toISOString() } },
      { id: testing.topicId, name: "Testing", materialCount: 1, lastResult: { right: 1, answered: 1, quizAt: NOW.toISOString() } },
      { id: expect.any(String), name: "UML", materialCount: 1, lastResult: null },
    ]);
  });

  it("lists an exam's topics (those with material for it) weakest first, and its material", async () => {
    const { s, c, exam, add } = await course();
    const patterns = await add("Patterns", exam);
    await add("Testing", exam);
    await add("UML", null);
    await quiz(s, c, [patterns.id], [false]);

    const { body } = await s.get(`/api/exams/${exam}/topics`).expect(200);
    expect(body.topics.map((t: { name: string }) => t.name)).toEqual(["Patterns", "Testing"]);
    expect(body.topics[0].lastResult).toEqual({ right: 0, answered: 1, quizAt: NOW.toISOString() });
    expect(body.topics[1].lastResult).toBeNull();
    expect(body.materials.map((m: { examId: string }) => m.examId)).toEqual([exam, exam]);
  });

  it("shows nothing for an exam turned into an assignment, and refuses another student's exam", async () => {
    const { s, exam, add, newStudent } = await course();
    await add("Patterns", exam);
    const other = await newStudent();
    await other.get(`/api/exams/${exam}/topics`).expect(404);
    await s.patch(`/api/items/${exam}`, { kind: "assignment" }).expect(200);
    expect((await s.get(`/api/exams/${exam}/topics`).expect(200)).body).toEqual({ topics: [], materials: [] });
  });
});

describe("topics to review on study blocks", () => {
  type Block = { itemId: string; itemKind: string; reviewTopics: { id: string; name: string; lastResult: unknown }[] };
  const blocksOf = async (s: Student, itemId: string, path = "/api/schedule/overview") =>
    ((await s.get(path).expect(200)).body.blocks as Block[]).filter((b) => b.itemId === itemId);

  it("lists an exam's quizzed topics weakest first on every one of its blocks", async () => {
    const { s, c, exam, add } = await course();
    const patterns = await add("Patterns", exam);
    const testing = await add("Testing", exam);
    await add("UML", exam); // never quizzed: not listed
    await quiz(s, c, [patterns.id, testing.id], [true, false]);

    const blocks = await blocksOf(s, exam);
    expect(blocks.length).toBeGreaterThan(1);
    for (const b of blocks) {
      expect(b.reviewTopics).toEqual([
        { id: testing.topicId, name: "Testing", lastResult: { right: 0, answered: 1, quizAt: NOW.toISOString() } },
        { id: patterns.topicId, name: "Patterns", lastResult: { right: 1, answered: 1, quizAt: NOW.toISOString() } },
      ]);
    }
    const week = await blocksOf(s, exam, "/api/schedule/week?from=2026-11-09T00:00:00Z&days=14");
    expect(week.length).toBeGreaterThan(0);
    expect(week[0]!.reviewTopics.map((t) => t.name)).toEqual(["Testing", "Patterns"]);
  });

  it("lists none for an exam without quiz results, and never for an assignment", async () => {
    const { s, c, exam, add } = await course();
    const patterns = await add("Patterns", null);
    await quiz(s, c, [patterns.id], [false]); // a result, but not for this exam's material
    const essay = (await s.post("/api/items", { courseId: c, kind: "assignment", title: "Essay", dueAt: "2026-11-18T15:00:00.000Z" }).expect(201))
      .body.id as string;

    const examBlocks = await blocksOf(s, exam);
    expect(examBlocks.length).toBeGreaterThan(0);
    for (const b of examBlocks) expect(b.reviewTopics).toEqual([]);
    const essayBlocks = await blocksOf(s, essay);
    expect(essayBlocks.length).toBeGreaterThan(0);
    for (const b of essayBlocks) expect(b.reviewTopics).toEqual([]);
  });
});
