import { randomBytes } from "node:crypto";
import request from "supertest";
import { AccountRepository } from "../src/accounts/AccountRepository.js";
import { AccountService } from "../src/accounts/AccountService.js";
import { createApp } from "../src/api/app.js";
import { FakeCanvasLogin } from "../src/canvas/FakeCanvasLogin.js";
import { FakeCanvasClient } from "../src/canvas/FakeCanvasClient.js";
import { CanvasReaderRepository } from "../src/canvasReader/CanvasReaderRepository.js";
import { CanvasReaderService } from "../src/canvasReader/CanvasReaderService.js";
import { openDb } from "../src/db.js";
import { MaterialRepository } from "../src/materials/MaterialRepository.js";
import { MaterialService } from "../src/materials/MaterialService.js";
import type { SlideReader } from "../src/materials/slides.js";
import { PLANNER_DEFAULTS } from "../src/planner/config.js";
import { PlannerRepository } from "../src/planner/PlannerRepository.js";
import { PlannerService } from "../src/planner/PlannerService.js";
import { ProgressRepository } from "../src/progress/ProgressRepository.js";
import { ProgressService } from "../src/progress/ProgressService.js";
import { OfflineQuestionGenerator } from "../src/quiz/OfflineQuestionGenerator.js";
import type { QuestionGenerator } from "../src/quiz/QuestionGenerator.js";
import { QuizRepository } from "../src/quiz/QuizRepository.js";
import { QuizService, type QuizOptions } from "../src/quiz/QuizService.js";
import { ReminderRepository } from "../src/reminders/ReminderRepository.js";
import { ReminderService } from "../src/reminders/ReminderService.js";
import { ScheduleRepository } from "../src/schedule/ScheduleRepository.js";
import { ScheduleService } from "../src/schedule/ScheduleService.js";

export const NOW = new Date("2026-11-02T15:00:00.000Z");

export function fakeCanvas() {
  return new FakeCanvasClient({
    courses: [
      { id: "101", name: "Software Engineering", courseCode: "CS 4350" },
      { id: "102", name: "Databases", courseCode: "CS 4420" },
    ],
    assignments: [
      { id: "1", courseId: "101", name: "P2 Architecture", dueAt: "2026-11-05T05:59:00Z", isQuiz: false },
      { id: "2", courseId: "101", name: "Midterm Exam", dueAt: null, isQuiz: false },
      { id: "3", courseId: "102", name: "SQL homework", dueAt: "2026-11-03T22:00:00Z", isQuiz: false },
      { id: "4", courseId: "102", name: "Old homework", dueAt: "2026-09-01T22:00:00Z", isQuiz: false },
      { id: "5", courseId: "102", name: "Reading notes", dueAt: null, isQuiz: false },
    ],
    events: [{ id: "900", courseId: "102", title: "Final exam (Room 210)", startAt: "2026-12-10T15:00:00Z", endAt: "2026-12-10T17:00:00Z", allDay: false }],
  });
}

/** A test server whose clock starts at NOW; `setClock` moves it. */
export function setup(
  opts: { login?: boolean; slideReader?: SlideReader; generator?: QuestionGenerator; quiz?: Omit<QuizOptions, "now"> } = {},
) {
  let clock = NOW;
  const now = () => clock;
  const db = openDb(":memory:");
  const canvas = fakeCanvas();
  const login = new FakeCanvasLogin();
  const deadTokens = new Set<string>();
  const tokensSeen: string[] = [];
  const schedule = new ScheduleService(new ScheduleRepository(db), {
    defaultStudyMinutes: PLANNER_DEFAULTS.studyMinutes,
    blockMinutes: PLANNER_DEFAULTS.blockMinutes,
    now,
  });
  const progress = new ProgressService(new ProgressRepository(db));
  const planner = new PlannerService(new PlannerRepository(db), schedule, { now, progress });
  schedule.onChange((id) => planner.replan(id));
  const reminders = new ReminderService(new ReminderRepository(db), schedule, { now, timeZoneOf: (id) => planner.getSettings(id).timeZone });
  schedule.onSaved((id) => reminders.rebuild(id));
  const secretKey = randomBytes(32);
  const accounts = new AccountService(new AccountRepository(db), secretKey);
  const canvasReader = new CanvasReaderService(
    new CanvasReaderRepository(db),
    schedule,
    (_url, token) => {
      tokensSeen.push(token);
      if (!deadTokens.has(token)) return canvas;
      const dead = new FakeCanvasClient(canvas.data);
      dead.rejectToken = true;
      return dead;
    },
    { secretKey, accounts, now, login: opts.login === false ? null : login },
  );
  const materials = new MaterialService(new MaterialRepository(db), schedule, { now, slideReader: opts.slideReader });
  const generator = opts.generator ?? new OfflineQuestionGenerator();
  const quizzes = new QuizService(new QuizRepository(db), materials, schedule, generator, progress, {
    now,
    random: () => 0,
    timeZoneOf: (id) => planner.getSettings(id).timeZone,
    log: () => {},
    ...opts.quiz,
  });
  const app = createApp({ accounts, canvasReader, schedule, planner, materials, quizzes, progress, reminders });

  /** A phone with a fresh anonymous account; `useToken` switches it to the token a reply handed it. */
  async function newStudent() {
    const res = await request(app).post("/api/devices").expect(201);
    let token: string = res.body.deviceToken;
    const auth = () => ({ Authorization: `Bearer ${token}` });
    return {
      get token() {
        return token;
      },
      useToken: (t: string) => {
        token = t;
      },
      get: (path: string) => request(app).get(path).set(auth()),
      post: (path: string, body?: object) => request(app).post(path).set(auth()).send(body ?? {}),
      put: (path: string, body: object) => request(app).put(path).set(auth()).send(body),
      patch: (path: string, body: object) => request(app).patch(path).set(auth()).send(body),
      del: (path: string) => request(app).delete(path).set(auth()),
      /** A multipart request: text fields, and optionally a slide file in the field `slides`. */
      upload: (method: "post" | "patch", path: string, fields: Record<string, string>, file?: { bytes: Buffer; name: string }) => {
        let req = request(app)[method](path).set(auth());
        for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
        return file ? req.attach("slides", file.bytes, file.name) : req;
      },
    };
  }

  const setClock = (d: Date) => {
    clock = d;
  };

  return { app, db, secretKey, accounts, canvas, login, deadTokens, tokensSeen, schedule, generator, progress, reminders, newStudent, setClock };
}

export type Student = Awaited<ReturnType<ReturnType<typeof setup>["newStudent"]>>;

/** Logs the phone in with Canvas: starts a login, then finishes it with `code` and the state it got. */
export async function loginAs(student: Student, code: string) {
  const { state } = (await student.post("/api/canvas/login").expect(200)).body;
  return await student.post("/api/canvas/login/finish", { code, state });
}

export const CANVAS = { baseUrl: "https://school.instructure.com/", token: "canvas-token-1234567890" };
