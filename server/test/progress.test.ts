import { describe, expect, it } from "vitest";
import { FakeGenerator } from "./fakeGenerator.js";
import { NOW, setup, type Student } from "./helpers.js";

const OBSERVER = "The Observer pattern lets a subject notify every listener when its state changes.";
const STRATEGY = "The Strategy pattern puts each algorithm behind one interface, so the caller can swap it.";
const ADAPTER = "The Adapter pattern wraps an outside service so the system never depends on it directly.";

type Quiz = { id: string; questions: { id: string; options: string[]; topicName: string }[] };

async function student() {
  const env = setup({ generator: new FakeGenerator() });
  const s = await env.newStudent();
  const c = (await s.post("/api/courses", { name: "Software Engineering", code: "CS 4350" }).expect(201)).body.id as string;
  const add = async (topicName: string, note: string) =>
    (await s.post("/api/materials", { courseId: c, topicName, note }).expect(201)).body.material as { id: string; topicId: string };
  const patterns = [await add("Patterns", OBSERVER), await add("Patterns", STRATEGY)];
  const integration = await add("Integration", ADAPTER);
  const makeQuiz = async (who: Student = s) =>
    (await who.post("/api/quizzes", { courseId: c, materialIds: [...patterns.map((m) => m.id), integration.id], count: 3 }).expect(201)).body as Quiz;
  return { ...env, s, c, patterns, integration, makeQuiz, topics: { patterns: patterns[0]!.topicId, integration: integration.topicId } };
}

/** Answers each question right or wrong, as listed. */
async function take(s: Student, quiz: Quiz, rightOrWrong: boolean[]) {
  for (const [i, right] of rightOrWrong.entries()) {
    const q = quiz.questions[i]!;
    const correct = q.options.indexOf("Right");
    await s.post(`/api/quizzes/${quiz.id}/questions/${q.id}/answer`, { choice: right ? correct : (correct + 1) % 4 }).expect(200);
  }
}

describe("the Progress Tracker", () => {
  it("records each counted answer against its question's topic", async () => {
    const { s, makeQuiz, progress, topics, db } = await student();
    const quiz = await makeQuiz();
    await take(s, quiz, [true, false, true]); // Patterns: right, wrong; Integration: right
    const sid = (db.prepare("SELECT student_id FROM quizzes").get() as { student_id: string }).student_id;
    const last = progress.lastResults(sid, [topics.patterns, topics.integration]);
    expect(last.get(topics.patterns)).toEqual({ right: 1, answered: 2, quizAt: NOW.toISOString() });
    expect(last.get(topics.integration)).toEqual({ right: 1, answered: 1, quizAt: NOW.toISOString() });
  });

  it("leaves out a question flagged before answering, and removes one flagged after", async () => {
    const { s, makeQuiz, db } = await student();
    const quiz = await makeQuiz();
    const [a, b] = quiz.questions;
    await s.post(`/api/quizzes/${quiz.id}/questions/${a!.id}/flag`).expect(204);
    await take(s, quiz, [true, true]);
    const count = () => (db.prepare("SELECT COUNT(*) AS n FROM topic_results").get() as { n: number }).n;
    expect(count()).toBe(1);
    await s.post(`/api/quizzes/${quiz.id}/questions/${b!.id}/flag`, { reason: "unclear" }).expect(204);
    expect(count()).toBe(0);
  });

  it("gives each topic the result of its last quiz only", async () => {
    const { s, makeQuiz, progress, topics, setClock, db } = await student();
    await take(s, await makeQuiz(), [true, true, false]);
    const later = new Date(NOW.getTime() + 60 * 60 * 1000);
    setClock(later);
    // The second quiz answers only the first question (Patterns): Integration keeps its first result.
    await take(s, await makeQuiz(), [false]);
    const sid = (db.prepare("SELECT student_id FROM quizzes LIMIT 1").get() as { student_id: string }).student_id;
    const last = progress.lastResults(sid, [topics.patterns, topics.integration, "no-such-topic"]);
    expect(last.get(topics.patterns)).toEqual({ right: 0, answered: 1, quizAt: later.toISOString() });
    expect(last.get(topics.integration)).toEqual({ right: 0, answered: 1, quizAt: NOW.toISOString() });
    expect(last.has("no-such-topic")).toBe(false);
  });

  it("removes a topic's results with the topic", async () => {
    const { s, makeQuiz, topics, db } = await student();
    await take(s, await makeQuiz(), [true, true, true]);
    await s.del(`/api/topics/${topics.patterns}`).expect(204);
    expect(db.prepare("SELECT topic_id FROM topic_results").all()).toEqual([{ topic_id: topics.integration }]);
  });

  it("keeps each student's results apart", async () => {
    const { s, makeQuiz, progress, topics, newStudent, db } = await student();
    await take(s, await makeQuiz(), [true, true, true]);
    const b = await newStudent();
    await b.get("/api/courses").expect(200);
    const other = (db.prepare("SELECT id FROM students").all() as { id: string }[]).map((r) => r.id);
    const owner = (db.prepare("SELECT student_id FROM quizzes").get() as { student_id: string }).student_id;
    const stranger = other.find((id) => id !== owner)!;
    expect(progress.lastResults(stranger, [topics.patterns, topics.integration]).size).toBe(0);
  });
});
