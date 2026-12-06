import { describe, expect, it } from "vitest";
import { NOW, setup, type Student } from "./helpers.js";

const DAY = 24 * 60 * 60 * 1000;
const at = (days: number) => new Date(NOW.getTime() + days * DAY).toISOString();

async function course(s: Student, name = "Software Engineering", code: string | null = "CS 4350") {
  return (await s.post("/api/courses", { name, code }).expect(201)).body.id as string;
}

async function item(s: Student, title: string, kind: "exam" | "assignment", courseId: string | null) {
  return (await s.post("/api/items", { title, kind, dueAt: at(10), courseId }).expect(201)).body.id as string;
}

async function note(s: Student, courseId: string, topicName: string, text: string, examId?: string) {
  return (await s.post("/api/materials", { courseId, topicName, note: text, ...(examId ? { examId } : {}) }).expect(201)).body;
}

describe("topics and notes", () => {
  it("adds notes under a topic named in the request, reusing the topic whatever its case", async () => {
    const { newStudent } = setup();
    const s = await newStudent();
    const c = await course(s);
    const first = await note(s, c, "  Design   patterns ", "Observer decouples the subject from its listeners.");
    const second = await note(s, c, "design PATTERNS", "Strategy swaps an algorithm behind one interface.");
    expect(first.warning).toBeNull();
    expect(second.material.topicId).toBe(first.material.topicId);

    const topics = (await s.get(`/api/courses/${c}/topics`).expect(200)).body.topics;
    expect(topics).toEqual([{ id: first.material.topicId, name: "Design patterns", materialCount: 2, lastResult: null }]);
    const topic = (await s.get(`/api/topics/${first.material.topicId}`).expect(200)).body;
    expect(topic.topic.name).toBe("Design patterns");
    expect(topic.materials.map((m: { note: string }) => m.note)).toEqual([
      "Observer decouples the subject from its listeners.",
      "Strategy swaps an algorithm behind one interface.",
    ]);
  });

  it("refuses material with nothing in it, a note that is too long, and a bad topic name", async () => {
    const { newStudent } = setup();
    const s = await newStudent();
    const c = await course(s);
    expect((await s.post("/api/materials", { courseId: c, topicName: "UML" }).expect(400)).body.error).toBe("invalid_request");
    await s.post("/api/materials", { courseId: c, topicName: "UML", note: "   " }).expect(400);
    await s.post("/api/materials", { courseId: c, topicName: "UML", note: "x".repeat(10_001) }).expect(400);
    await s.post("/api/materials", { courseId: c, topicName: "x".repeat(81), note: "ok" }).expect(400);
    await s.post("/api/materials", { courseId: c, topicName: " ", note: "ok" }).expect(400);
    await s.post("/api/materials", { note: "no topic" }).expect(400);
    expect((await s.get(`/api/courses/${c}/topics`).expect(200)).body.topics).toEqual([]);
  });

  it("adds and renames topics; a name already in the course is refused", async () => {
    const { newStudent } = setup();
    const s = await newStudent();
    const c = await course(s);
    const uml = (await s.post(`/api/courses/${c}/topics`, { name: "UML" }).expect(201)).body;
    await s.post(`/api/courses/${c}/topics`, { name: "Testing" }).expect(201);
    expect((await s.post(`/api/courses/${c}/topics`, { name: "uml" }).expect(409)).body.error).toBe("topic_exists");
    expect((await s.patch(`/api/topics/${uml.id}`, { name: "TESTING" }).expect(409)).body.error).toBe("topic_exists");
    expect((await s.patch(`/api/topics/${uml.id}`, { name: "Uml diagrams" }).expect(200)).body.name).toBe("Uml diagrams");
    // Renaming a topic to itself in another case is fine.
    await s.patch(`/api/topics/${uml.id}`, { name: "UML Diagrams" }).expect(200);
    const names = (await s.get(`/api/courses/${c}/topics`).expect(200)).body.topics.map((t: { name: string }) => t.name);
    expect(names).toEqual(["Testing", "UML Diagrams"]);
  });

  it("links material to an exam of the same course only", async () => {
    const { newStudent } = setup();
    const s = await newStudent();
    const c = await course(s);
    const other = await course(s, "Databases", "CS 4420");
    const midterm = await item(s, "Midterm", "exam", c);
    const homework = await item(s, "Homework 3", "assignment", c);
    const dbExam = await item(s, "DB final", "exam", other);
    const looseExam = await item(s, "Quiz day", "exam", null);

    const linked = await note(s, c, "UML", "Class diagrams show structure.", midterm);
    expect(linked.material).toMatchObject({ examId: midterm, examTitle: "Midterm" });
    for (const examId of [homework, dbExam, looseExam]) {
      await s.post("/api/materials", { courseId: c, topicName: "UML", note: "x", examId }).expect(400);
    }

    // A no-course exam can be put in the course first (what the material sheet does), then linked.
    await s.patch(`/api/items/${looseExam}`, { courseId: c }).expect(200);
    expect((await note(s, c, "UML", "Sequence diagrams show order.", looseExam)).material.examId).toBe(looseExam);
  });

  it("edits a note, moves material within the course, and keeps a note or slides", async () => {
    const { newStudent } = setup();
    const s = await newStudent();
    const c = await course(s);
    const other = await course(s, "Databases", "CS 4420");
    const { material } = await note(s, c, "UML", "Old text");
    const testing = (await s.post(`/api/courses/${c}/topics`, { name: "Testing" }).expect(201)).body.id;
    const elsewhere = (await s.post(`/api/courses/${other}/topics`, { name: "SQL" }).expect(201)).body.id;

    const edited = (await s.patch(`/api/materials/${material.id}`, { note: " New text ", topicId: testing }).expect(200)).body;
    expect(edited.material).toMatchObject({ note: "New text", topicId: testing });
    expect(edited.warning).toBeNull();
    await s.patch(`/api/materials/${material.id}`, { topicId: elsewhere }).expect(400);
    await s.patch(`/api/materials/${material.id}`, { note: null }).expect(400);
    await s.patch(`/api/materials/${material.id}`, { note: "" }).expect(400);
    expect((await s.get(`/api/materials/${material.id}`).expect(200)).body).toMatchObject({ note: "New text", slideText: null });
  });

  it("keeps material when its exam is deleted, and deletes material with its topic", async () => {
    const { newStudent } = setup();
    const s = await newStudent();
    const c = await course(s);
    const midterm = await item(s, "Midterm", "exam", c);
    const { material } = await note(s, c, "UML", "Diagrams", midterm);
    await s.del(`/api/items/${midterm}`).expect(204);
    expect((await s.get(`/api/materials/${material.id}`).expect(200)).body).toMatchObject({ examId: null, examTitle: null });

    await s.del(`/api/topics/${material.topicId}`).expect(204);
    await s.get(`/api/materials/${material.id}`).expect(404);
    await s.get(`/api/topics/${material.topicId}`).expect(404);
  });

  it("deletes one piece of material", async () => {
    const { newStudent } = setup();
    const s = await newStudent();
    const c = await course(s);
    const { material } = await note(s, c, "UML", "Diagrams");
    await s.del(`/api/materials/${material.id}`).expect(204);
    await s.del(`/api/materials/${material.id}`).expect(404);
    expect((await s.get(`/api/topics/${material.topicId}`).expect(200)).body.materials).toEqual([]);
  });

  it("lists every material of a course, by topic", async () => {
    const { newStudent } = setup();
    const s = await newStudent();
    const c = await course(s);
    await note(s, c, "Testing", "Unit tests check one unit.");
    await note(s, c, "Agile", "Sprints are short.");
    const all = (await s.get(`/api/courses/${c}/material`).expect(200)).body.materials;
    expect(all.map((m: { note: string }) => m.note)).toEqual(["Sprints are short.", "Unit tests check one unit."]);
  });

  it("shows nothing of another student's courses, topics, material or exams", async () => {
    const { newStudent } = setup();
    const a = await newStudent();
    const b = await newStudent();
    const c = await course(a);
    const exam = await item(a, "Midterm", "exam", c);
    const { material } = await note(a, c, "UML", "Mine");
    const bCourse = await course(b);

    await b.get(`/api/courses/${c}/topics`).expect(404);
    await b.post(`/api/courses/${c}/topics`, { name: "X" }).expect(404);
    await b.get(`/api/courses/${c}/material`).expect(404);
    await b.get(`/api/topics/${material.topicId}`).expect(404);
    await b.patch(`/api/topics/${material.topicId}`, { name: "X" }).expect(404);
    await b.del(`/api/topics/${material.topicId}`).expect(404);
    await b.get(`/api/materials/${material.id}`).expect(404);
    await b.patch(`/api/materials/${material.id}`, { note: "theirs" }).expect(404);
    await b.del(`/api/materials/${material.id}`).expect(404);
    await b.post("/api/materials", { topicId: material.topicId, note: "x" }).expect(404);
    await b.post("/api/materials", { courseId: c, topicName: "UML", note: "x" }).expect(404);
    await b.post("/api/materials", { courseId: bCourse, topicName: "UML", note: "x", examId: exam }).expect(404);

    expect((await a.get(`/api/materials/${material.id}`).expect(200)).body.note).toBe("Mine");
  });

  it("deleting the account removes topics and material", async () => {
    const { db, newStudent } = setup();
    const s = await newStudent();
    const c = await course(s);
    await note(s, c, "UML", "Diagrams");
    await s.del("/api/account").expect(204);
    expect(db.prepare("SELECT COUNT(*) AS n FROM topics").get()).toEqual({ n: 0 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM materials").get()).toEqual({ n: 0 });
  });
});
