import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { FakeGenerator } from "./fakeGenerator.js";
import { loginAs, setup, type Student } from "./helpers.js";

type Db = ReturnType<typeof setup>["db"];
const count = (db: Db, sql: string, ...args: unknown[]) => (db.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).get(...args) as { n: number }).n;

const OBSERVER = "The Observer pattern lets a subject notify every listener when its state changes.";
const UML = "A class diagram shows the classes of a system, their fields and how they relate to each other.";

async function logIn(s: Student, code: string) {
  const res = await loginAs(s, code);
  expect(res.status).toBe(200);
  if (res.body.deviceToken) s.useToken(res.body.deviceToken);
  return res.body;
}

/**
 * Maya's account, synced from Canvas, with a topic on Software Engineering; and a second phone whose
 * unlinked account was made before accounts were linked, so it has Canvas courses and an exam of its own.
 */
async function world() {
  const t = setup({ generator: new FakeGenerator() });
  t.login.users = { maya: "1" };
  const { db, accounts, newStudent } = t;

  const a = await newStudent();
  await logIn(a, "maya");
  const preview = (await a.post("/api/canvas/sync").expect(200)).body;
  const midtermKey = preview.newItems.find((i: { title: string }) => i.title === "Midterm Exam").key;
  await a
    .post("/api/canvas/sync/confirm", { syncId: preview.syncId, accept: preview.newItems.map((i: { key: string }) => i.key), dates: { [midtermKey]: "2026-11-20T15:00:00Z" } })
    .expect(200);
  const mayaCourses = (await a.get("/api/courses").expect(200)).body.courses as { id: string; name: string }[];
  const mayaSE = mayaCourses.find((c) => c.name === "Software Engineering")!.id;
  const mayaMidterm = (db.prepare("SELECT id, external_id FROM items WHERE title = 'Midterm Exam'").get() as { id: string; external_id: string });
  await a.post("/api/materials", { courseId: mayaSE, topicName: "Patterns", note: "Maya's own note on patterns." }).expect(201);

  const b = await newStudent();
  const old = accounts.findByToken(b.token)!;
  const legacyCourse = (externalId: string, name: string) => {
    const id = randomUUID();
    db.prepare("INSERT INTO courses (id, student_id, source, external_id, name) VALUES (?, ?, 'canvas', ?, ?)").run(id, old, externalId, name);
    return id;
  };
  const se = legacyCourse("101", "Software Engineering"); // Maya has this course
  const oldCourse = legacyCourse("777", "Old Canvas course"); // Maya doesn't
  const exam = randomUUID();
  db.prepare(
    `INSERT INTO items (id, student_id, course_id, source, external_id, kind, title, due_at, created_at, updated_at)
     VALUES (?, ?, ?, 'canvas', ?, 'exam', 'Midterm Exam', '2026-11-20T15:00:00.000Z', 'x', 'x')`,
  ).run(exam, old, se, mayaMidterm.external_id);
  const reading = (await b.post("/api/courses", { name: "Reading group" }).expect(201)).body.id as string;

  const add = async (courseId: string, topicName: string, note: string, examId: string | null = null) =>
    (await b.post("/api/materials", { courseId, topicName, note, examId }).expect(201)).body.material as { id: string; topicId: string };
  const patterns = await add(se, "patterns", OBSERVER, exam); // same name as Maya's topic, other case: merged
  const uml = await add(se, "UML", UML, exam); // Maya has no UML topic: moved to her course
  await add(oldCourse, "History", "Notes on a course Maya's Canvas doesn't have.");
  await add(reading, "Chapters", "Chapter 4 is about trust.");
  const quiz = (await b.post("/api/quizzes", { courseId: se, examId: exam, materialIds: [patterns.id, uml.id], count: 3 }).expect(201)).body as {
    id: string;
    questions: { id: string; options: string[] }[];
  };
  for (const q of quiz.questions) await b.post(`/api/quizzes/${quiz.id}/questions/${q.id}/answer`, { choice: q.options.indexOf("Right") }).expect(200);

  return { ...t, a, b, old, mayaSE, mayaMidterm, quizId: quiz.id };
}

describe("an account switch moves the student's material", () => {
  it("moves topics, material, quizzes and results, re-pointing those on Canvas courses, and loses nothing", async () => {
    const { db, b, old, mayaSE, mayaMidterm, quizId } = await world();
    const before = { materials: count(db, "materials"), questions: count(db, "quiz_questions"), results: count(db, "topic_results") };
    expect(before.results).toBeGreaterThan(0);

    await logIn(b, "maya");

    // Everything the student wrote is still there, now Maya's; nothing is left on the old account.
    expect(count(db, "materials")).toBe(before.materials);
    expect(count(db, "quiz_questions")).toBe(before.questions);
    expect(count(db, "topic_results")).toBe(before.results);
    for (const table of ["topics", "materials", "quizzes", "quiz_questions", "topic_results", "courses", "items"]) {
      expect([table, count(db, `${table} WHERE student_id = ?`, old)]).toEqual([table, 0]);
    }

    // On Software Engineering, "patterns" merged into Maya's "Patterns", and UML moved to her course with its result.
    const topics = (await b.get(`/api/courses/${mayaSE}/topics`).expect(200)).body.topics as {
      name: string;
      materialCount: number;
      lastResult: { right: number; answered: number } | null;
    }[];
    expect(topics.map((t) => [t.name, t.materialCount])).toEqual(
      expect.arrayContaining([
        ["Patterns", 2],
        ["UML", 1],
      ]),
    );
    expect(topics).toHaveLength(2);
    expect(topics.find((t) => t.name === "UML")!.lastResult).toMatchObject({ right: 1, answered: 1 });
    expect(topics.find((t) => t.name === "Patterns")!.lastResult).toMatchObject({ right: 1, answered: 1 });

    // Material for the old account's copy of the exam now belongs to Maya's exam, and so does the quiz.
    expect(db.prepare("SELECT exam_item_id FROM materials WHERE note = ?").get(OBSERVER)).toEqual({ exam_item_id: mayaMidterm.id });
    expect(db.prepare("SELECT course_id, exam_item_id FROM quizzes WHERE id = ?").get(quizId)).toEqual({ course_id: mayaSE, exam_item_id: mayaMidterm.id });
    const result = (await b.get(`/api/quizzes/${quizId}/result`).expect(200)).body;
    expect(result.answered).toBeGreaterThan(0);

    // A Canvas course Maya doesn't have moves with its topics; the hand-added course moves as before.
    const courses = (await b.get("/api/courses").expect(200)).body.courses as { id: string; name: string }[];
    for (const name of ["Old Canvas course", "Reading group"]) {
      const c = courses.find((x) => x.name === name)!;
      const list = (await b.get(`/api/courses/${c.id}/topics`).expect(200)).body.topics;
      expect(list).toHaveLength(1);
    }
  });

  it("keeps a second copy of a Canvas file as an upload when merging into a topic that has the file", async () => {
    const { db, accounts, newStudent, login } = setup();
    login.users = { maya: "1" };
    const a = await newStudent();
    await logIn(a, "maya");
    const maya = accounts.findByToken(a.token)!;
    const b = await newStudent();
    const old = accounts.findByToken(b.token)!;
    const course = (await b.post("/api/courses", { name: "Reading group" }).expect(201)).body.id as string;
    // Both accounts get a "Readings" topic in the same course, each holding the same Canvas file.
    db.prepare("UPDATE courses SET student_id = ? WHERE id = ?").run(maya, course);
    const topic = (student: string, id: string) =>
      db.prepare("INSERT INTO topics VALUES (?, ?, ?, 'Readings', 'x', 'x')").run(id, student, course);
    const material = (student: string, id: string, topicId: string, note: string) =>
      db
        .prepare(
          `INSERT INTO materials (id, student_id, topic_id, note, slide_name, slide_text, slide_pages, source, canvas_file_id, canvas_updated_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'Week 1.pdf', 'text', 1, 'canvas', '90001', 'u', 'x', 'x')`,
        )
        .run(id, student, topicId, note);
    topic(maya, "t-maya");
    topic(old, "t-old");
    material(maya, "m-maya", "t-maya", "Maya's copy");
    material(old, "m-old", "t-old", "My own note on it");

    await logIn(b, "maya");

    expect(db.prepare("SELECT id, topic_id, source, canvas_file_id, note FROM materials ORDER BY id").all()).toEqual([
      { id: "m-maya", topic_id: "t-maya", source: "canvas", canvas_file_id: "90001", note: "Maya's copy" },
      { id: "m-old", topic_id: "t-maya", source: "upload", canvas_file_id: null, note: "My own note on it" },
    ]);
    expect(count(db, "topics")).toBe(1);
  });
});
