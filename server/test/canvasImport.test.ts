import { describe, expect, it } from "vitest";
import type { CanvasFile } from "../src/canvas/CanvasClient.js";
import type { FakeCanvasFile } from "../src/canvas/FakeCanvasClient.js";
import { FakeGenerator } from "./fakeGenerator.js";
import { CANVAS, setup } from "./helpers.js";
import { makePdf } from "./pdfFixture.js";
import { makePptx } from "./pptxFixture.js";

const PDF_TYPE = "application/pdf";
const PPTX_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const MB = 1024 * 1024;

function canvasFile(courseId: string, id: string, name: string, fields: Partial<CanvasFile> & { inFiles?: boolean; text?: string } = {}): FakeCanvasFile {
  const { inFiles = true, text = `Slide ${id.slice(-1)}: the observer pattern notifies every listener of a change.`, ...file } = fields;
  return {
    courseId,
    inFiles,
    bytes: makePdf([text]),
    file: {
      id,
      name,
      size: 2000,
      contentType: PDF_TYPE,
      updatedAt: "2026-10-01T00:00:00Z",
      lockedForUser: false,
      url: `https://school.instructure.com/files/${id}/download?verifier=v${id}`,
      ...file,
    },
  };
}

/** Software Engineering (Canvas 101) and Databases (Canvas 102, Files tab hidden), with the student connected. */
async function connected(opts: Parameters<typeof setup>[0] = {}) {
  const t = setup(opts);
  t.canvas.data.files = [
    canvasFile("101", "90001", "Week 1 - Introduction.pdf", { updatedAt: "2026-09-01T00:00:00Z" }),
    canvasFile("101", "90002", "Week 3 - Design patterns.pdf", { inFiles: false, updatedAt: "2026-10-15T00:00:00Z" }),
    canvasFile("101", "90003", "Final review.pdf", { lockedForUser: true, url: "" }),
    canvasFile("101", "90004", "Lecture recording.pdf", { size: 30 * MB }),
    canvasFile("101", "90005", "Syllabus.docx", { contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }),
    { ...canvasFile("101", "90006", "Not really.pdf"), bytes: new TextEncoder().encode("<html>login page</html>") },
    canvasFile("102", "90007", "SQL basics.pdf", { inFiles: false }),
    {
      ...canvasFile("101", "90008", "Week 5 - Testing.pptx", { contentType: PPTX_TYPE, updatedAt: "2026-08-01T00:00:00Z" }),
      bytes: makePptx([[["Slide 8: a unit test checks one small part of the program on its own."]], [["Mocks stand in for outside services."]]]),
    },
  ];
  t.canvas.data.modules = [
    { courseId: "101", id: "1", name: "Week 1", items: [{ type: "File", contentId: "90001" }, { type: "Page", contentId: "5" }] },
    { courseId: "101", id: "3", name: "Week 3", items: null, allItems: [{ type: "File", contentId: "90002" }, { type: "File", contentId: "90003" }] },
    { courseId: "102", id: "7", name: "Unit 1", items: [{ type: "File", contentId: "90007" }] },
  ];
  t.canvas.hiddenFiles.add("102");
  const s = await t.newStudent();
  await s.put("/api/canvas/connection", CANVAS).expect(200);
  const preview = (await s.post("/api/canvas/sync").expect(200)).body;
  const key = (title: string) => preview.newItems.find((i: { title: string }) => i.title === title).key;
  const midterm = key("Midterm Exam");
  await s
    .post("/api/canvas/sync/confirm", { syncId: preview.syncId, accept: [midterm, key("SQL homework")], dates: { [midterm]: "2026-11-20T15:00:00Z" } })
    .expect(200);
  const courses = (await s.get("/api/courses").expect(200)).body.courses as { id: string; name: string }[];
  const se = courses.find((c) => c.name === "Software Engineering")!.id;
  const databases = courses.find((c) => c.name === "Databases")!.id;
  const overview = (await s.get("/api/schedule/overview").expect(200)).body;
  const examId = [...overview.items, ...overview.undated].find((i: { title: string }) => i.title === "Midterm Exam").id as string;
  t.canvas.reads.length = 0;
  return { ...t, s, se, databases, examId };
}

const listed = (body: { files: { name: string }[] }) => body.files.map((f) => f.name);

describe("Import from Canvas: listing a course's files", () => {
  it("lists readable PDF and PowerPoint files from Files and modules, newest first, each once", async () => {
    const { s, se } = await connected();
    const { body } = await s.get(`/api/courses/${se}/canvas-files`).expect(200);
    expect(body.files).toEqual([
      { id: "90002", name: "Week 3 - Design patterns.pdf", size: 2000, updatedAt: "2026-10-15T00:00:00Z", foundIn: "Week 3", alreadyAdded: false },
      { id: "90006", name: "Not really.pdf", size: 2000, updatedAt: "2026-10-01T00:00:00Z", foundIn: "Files", alreadyAdded: false },
      { id: "90001", name: "Week 1 - Introduction.pdf", size: 2000, updatedAt: "2026-09-01T00:00:00Z", foundIn: "Week 1", alreadyAdded: false },
      { id: "90008", name: "Week 5 - Testing.pptx", size: 2000, updatedAt: "2026-08-01T00:00:00Z", foundIn: "Files", alreadyAdded: false },
    ]);
  });

  it("leaves out locked, oversized and other files", async () => {
    const { s, se } = await connected();
    const names = listed((await s.get(`/api/courses/${se}/canvas-files`).expect(200)).body);
    expect(names).not.toContain("Final review.pdf");
    expect(names).not.toContain("Lecture recording.pdf");
    expect(names).not.toContain("Syllabus.docx");
  });

  it("still lists module files when the course's Files tab is hidden", async () => {
    const { s, databases, canvas } = await connected();
    const { body } = await s.get(`/api/courses/${databases}/canvas-files`).expect(200);
    expect(body.files).toEqual([expect.objectContaining({ id: "90007", name: "SQL basics.pdf", foundIn: "Unit 1" })]);
    expect(canvas.reads).toContain("files 102");
  });

  it("refuses another student's course before asking Canvas anything", async () => {
    const { s, se, canvas, newStudent } = await connected();
    // Another phone, connected to its own Canvas account.
    const other = await newStudent();
    canvas.userId = "43";
    await other.put("/api/canvas/connection", { ...CANVAS, token: "another-students-token-0987654321" }).expect(200);
    canvas.userId = "42";
    canvas.reads.length = 0;
    await other.get(`/api/courses/${se}/canvas-files`).expect(404);
    const res = await other.post("/api/materials/import", { courseId: se, topicName: "Mine", canvasFileIds: ["90001"] }).expect(404);
    expect(res.body.error).toBe("not_found");
    expect(canvas.reads).toEqual([]);
    expect((await s.get(`/api/courses/${se}/topics`).expect(200)).body.topics).toEqual([]);
  });

  it("refuses a course the student added themselves", async () => {
    const { s, canvas } = await connected();
    const manual = (await s.post("/api/courses", { name: "Statistics", code: null }).expect(201)).body.id;
    expect((await s.get(`/api/courses/${manual}/canvas-files`).expect(400)).body.error).toBe("not_canvas_course");
    expect(canvas.reads).toEqual([]);
  });

  it("says when Canvas no longer accepts the token", async () => {
    const { s, se, deadTokens } = await connected();
    deadTokens.add(CANVAS.token);
    expect((await s.get(`/api/courses/${se}/canvas-files`).expect(409)).body.error).toBe("canvas_token_rejected");
  });
});

describe("Import from Canvas: adding files", () => {
  it("adds each file as its own material under a new topic and the exam, keeping only text", async () => {
    const { s, se, examId, db } = await connected();
    const { body } = await s
      .post("/api/materials/import", { courseId: se, topicName: "Patterns", examId, canvasFileIds: ["90002", "90001"] })
      .expect(200);
    expect(body.results).toHaveLength(2);
    expect(body.results.map((r: { error: unknown }) => r.error)).toEqual([null, null]);
    expect(body.results[0].material).toMatchObject({ slideName: "Week 3 - Design patterns.pdf", slidePages: 1, source: "canvas", examId });

    const topics = (await s.get(`/api/courses/${se}/topics`).expect(200)).body.topics;
    expect(topics).toEqual([expect.objectContaining({ name: "Patterns", materialCount: 2 })]);
    const stored = db.prepare("SELECT source, canvas_file_id, canvas_updated_at, slide_text FROM materials ORDER BY canvas_file_id").all();
    expect(stored).toEqual([
      { source: "canvas", canvas_file_id: "90001", canvas_updated_at: "2026-09-01T00:00:00Z", slide_text: expect.stringContaining("observer pattern") },
      { source: "canvas", canvas_file_id: "90002", canvas_updated_at: "2026-10-15T00:00:00Z", slide_text: expect.stringContaining("observer pattern") },
    ]);
    const files = (await s.get(`/api/courses/${se}/canvas-files?topicId=${topics[0].id}`).expect(200)).body.files;
    expect(files.filter((f: { alreadyAdded: boolean }) => f.alreadyAdded).map((f: { id: string }) => f.id).sort()).toEqual(["90001", "90002"]);
  });

  it("refuses a file already in the topic without downloading it again", async () => {
    const { s, se, canvas } = await connected();
    await s.post("/api/materials/import", { courseId: se, topicName: "Intro", canvasFileIds: ["90001"] }).expect(200);
    canvas.reads.length = 0;
    const { body } = await s.post("/api/materials/import", { courseId: se, topicName: "intro", canvasFileIds: ["90001"] }).expect(200);
    expect(body.results[0]).toEqual({
      canvasFileId: "90001",
      material: null,
      warning: null,
      error: { error: "already_added", message: "This file is already in this topic." },
    });
    expect(canvas.reads.filter((r) => r.startsWith("download"))).toEqual([]);
  });

  it("adds what it can and says why each other file couldn't be added", async () => {
    const { s, se } = await connected();
    const { body } = await s
      .post("/api/materials/import", { courseId: se, topicName: "Mixed", canvasFileIds: ["90001", "90003", "90004", "90006", "99999"] })
      .expect(200);
    const errors = body.results.map((r: { error: { error: string } | null }) => r.error?.error ?? null);
    expect(errors).toEqual([null, "canvas_file_locked", "file_too_large", "unreadable_file", "canvas_file_gone"]);
    expect(body.results[1].error.message).toBe("This file is locked in Canvas, so Cue can't read it.");
    expect(body.results[4].error.message).toBe("This file is no longer in Canvas.");
  });

  it("imports a PowerPoint file's text like an uploaded one", async () => {
    const { s, se, db } = await connected();
    const { body } = await s.post("/api/materials/import", { courseId: se, topicName: "Testing", canvasFileIds: ["90008"] }).expect(200);
    expect(body.results[0].error).toBeNull();
    expect(body.results[0].material).toMatchObject({ slideName: "Week 5 - Testing.pptx", slidePages: 2, source: "canvas" });
    expect(db.prepare("SELECT slide_text FROM materials").get()).toEqual({
      slide_text: "Slide 8: a unit test checks one small part of the program on its own.\n\nMocks stand in for outside services.",
    });
  });

  it("refuses bytes that aren't really a PDF or PowerPoint file", async () => {
    const { s, se, db } = await connected();
    const { body } = await s.post("/api/materials/import", { courseId: se, topicName: "Fake", canvasFileIds: ["90006"] }).expect(200);
    expect(body.results[0].error.error).toBe("unreadable_file");
    expect(db.prepare("SELECT COUNT(*) AS n FROM materials").get()).toEqual({ n: 0 });
  });

  it("saves a note only with a single file, and at most five files at a time", async () => {
    const { s, se } = await connected();
    await s.post("/api/materials/import", { courseId: se, topicName: "X", note: "Mine", canvasFileIds: ["90001", "90002"] }).expect(400);
    await s.post("/api/materials/import", { courseId: se, topicName: "X", canvasFileIds: ["1", "2", "3", "4", "5", "6"] }).expect(400);
    await s.post("/api/materials/import", { courseId: se, topicName: "X", canvasFileIds: ["../../users/self"] }).expect(400);
    const { body } = await s.post("/api/materials/import", { courseId: se, topicName: "X", note: "My summary", canvasFileIds: ["90001"] }).expect(200);
    expect(body.results[0].material).toMatchObject({ note: "My summary", source: "canvas" });
  });

  it("replaces a material's slides from Canvas, and an upload or removal makes it no longer from Canvas", async () => {
    const { s, se, db } = await connected();
    const added = (await s.post("/api/materials", { courseId: se, topicName: "Intro", note: "A note" }).expect(201)).body.material;
    expect(added.source).toBe("upload");
    const replaced = (await s.patch(`/api/materials/${added.id}`, { canvasFileId: "90001" }).expect(200)).body.material;
    expect(replaced).toMatchObject({ slideName: "Week 1 - Introduction.pdf", source: "canvas", note: "A note" });
    const removed = (await s.patch(`/api/materials/${added.id}`, { removeSlides: true }).expect(200)).body.material;
    expect(removed).toMatchObject({ slideName: null, source: "upload" });
    expect(db.prepare("SELECT canvas_file_id, canvas_updated_at FROM materials").get()).toEqual({ canvas_file_id: null, canvas_updated_at: null });
  });

  it("refuses replacing slides with a file the topic already has", async () => {
    const { s, se } = await connected();
    const first = (await s.post("/api/materials/import", { courseId: se, topicName: "Intro", canvasFileIds: ["90001"] }).expect(200)).body;
    const note = (await s.post("/api/materials", { topicId: first.results[0].material.topicId, note: "Other" }).expect(201)).body.material;
    const res = await s.patch(`/api/materials/${note.id}`, { canvasFileId: "90001" }).expect(409);
    expect(res.body.error).toBe("already_added");
  });

  it("sends nothing about the student, the course or the Canvas files to the question service", async () => {
    const generator = new FakeGenerator();
    const { s, se } = await connected({ generator });
    const { body } = await s
      .post("/api/materials/import", { courseId: se, topicName: "Patterns", canvasFileIds: ["90001", "90002"] })
      .expect(200);
    const ids = body.results.map((r: { material: { id: string } }) => r.material.id);
    await s.post("/api/quizzes", { courseId: se, materialIds: ids, count: 3 }).expect(201);

    expect(generator.calls).toHaveLength(1);
    const sent = JSON.stringify(generator.calls[0]);
    expect(sent).toContain("observer pattern");
    for (const secret of ["Week 1 - Introduction.pdf", "Design patterns.pdf", "Software Engineering", "CS 4350", "Patterns", "90001", "90002", "101", CANVAS.token, "school.instructure.com", se, s.token]) {
      expect(sent).not.toContain(secret);
    }
  });
});
