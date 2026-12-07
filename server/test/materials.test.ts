import { describe, expect, it } from "vitest";
import { NOW, setup, type Student } from "./helpers.js";
import { makePdf } from "./pdfFixture.js";
import { makePptx } from "./pptxFixture.js";

const LITTLE_TEXT =
  "Cue found little text in these slides. Scanned slides and text inside pictures can't be read. Add a note in your own words so quizzes have something to use.";
const lecture = () =>
  makePdf([
    "Week 3: Design patterns\nThe Observer pattern lets a subject notify every listener when its state changes.",
    "The Strategy pattern puts each algorithm behind one interface, so the caller can swap it at run time.\nThe Adapter pattern wraps an outside service so the rest of the system never depends on it directly.",
  ]);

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

  describe("slide files", () => {
    it("saves the text of a PDF with a note, and shows the text Cue read", async () => {
      const { newStudent } = setup();
      const s = await newStudent();
      const c = await course(s);
      const res = await s
        .upload("post", "/api/materials", { courseId: c, topicName: "Patterns", note: "Read before the midterm" }, { bytes: lecture(), name: "Week 3.pdf" })
        .expect(201);
      expect(res.body.warning).toBeNull();
      expect(res.body.material).toMatchObject({ note: "Read before the midterm", slideName: "Week 3.pdf", slidePages: 2, littleText: false });
      expect(res.body.material).not.toHaveProperty("slideText");
      const detail = (await s.get(`/api/materials/${res.body.material.id}`).expect(200)).body;
      expect(detail.slideText).toContain("The Observer pattern lets a subject notify every listener");
      expect(detail.slideText).toContain("\n\nThe Strategy pattern");
    });

    it("saves the text of a PowerPoint file, slide by slide, and warns when it has little text", async () => {
      const { newStudent } = setup();
      const s = await newStudent();
      const c = await course(s);
      const deck = makePptx([
        [["The Observer pattern lets a subject notify every listener when its state changes, without knowing their classes."], ["Each listener registers itself with the subject."]],
        [["The Strategy pattern puts each algorithm behind one interface, so the caller can swap it at run time."], ["Sorting and routing are common examples."]],
      ]);
      const res = await s.upload("post", "/api/materials", { courseId: c, topicName: "Patterns" }, { bytes: deck, name: "Week 3.pptx" }).expect(201);
      expect(res.body.warning).toBeNull();
      expect(res.body.material).toMatchObject({ slideName: "Week 3.pptx", slidePages: 2, littleText: false });
      const detail = (await s.get(`/api/materials/${res.body.material.id}`).expect(200)).body;
      expect(detail.slideText).toMatch(/^The Observer pattern[^]*\n\nThe Strategy pattern/);

      const pictures = makePptx([[], [["Fig. 1"]], []]);
      const scans = await s.upload("post", "/api/materials", { courseId: c, topicName: "Scans" }, { bytes: pictures, name: "photos.pptx" }).expect(201);
      expect(scans.body.warning).toBe(LITTLE_TEXT);
      expect(scans.body.material).toMatchObject({ littleText: true, slidePages: 3 });
    });

    it("keeps only the file's own name", async () => {
      const { newStudent } = setup();
      const s = await newStudent();
      const c = await course(s);
      const res = await s.upload("post", "/api/materials", { courseId: c, topicName: "Patterns" }, { bytes: lecture(), name: "../../etc/Week 3.pdf" }).expect(201);
      expect(res.body.material.slideName).toBe("Week 3.pdf");
    });

    it("saves slides with little text, and warns", async () => {
      const { newStudent } = setup();
      const s = await newStudent();
      const c = await course(s);
      const res = await s.upload("post", "/api/materials", { courseId: c, topicName: "Scans" }, { bytes: makePdf(["", "", "Fig. 1"]), name: "scan.pdf" }).expect(201);
      expect(res.body.warning).toBe(LITTLE_TEXT);
      expect(res.body.material).toMatchObject({ littleText: true, slidePages: 3 });
      expect((await s.get(`/api/topics/${res.body.material.topicId}`).expect(200)).body.materials[0].littleText).toBe(true);
    });

    it("refuses a file it can't read and saves nothing", async () => {
      const { newStudent } = setup();
      const s = await newStudent();
      const c = await course(s);
      const res = await s
        .upload("post", "/api/materials", { courseId: c, topicName: "Notes", note: "Keep me" }, { bytes: Buffer.from("plain text"), name: "slides.pdf" })
        .expect(400);
      expect(res.body).toEqual({ error: "unreadable_file", message: "Cue can't read this file. Use a PDF or PowerPoint (.pptx) file." });
      expect((await s.get(`/api/courses/${c}/topics`).expect(200)).body.topics).toEqual([]);
      await s.upload("post", "/api/materials", { courseId: c, topicName: "Notes" }, { bytes: makePdf(["x"], { encrypt: true }), name: "locked.pdf" }).expect(400);
    });

    it("refuses a file over 25 MB", async () => {
      const { newStudent } = setup();
      const s = await newStudent();
      const c = await course(s);
      const big = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(25 * 1024 * 1024 + 1)]);
      const res = await s.upload("post", "/api/materials", { courseId: c, topicName: "Big" }, { bytes: big, name: "big.pdf" }).expect(413);
      expect(res.body).toEqual({ error: "file_too_large", message: "This file is too large. Cue reads slide files up to 25 MB." });
    });

    it("warns when the text was cut", async () => {
      const { newStudent } = setup({ slideReader: async () => ({ text: "Plenty of text. ".repeat(100), pages: 10, cut: true }) });
      const s = await newStudent();
      const c = await course(s);
      const res = await s.upload("post", "/api/materials", { courseId: c, topicName: "Long" }, { bytes: lecture(), name: "long.pdf" }).expect(201);
      expect(res.body.warning).toBe("These slides have more text than Cue keeps, so Cue kept the first part.");
    });

    it("replaces and removes slides, and treats empty form fields as none", async () => {
      const { newStudent } = setup();
      const s = await newStudent();
      const c = await course(s);
      const midterm = await item(s, "Midterm", "exam", c);
      const first = (
        await s.upload("post", "/api/materials", { courseId: c, topicName: "Patterns", note: "My note", examId: midterm }, { bytes: lecture(), name: "a.pdf" }).expect(201)
      ).body.material;

      const replaced = (await s.upload("patch", `/api/materials/${first.id}`, {}, { bytes: makePdf(["", ""]), name: "b.pdf" }).expect(200)).body;
      expect(replaced.material).toMatchObject({ slideName: "b.pdf", littleText: true, note: "My note", examId: midterm });
      expect(replaced.warning).toBe(LITTLE_TEXT);

      const cleared = (await s.upload("patch", `/api/materials/${first.id}`, { removeSlides: "1", examId: "" }).expect(200)).body;
      expect(cleared.material).toMatchObject({ slideName: null, slidePages: null, littleText: false, examId: null, note: "My note" });
      expect(cleared.warning).toBeNull();
      expect((await s.get(`/api/materials/${first.id}`).expect(200)).body.slideText).toBeNull();

      // With no slides left, the note can't be removed too.
      await s.upload("patch", `/api/materials/${first.id}`, { note: "" }).expect(400);
      await s.upload("patch", `/api/materials/${first.id}`, { removeSlides: "1" }, { bytes: lecture(), name: "c.pdf" }).expect(400);
    });

    it("lets slides stand alone, and a note go when slides stay", async () => {
      const { newStudent } = setup();
      const s = await newStudent();
      const c = await course(s);
      const m = (await s.upload("post", "/api/materials", { courseId: c, topicName: "Patterns", note: "temp" }, { bytes: lecture(), name: "a.pdf" }).expect(201)).body.material;
      expect((await s.upload("patch", `/api/materials/${m.id}`, { note: "" }).expect(200)).body.material).toMatchObject({ note: null, slideName: "a.pdf" });
    });
  });
});
