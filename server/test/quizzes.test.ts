import { describe, expect, it } from "vitest";
import { FakeGenerator, question } from "./fakeGenerator.js";
import { NOW, setup, type Student } from "./helpers.js";

const OBSERVER = "The Observer pattern lets a subject notify every listener when its state changes.";
const STRATEGY = "The Strategy pattern puts each algorithm behind one interface, so the caller can swap it.";
const ADAPTER = "The Adapter pattern wraps an outside service so the system never depends on it directly.";
const DAY = 24 * 60 * 60 * 1000;

async function course(s: Student, name = "Software Engineering", code = "CS 4350") {
  return (await s.post("/api/courses", { name, code }).expect(201)).body.id as string;
}

async function exam(s: Student, courseId: string, title = "Midterm Exam") {
  return (await s.post("/api/items", { title, kind: "exam", dueAt: new Date(NOW.getTime() + 10 * DAY).toISOString(), courseId }).expect(201)).body
    .id as string;
}

async function note(s: Student, courseId: string, topicName: string, text: string, examId?: string) {
  return (await s.post("/api/materials", { courseId, topicName, note: text, ...(examId ? { examId } : {}) }).expect(201)).body.material as {
    id: string;
    topicId: string;
  };
}

/** A student with a course, an exam, and three notes in two topics; the first two are for the exam. */
async function student(opts: Parameters<typeof setup>[0] = {}) {
  const generator = new FakeGenerator();
  const env = setup({ generator, ...opts });
  const s = await env.newStudent();
  const c = await course(s);
  const mid = await exam(s, c);
  const observer = await note(s, c, "Design patterns", OBSERVER, mid);
  const strategy = await note(s, c, "Design patterns", STRATEGY, mid);
  const adapter = await note(s, c, "Integration", ADAPTER);
  return { ...env, generator: (opts.generator as FakeGenerator | undefined) ?? generator, s, c, mid, observer, strategy, adapter };
}

const quiz = (s: Student, body: object) => s.post("/api/quizzes", body);

describe("making a quiz", () => {
  it("sends only the selected text under labels, and returns questions without their answers", async () => {
    const { s, c, observer, adapter, generator } = await student();
    const res = await quiz(s, { courseId: c, materialIds: [observer.id, adapter.id], count: 5 }).expect(201);

    expect(generator.calls).toEqual([
      {
        passages: [
          { label: "M1", text: OBSERVER },
          { label: "M2", text: ADAPTER },
        ],
        count: 5,
      },
    ]);
    expect(res.body).toMatchObject({ generator: "claude", trimmed: false, discarded: 0 });
    expect(res.body.questions).toHaveLength(2);
    const [first] = res.body.questions;
    expect(Object.keys(first).sort()).toEqual(["id", "options", "position", "prompt", "topicName"]);
    expect(first).toMatchObject({ position: 1, topicName: "Design patterns" });
    expect(res.body.questions[1].topicName).toBe("Integration");
  });

  it("sends nothing about the student, course, topics or exam (N3)", async () => {
    const { s, c, mid, observer, strategy, generator } = await student();
    await quiz(s, { courseId: c, examId: mid, materialIds: [observer.id, strategy.id], count: 3 }).expect(201);
    const sent = JSON.stringify(generator.calls);
    for (const secret of [s.token, c, mid, observer.id, observer.topicId, "Software Engineering", "CS 4350", "Midterm Exam", "Design patterns"]) {
      expect(sent).not.toContain(secret);
    }
  });

  it("uses only the exam's material for an exam quiz, refusing the whole request otherwise (N1)", async () => {
    const { s, c, mid, observer, strategy, adapter, generator } = await student();
    const refused = await quiz(s, { courseId: c, examId: mid, materialIds: [observer.id, adapter.id], count: 3 }).expect(400);
    expect(refused.body.error).toBe("invalid_request");
    expect(generator.calls).toHaveLength(0);
    await quiz(s, { courseId: c, examId: mid, materialIds: [observer.id, strategy.id], count: 3 }).expect(201);
    expect(generator.calls[0]!.passages.map((p) => p.text)).toEqual([OBSERVER, STRATEGY]);
  });

  it("refuses material of another course or another student, and another student's course or exam", async () => {
    const { s, c, mid, observer, newStudent, generator } = await student();
    const other = await course(s, "Databases", "CS 4420");
    const sql = await note(s, other, "SQL", "A join combines rows from two tables on matching columns.");
    await quiz(s, { courseId: c, materialIds: [observer.id, sql.id], count: 3 }).expect(400);

    const b = await newStudent();
    const bc = await course(b);
    const theirs = await note(b, bc, "Mine", "This note belongs to another student entirely, not to the first.");
    await quiz(s, { courseId: c, materialIds: [observer.id, theirs.id], count: 3 }).expect(400);
    await quiz(b, { courseId: c, materialIds: [theirs.id], count: 3 }).expect(404);
    await quiz(b, { courseId: bc, examId: mid, materialIds: [theirs.id], count: 3 }).expect(404);
    expect(generator.calls).toHaveLength(0);
  });

  it("checks the request: 3 to 10 questions, some material, no repeats, an exam of the course", async () => {
    const { s, c, observer } = await student();
    await quiz(s, { courseId: c, materialIds: [observer.id], count: 2 }).expect(400);
    await quiz(s, { courseId: c, materialIds: [observer.id], count: 11 }).expect(400);
    await quiz(s, { courseId: c, materialIds: [], count: 5 }).expect(400);
    await quiz(s, { courseId: c, materialIds: [observer.id, observer.id], count: 5 }).expect(400);
    const hw = (await s.post("/api/items", { title: "Homework", kind: "assignment", dueAt: null, courseId: c }).expect(201)).body.id;
    await quiz(s, { courseId: c, examId: hw, materialIds: [observer.id], count: 5 }).expect(400);
  });

  it("discards questions that fail the source check and says how many", async () => {
    const { s, c, observer, strategy, generator } = await student();
    generator.reply = async () => [
      question("M1", OBSERVER),
      question("M1", STRATEGY), // quoted under the wrong label
      question("M2", "The Strategy pattern is a creational pattern."), // not in the material
      question("M2", STRATEGY, "Q?", { options: ["a", "b", "c"] }),
    ];
    const res = await quiz(s, { courseId: c, materialIds: [observer.id, strategy.id], count: 5 }).expect(201);
    expect(res.body.discarded).toBe(3);
    expect(res.body.questions).toHaveLength(1);
  });

  it("keeps at most the number asked for", async () => {
    const { s, c, observer, strategy, adapter, generator } = await student();
    generator.reply = async (passages) => [...passages, ...passages].map((p) => question(p.label, p.text));
    const res = await quiz(s, { courseId: c, materialIds: [observer.id, strategy.id, adapter.id], count: 4 }).expect(201);
    expect(res.body.questions.map((q: { position: number }) => q.position)).toEqual([1, 2, 3, 4]);
  });

  it("says when no question passed the check", async () => {
    const { s, c, observer, generator } = await student();
    generator.reply = async () => [question("M1", "Nothing like this is in the note at all.")];
    const res = await quiz(s, { courseId: c, materialIds: [observer.id], count: 3 }).expect(502);
    expect(res.body).toEqual({
      error: "questions_unavailable",
      message: "Cue couldn't make questions from this material. Try again, or choose more material.",
    });
  });

  it("says so when the question service fails or is too slow", async () => {
    const { s, c, observer, generator } = await student({ quiz: { timeoutMs: 20 } });
    const failed = { error: "questions_unavailable", message: "Cue couldn't make a quiz just now. Try again." };
    generator.reply = async () => {
      throw new Error("overloaded");
    };
    expect((await quiz(s, { courseId: c, materialIds: [observer.id], count: 3 }).expect(502)).body).toEqual(failed);

    let aborted = false;
    generator.reply = (_p, _c, signal) =>
      new Promise((resolve) => {
        signal.addEventListener("abort", () => {
          aborted = true;
          resolve([]);
        });
      });
    expect((await quiz(s, { courseId: c, materialIds: [observer.id], count: 3 }).expect(502)).body).toEqual(failed);
    expect(aborted).toBe(true);
  });

  it("trims long material to the cap and says so", async () => {
    const { s, c, observer, strategy, generator } = await student({ quiz: { maxChars: 100 } });
    const res = await quiz(s, { courseId: c, materialIds: [observer.id, strategy.id], count: 3 }).expect(201);
    expect(res.body.trimmed).toBe(true);
    const sent = generator.calls[0]!.passages;
    expect(sent.reduce((n, p) => n + p.text.length, 0)).toBeLessThanOrEqual(100);
  });
});

describe("the daily limit", () => {
  async function setTimeZone(s: Student, timeZone: string) {
    const { dailyLimitMinutes, windows } = (await s.get("/api/planner/settings").expect(200)).body;
    await s.put("/api/planner/settings", { timeZone, dailyLimitMinutes, windows }).expect(200);
  }

  it("refuses a quiz over the limit before sending anything, until local midnight", async () => {
    const { s, c, observer, generator, setClock } = await student({ quiz: { maxPerDay: 2 } });
    await setTimeZone(s, "America/Chicago"); // NOW is 9:00 there; midnight is 06:00 UTC
    const body = { courseId: c, materialIds: [observer.id], count: 3 };
    await quiz(s, body).expect(201);
    await quiz(s, body).expect(201);
    const res = await quiz(s, body).expect(429);
    expect(res.body).toEqual({ error: "quiz_limit", message: "You've made a lot of quizzes today. Try again tomorrow." });
    expect(generator.calls).toHaveLength(2);

    setClock(new Date("2026-11-03T05:59:00Z")); // 23:59 the same day in Chicago
    await quiz(s, body).expect(429);
    setClock(new Date("2026-11-03T06:00:00Z"));
    await quiz(s, body).expect(201);
  });

  it("doesn't count a quiz the question service failed to make", async () => {
    const { s, c, observer, generator } = await student({ quiz: { maxPerDay: 1 } });
    const good = generator.reply;
    generator.reply = async () => {
      throw new Error("down");
    };
    const body = { courseId: c, materialIds: [observer.id], count: 3 };
    await quiz(s, body).expect(502);
    generator.reply = good;
    await quiz(s, body).expect(201);
    await quiz(s, body).expect(429);
  });

  it("counts each student separately", async () => {
    const { s, c, observer, newStudent } = await student({ quiz: { maxPerDay: 1 } });
    await quiz(s, { courseId: c, materialIds: [observer.id], count: 3 }).expect(201);
    const b = await newStudent();
    const bc = await course(b);
    const n = await note(b, bc, "Mine", OBSERVER);
    await quiz(b, { courseId: bc, materialIds: [n.id], count: 3 }).expect(201);
  });
});

describe("taking a quiz", () => {
  async function started() {
    const env = await student();
    const { s, c, observer, strategy, adapter } = env;
    const res = await quiz(s, { courseId: c, materialIds: [observer.id, strategy.id, adapter.id], count: 3 }).expect(201);
    return { ...env, quiz: res.body as { id: string; questions: { id: string; options: string[]; topicName: string }[] } };
  }
  const answer = (s: Student, quizId: string, qid: string, choice: number) => s.post(`/api/quizzes/${quizId}/questions/${qid}/answer`, { choice });

  it("marks each answer once, showing the right option, explanation and quote", async () => {
    const { s, quiz: q } = await started();
    const first = q.questions[0]!;
    // The options were shuffled, so the right one is wherever "Right" landed.
    const right = first.options.indexOf("Right");
    expect(right).not.toBe(0);
    const marked = (await answer(s, q.id, first.id, right).expect(200)).body;
    expect(marked).toEqual({ correct: true, correctIndex: right, explanation: "Because the material says so.", quote: OBSERVER, topicName: "Design patterns" });
    expect((await answer(s, q.id, first.id, right).expect(409)).body.error).toBe("already_answered");

    const second = q.questions[1]!;
    const wrong = (second.options.indexOf("Right") + 1) % 4;
    expect((await answer(s, q.id, second.id, wrong).expect(200)).body).toMatchObject({ correct: false, correctIndex: second.options.indexOf("Right") });
    await answer(s, q.id, second.id, 4).expect(400);
  });

  it("gives the score with each topic weakest first, leaving out flagged questions", async () => {
    const { s, quiz: q, db } = await started();
    const [a, b, c] = q.questions;
    await answer(s, q.id, a!.id, a!.options.indexOf("Right")).expect(200); // Design patterns: right
    await answer(s, q.id, b!.id, (b!.options.indexOf("Right") + 1) % 4).expect(200); // Design patterns: wrong
    await answer(s, q.id, c!.id, c!.options.indexOf("Right")).expect(200); // Integration: right
    expect((await s.get(`/api/quizzes/${q.id}/result`).expect(200)).body).toEqual({
      right: 2,
      answered: 3,
      topics: [
        { topicId: expect.any(String), name: "Design patterns", right: 1, answered: 2 },
        { topicId: expect.any(String), name: "Integration", right: 1, answered: 1 },
      ],
    });

    // Flagging after answering takes the answer out; a reason is kept for the team.
    await s.post(`/api/quizzes/${q.id}/questions/${b!.id}/flag`, { reason: "wrong_answer" }).expect(204);
    expect((await s.get(`/api/quizzes/${q.id}/result`).expect(200)).body).toMatchObject({ right: 2, answered: 2 });
    expect(db.prepare("SELECT flag_reason FROM quiz_questions WHERE id = ?").get(b!.id)).toEqual({ flag_reason: "wrong_answer" });
  });

  it("can flag a question before answering it, without a reason", async () => {
    const { s, quiz: q } = await started();
    const first = q.questions[0]!;
    await s.post(`/api/quizzes/${q.id}/questions/${first.id}/flag`).expect(204);
    await answer(s, q.id, first.id, first.options.indexOf("Right")).expect(200);
    expect((await s.get(`/api/quizzes/${q.id}/result`).expect(200)).body).toEqual({ right: 0, answered: 0, topics: [] });
    await s.post(`/api/quizzes/${q.id}/questions/${first.id}/flag`, { reason: "rude" }).expect(400);
  });

  it("keeps quizzes to their student", async () => {
    const { quiz: q, newStudent } = await started();
    const b = await newStudent();
    const first = q.questions[0]!;
    await answer(b, q.id, first.id, 0).expect(404);
    await b.post(`/api/quizzes/${q.id}/questions/${first.id}/flag`).expect(404);
    await b.get(`/api/quizzes/${q.id}/result`).expect(404);
  });

  it("removes a topic's questions with the topic, and every quiz with the account", async () => {
    const { s, quiz: q, observer, db } = await started();
    await s.del(`/api/topics/${observer.topicId}`).expect(204);
    expect((db.prepare("SELECT COUNT(*) AS n FROM quiz_questions WHERE quiz_id = ?").get(q.id) as { n: number }).n).toBe(1);
    await s.del("/api/account").expect(204);
    expect(db.prepare("SELECT COUNT(*) AS n FROM quizzes").get()).toEqual({ n: 0 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM quiz_questions").get()).toEqual({ n: 0 });
  });
});

describe("with the offline generator", () => {
  it("makes practice questions from the material, each quoting it", async () => {
    const env = setup();
    const s = await env.newStudent();
    const c = await course(s);
    const m = await note(s, c, "Patterns", `${OBSERVER} ${STRATEGY} ${ADAPTER}`);
    const res = await quiz(s, { courseId: c, materialIds: [m.id], count: 3 }).expect(201);
    expect(res.body.generator).toBe("offline");
    expect(res.body.questions).toHaveLength(3);
    const marked = (await s.post(`/api/quizzes/${res.body.id}/questions/${res.body.questions[0].id}/answer`, { choice: 0 }).expect(200)).body;
    expect(`${OBSERVER} ${STRATEGY} ${ADAPTER}`).toContain(marked.quote);
  });
});
