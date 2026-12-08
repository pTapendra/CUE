import { InvalidQuietHoursError, NotAFollowUpError, type ReminderService } from "../reminders/ReminderService.js";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { z } from "zod";
import { AccountNotLinkedError, type AccountService, type CurrentDevice } from "../accounts/AccountService.js";
import { CanvasLoginRefusedError } from "../canvas/CanvasLogin.js";
import { CanvasAuthError, CanvasUnavailableError, FileTooLargeError } from "../canvas/CanvasClient.js";
import {
  CanvasFileGoneError,
  CanvasFileLockedError,
  CanvasNotConnectedError,
  InvalidCanvasUrlError,
  LoginExpiredError,
  LoginUnavailableError,
  SyncExpiredError,
  type CanvasReaderService,
} from "../canvasReader/CanvasReaderService.js";
import { AlreadyAddedError } from "../materials/MaterialRepository.js";
import {
  InvalidMaterialError,
  TopicExistsError,
  type MaterialService,
  type TopicChoice,
} from "../materials/MaterialService.js";
import { MAX_SLIDE_BYTES, UnreadableFileError } from "../materials/slides.js";
import type { MaterialSaved } from "../materials/types.js";
import { isValidTimeZone } from "../planner/time.js";
import {
  AlreadyAnsweredError,
  InvalidQuizError,
  QUIZ_DEFAULTS,
  QuestionsUnavailableError,
  QuizLimitError,
  type QuizService,
} from "../quiz/QuizService.js";
import type { ProgressService } from "../progress/ProgressService.js";
import type { PlannerService } from "../planner/PlannerService.js";
import { BlockMoveError, InvalidItemError, NotCanvasCourseError, NotFoundError, type ScheduleService } from "../schedule/ScheduleService.js";

export interface Services {
  reminders: ReminderService;
  accounts: AccountService;
  canvasReader: CanvasReaderService;
  schedule: ScheduleService;
  planner: PlannerService;
  materials: MaterialService;
  quizzes: QuizService;
  progress: ProgressService;
}

export interface AppOptions {
  /** The most questions one quiz may ask for. */
  maxQuestionsPerQuiz?: number;
}

const isoDate = z.string().refine((s) => !Number.isNaN(Date.parse(s)), "must be an ISO date");
/** The longest page of the schedule: 14 days, plus the hour a clock change can add. */
const MAX_PAGE_MS = (14 * 24 + 1) * 60 * 60 * 1000;
const studyMinutes = z.number().int().min(0).max(2400).multipleOf(60);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

function rangeMinutes(start: string, end: string): number {
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const diff = m(end) - m(start);
  return diff <= 0 ? diff + 1440 : diff;
}

const studyWindow = z
  .object({ weekday: z.number().int().min(0).max(6), enabled: z.boolean(), start: clock, end: clock })
  .refine((w) => w.end !== w.start, { message: "end must differ from start" })
  .refine((w) => w.end === w.start || (rangeMinutes(w.start, w.end) >= 60 && rangeMinutes(w.start, w.end) <= 720), {
    message: "a study range must be 1 to 12 hours long",
  });

const kind = z.enum(["assignment", "exam", "event"]);

/** A Canvas ID as Canvas writes it in addresses: digits, or a global ID with a tilde. */
const canvasId = z.string().regex(/^[0-9]{1,20}(~[0-9]{1,20})?$/, "must be a Canvas file ID");
/** Files in one import. */
export const MAX_IMPORT = 5;

const schemas = {
  connect: z.object({ baseUrl: z.string().min(1).max(200), token: z.string().min(10).max(500) }),
  finishLogin: z.object({ code: z.string().min(1).max(2000), state: z.string().min(1).max(200) }),
  confirm: z.object({
    syncId: z.string().uuid(),
    accept: z.array(z.string().max(100)).max(2000),
    dates: z.record(z.string(), isoDate).optional(),
  }),
  // `to`, when given, ends the page instead of `days`: a page of local days is not always a multiple of 24 hours.
  week: z
    .object({ from: isoDate, days: z.coerce.number().int().min(1).max(14).default(7), to: isoDate.optional() })
    .refine((q) => q.to === undefined || (Date.parse(q.to) > Date.parse(q.from) && Date.parse(q.to) - Date.parse(q.from) <= MAX_PAGE_MS), {
      message: "must be after from and at most 14 days later",
      path: ["to"],
    }),
  settings: z.object({
    timeZone: z.string().refine(isValidTimeZone, "must be an IANA time zone"),
    dailyLimitMinutes: z.number().int().min(60).max(720).multipleOf(60),
    windows: z
      .array(studyWindow)
      .length(7)
      .refine((ws) => new Set(ws.map((w) => w.weekday)).size === 7, "each weekday must appear exactly once"),
  }),
  range: z.object({ from: isoDate, to: isoDate }),
  move: z.object({ startsAt: isoDate }),
  course: z.object({ name: z.string().trim().min(1).max(120), code: z.string().trim().max(40).nullable().optional() }),
  newItem: z.object({
    title: z.string().trim().min(1).max(200),
    kind,
    dueAt: isoDate.nullable(),
    courseId: z.string().uuid().nullable().optional(),
    endsAt: isoDate.nullable().optional(),
    studyMinutes: studyMinutes.optional(),
  }),
  editItem: z
    .object({
      title: z.string().trim().min(1).max(200),
      kind,
      dueAt: isoDate.nullable(),
      courseId: z.string().uuid().nullable(),
      endsAt: isoDate.nullable(),
      studyMinutes,
    })
    .partial(),
  status: z.object({ status: z.enum(["not_started", "in_progress", "done", "postponed"]) }),
  reminderSettings: z.object({ enabled: z.boolean(), quietStart: clock, quietEnd: clock }),
  topicName: z.object({ name: z.string().max(200) }),
  // Lengths are checked by the Material Store, which gives the student the reason.
  newMaterial: z
    .object({
      removeSlides: z.never().optional(),
      topicId: z.string().uuid().optional(),
      courseId: z.string().uuid().optional(),
      topicName: z.string().max(200).optional(),
      note: z.string().max(20_000).nullable().optional(),
      examId: z.string().uuid().nullable().optional(),
    })
    .refine((m) => (m.topicId !== undefined) !== (m.courseId !== undefined && m.topicName !== undefined), {
      message: "give topicId, or courseId and topicName",
    }),
  editMaterial: z.object({
    topicId: z.string().uuid().optional(),
    note: z.string().max(20_000).nullable().optional(),
    examId: z.string().uuid().nullable().optional(),
    removeSlides: z.union([z.literal("1"), z.literal(true)]).optional(),
    canvasFileId: canvasId.optional(),
  }),
  importMaterial: z
    .object({
      topicId: z.string().uuid().optional(),
      courseId: z.string().uuid().optional(),
      topicName: z.string().max(200).optional(),
      note: z.string().max(20_000).nullable().optional(),
      examId: z.string().uuid().nullable().optional(),
      canvasFileIds: z.array(canvasId).min(1).max(MAX_IMPORT),
    })
    .refine((m) => (m.topicId !== undefined) !== (m.courseId !== undefined && m.topicName !== undefined), {
      message: "give topicId, or courseId and topicName",
    })
    .refine((m) => new Set(m.canvasFileIds).size === m.canvasFileIds.length, { message: "canvasFileIds: each file once" })
    .refine((m) => !m.note || m.canvasFileIds.length === 1, { message: "note: only with one file" }),
};

/** One file of an import: the material made, or why it couldn't be. */
interface ImportResult {
  canvasFileId: string;
  material: MaterialSaved["material"] | null;
  warning: string | null;
  error: { error: string; message: string } | null;
}

const quizRequest = (maxPerQuiz: number) =>
  z.object({
    courseId: z.string().uuid(),
    examId: z.string().uuid().nullable().optional(),
    materialIds: z
      .array(z.string().uuid())
      .min(1)
      .max(200)
      .refine((ids) => new Set(ids).size === ids.length, "must not repeat"),
    count: z.number().int().min(QUIZ_DEFAULTS.minPerQuiz).max(maxPerQuiz),
  });
const answer = z.object({ choice: z.number().int().min(0).max(3) });
const flag = z.object({ reason: z.enum(["wrong_answer", "not_in_material", "unclear", "other"]).nullable().optional() });

type Authed = Request & CurrentDevice;

/** A slide file in a multipart request, held in memory and never written to disk: only its text is kept. */
const slideUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SLIDE_BYTES, files: 1, fields: 10, fieldSize: 64 * 1024 },
}).single("slides");

/** Multipart fields are strings: an empty note or exam means "none". JSON bodies pass through. */
function formFields(body: unknown): Record<string, unknown> {
  const fields = { ...((body ?? {}) as Record<string, unknown>) };
  for (const key of ["note", "examId"]) if (fields[key] === "") fields[key] = null;
  return fields;
}

export function createApp(s: Services, opts: AppOptions = {}) {
  const newQuiz = quizRequest(opts.maxQuestionsPerQuiz ?? QUIZ_DEFAULTS.maxPerQuiz);
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "200kb" }));

  // The app checks this before anything else, and a person can open it in the phone's browser: `service` tells
  // Cue's server apart from anything else answering on the port.
  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "cue" });
  });

  // Creates an anonymous account for a newly installed app. No name or email.
  app.post("/api/devices", (_req, res) => {
    const { deviceToken } = s.accounts.create();
    res.status(201).json({ deviceToken });
  });

  const api = express.Router();
  api.use((req, res, next) => {
    const header = req.header("authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    const studentId = token ? s.accounts.findByToken(token) : null;
    if (!studentId) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    (req as Authed).studentId = studentId;
    (req as Authed).deviceToken = token;
    next();
  });

  const sid = (req: Request) => (req as Authed).studentId;
  const device = (req: Request): CurrentDevice => ({ studentId: sid(req), deviceToken: (req as Authed).deviceToken });
  /** The resulting account's connection, plus the phone's new token when it switched accounts. */
  const linkedReply = (r: { studentId: string; deviceToken: string | null }) => ({
    ...s.canvasReader.status(r.studentId),
    ...(r.deviceToken ? { deviceToken: r.deviceToken } : {}),
  });

  // Log out: this phone forgets its account; the account and its Canvas connection stay.
  api.delete("/device", (req, res) => {
    s.accounts.logout(sid(req), (req as Authed).deviceToken);
    res.status(204).end();
  });

  api.delete("/account", async (req, res) => {
    await s.canvasReader.disconnect(sid(req));
    s.accounts.delete(sid(req));
    res.status(204).end();
  });

  // --- Canvas Reader (UC1) ---
  api.get("/canvas/connection", (req, res) => {
    res.json(s.canvasReader.status(sid(req)));
  });

  api.put("/canvas/connection", async (req, res) => {
    const body = schemas.connect.parse(req.body);
    res.json(linkedReply(await s.canvasReader.connect(device(req), body.baseUrl, body.token)));
  });

  api.post("/canvas/login", (req, res) => {
    res.json(s.canvasReader.startLogin(sid(req)));
  });

  api.post("/canvas/login/finish", async (req, res) => {
    const body = schemas.finishLogin.parse(req.body);
    res.json(linkedReply(await s.canvasReader.finishLogin(device(req), body.code, body.state)));
  });

  api.delete("/canvas/connection", async (req, res) => {
    await s.canvasReader.disconnect(sid(req));
    res.status(204).end();
  });

  api.post("/canvas/sync", async (req, res) => {
    res.json(await s.canvasReader.preview(sid(req)));
  });

  api.post("/canvas/sync/confirm", (req, res) => {
    const body = schemas.confirm.parse(req.body);
    res.json(s.canvasReader.confirm(sid(req), body.syncId, body.accept, body.dates));
  });

  // --- Schedule Manager (UC2) ---
  api.get("/courses", (req, res) => {
    res.json({ courses: s.schedule.listCourses(sid(req)) });
  });

  api.post("/courses", (req, res) => {
    const body = schemas.course.parse(req.body);
    res.status(201).json(s.schedule.addCourse(sid(req), body.name, body.code ?? null));
  });

  /** Each block, with the topics to review: for an exam's blocks, its quizzed topics weakest first; otherwise none. */
  function withReviewTopics<B extends { itemId: string; itemKind: string }>(studentId: string, blocks: B[]) {
    const examIds = blocks.filter((b) => b.itemKind === "exam").map((b) => b.itemId);
    const review = s.planner.reviewTopics(studentId, s.materials.examTopicLists(studentId, examIds));
    return blocks.map((b) => ({ ...b, reviewTopics: (b.itemKind === "exam" && review.get(b.itemId)) || [] }));
  }

  api.get("/schedule/week", (req, res) => {
    const studentId = sid(req);
    const { from, days, to } = schemas.week.parse(req.query);
    s.planner.replanIfNewDay(studentId);
    const week = s.schedule.getWeek(studentId, new Date(from), to === undefined ? days : new Date(to));
    res.json({ ...week, blocks: withReviewTopics(studentId, week.blocks), shortfalls: s.planner.shortfalls(studentId) });
  });

  api.get("/schedule/overview", (req, res) => {
    const studentId = sid(req);
    s.planner.replanIfNewDay(studentId);
    const overview = s.schedule.getOverview(studentId, s.schedule.now());
    res.json({ ...overview, blocks: withReviewTopics(studentId, overview.blocks), shortfalls: s.planner.shortfalls(studentId) });
  });

  // --- Planner (UC2) ---
  api.get("/planner/settings", (req, res) => {
    res.json(s.planner.getSettings(sid(req)));
  });

  api.put("/planner/settings", (req, res) => {
    s.planner.saveSettings(sid(req), schemas.settings.parse(req.body));
    res.json(s.planner.getSettings(sid(req)));
  });

  api.post("/blocks/accept", (req, res) => {
    const { from, to } = schemas.range.parse(req.body);
    res.json({ accepted: s.schedule.acceptBlocks(sid(req), new Date(from), new Date(to)) });
  });

  api.post("/blocks/:id/accept", (req, res) => {
    s.schedule.acceptBlock(sid(req), String(req.params.id));
    res.status(204).end();
  });

  api.post("/blocks/:id/reject", (req, res) => {
    s.schedule.rejectBlock(sid(req), String(req.params.id));
    res.status(204).end();
  });

  api.post("/blocks/:id/move", (req, res) => {
    const { startsAt } = schemas.move.parse(req.body);
    s.schedule.moveBlock(sid(req), String(req.params.id), startsAt);
    res.status(204).end();
  });

  api.post("/items", (req, res) => {
    const body = schemas.newItem.parse(req.body);
    res.status(201).json(s.schedule.addItem(sid(req), { ...body, courseId: body.courseId ?? null }));
  });

  api.patch("/items/:id", (req, res) => {
    const body = schemas.editItem.parse(req.body);
    res.json(s.schedule.updateItem(sid(req), String(req.params.id), body));
  });

  api.put("/items/:id/status", (req, res) => {
    const { status } = schemas.status.parse(req.body);
    res.json(s.schedule.setStatus(sid(req), String(req.params.id), status));
  });

  api.delete("/items/:id", (req, res) => {
    s.schedule.deleteItem(sid(req), String(req.params.id));
    res.status(204).end();
  });

  // --- Reminder Service (R4, N2) ---
  api.get("/reminders", (req, res) => {
    res.json(s.reminders.list(sid(req)));
  });

  api.put("/reminders/settings", (req, res) => {
    res.json({ settings: s.reminders.saveSettings(sid(req), schemas.reminderSettings.parse(req.body)) });
  });

  api.post("/reminders/:id/answer", (req, res) => {
    const { status } = schemas.status.parse(req.body);
    res.json({ item: s.reminders.answer(sid(req), String(req.params.id), status) });
  });

  api.post("/reminders/:id/dismiss", (req, res) => {
    s.reminders.dismiss(sid(req), String(req.params.id));
    res.status(204).end();
  });

  // --- Material Store (R5) ---
  // Topics come weakest first (R7): the Material Store lists them, the Progress Tracker orders them.
  api.get("/courses/:courseId/topics", (req, res) => {
    const studentId = sid(req);
    res.json({ topics: s.progress.weakTopics(studentId, s.materials.listTopics(studentId, String(req.params.courseId))) });
  });

  api.get("/exams/:itemId/topics", (req, res) => {
    const studentId = sid(req);
    const { topics, materials } = s.materials.examTopics(studentId, String(req.params.itemId));
    res.json({ topics: s.progress.weakTopics(studentId, topics), materials });
  });

  api.post("/courses/:courseId/topics", (req, res) => {
    const { name } = schemas.topicName.parse(req.body);
    res.status(201).json(s.materials.addTopic(sid(req), String(req.params.courseId), name));
  });

  api.get("/courses/:courseId/material", (req, res) => {
    res.json({ materials: s.materials.courseMaterial(sid(req), String(req.params.courseId)) });
  });

  api.get("/topics/:id", (req, res) => {
    res.json(s.materials.getTopic(sid(req), String(req.params.id)));
  });

  api.patch("/topics/:id", (req, res) => {
    const { name } = schemas.topicName.parse(req.body);
    res.json(s.materials.renameTopic(sid(req), String(req.params.id), name));
  });

  api.delete("/topics/:id", (req, res) => {
    s.materials.deleteTopic(sid(req), String(req.params.id));
    res.status(204).end();
  });

  api.post("/materials", slideUpload, async (req, res) => {
    const body = schemas.newMaterial.parse(formFields(req.body));
    const topic = body.topicId !== undefined ? { topicId: body.topicId } : { courseId: body.courseId!, topicName: body.topicName! };
    const slides = req.file ? await s.materials.readSlideFile(req.file.originalname, req.file.buffer) : null;
    res.status(201).json(s.materials.addMaterial(sid(req), { topic, note: body.note ?? null, examId: body.examId ?? null, slides }));
  });

  api.get("/materials/:id", (req, res) => {
    res.json(s.materials.getMaterial(sid(req), String(req.params.id)));
  });

  api.patch("/materials/:id", slideUpload, async (req, res) => {
    const studentId = sid(req);
    const id = String(req.params.id);
    const { removeSlides, canvasFileId, ...changes } = schemas.editMaterial.parse(formFields(req.body));
    if ([req.file, removeSlides, canvasFileId].filter(Boolean).length > 1) {
      throw new InvalidMaterialError("Send one of a new slide file, a Canvas file or removeSlides");
    }
    if (canvasFileId) {
      const place = s.materials.materialPlace(studentId, id);
      const topicId = changes.topicId ?? place.topicId;
      if (s.materials.importTarget(studentId, { topicId }, null).imported.has(canvasFileId)) throw new AlreadyAddedError();
      const { slides, canvas } = await readCanvasFile(studentId, place.courseId, canvasFileId);
      res.json(s.materials.updateMaterial(studentId, id, { ...changes, slides, canvas }));
      return;
    }
    const slides = req.file ? await s.materials.readSlideFile(req.file.originalname, req.file.buffer) : removeSlides ? null : undefined;
    res.json(s.materials.updateMaterial(studentId, id, { ...changes, ...(slides !== undefined ? { slides } : {}) }));
  });

  // --- Import from Canvas ---
  /** Reads a Canvas file and its text, for new material or to replace a material's slides. */
  async function readCanvasFile(studentId: string, courseId: string, fileId: string) {
    const file = await s.canvasReader.downloadCourseFile(studentId, courseId, fileId);
    const slides = await s.materials.readSlideFile(file.name, file.bytes);
    return { slides, canvas: { fileId: file.id, updatedAt: file.updatedAt } };
  }

  api.get("/courses/:courseId/canvas-files", async (req, res) => {
    const studentId = sid(req);
    const courseId = String(req.params.courseId);
    s.schedule.canvasCourseId(studentId, courseId);
    let imported = new Set<string>();
    if (typeof req.query.topicId === "string" && req.query.topicId !== "") {
      const topicId = req.query.topicId;
      if (s.materials.topicCourse(studentId, topicId) !== courseId) throw new NotFoundError("Topic");
      imported = s.materials.importTarget(studentId, { topicId }, null).imported;
    }
    const files = await s.canvasReader.listCourseFiles(studentId, courseId);
    res.json({ files: files.map((f) => ({ ...f, alreadyAdded: imported.has(f.id) })) });
  });

  api.post("/materials/import", async (req, res) => {
    const studentId = sid(req);
    const body = schemas.importMaterial.parse(req.body);
    const examId = body.examId ?? null;
    const choice: TopicChoice = body.topicId !== undefined ? { topicId: body.topicId } : { courseId: body.courseId!, topicName: body.topicName! };
    // Everything is checked before Canvas is asked for anything.
    const target = s.materials.importTarget(studentId, choice, examId);
    s.schedule.canvasCourseId(studentId, target.courseId);
    const results: ImportResult[] = [];
    for (const fileId of body.canvasFileIds) {
      try {
        if (target.imported.has(fileId)) throw new AlreadyAddedError();
        const { slides, canvas } = await readCanvasFile(studentId, target.courseId, fileId);
        const saved = s.materials.addMaterial(studentId, { topic: choice, note: body.note ?? null, examId, slides, canvas });
        results.push({ canvasFileId: fileId, material: saved.material, warning: saved.warning, error: null });
      } catch (err) {
        // A rejected token or a lost connection stops the import; the student must connect again.
        if (err instanceof CanvasAuthError || err instanceof CanvasNotConnectedError) throw err;
        const [, error, message] = describe(err);
        if (error === "server_error") console.error(err);
        const shown = error === "canvas_unavailable" ? "Canvas is not responding right now. Try again later." : message;
        results.push({ canvasFileId: fileId, material: null, warning: null, error: { error, message: shown } });
      }
    }
    res.json({ results });
  });

  api.delete("/materials/:id", (req, res) => {
    s.materials.deleteMaterial(sid(req), String(req.params.id));
    res.status(204).end();
  });

  // --- Question Generator and Quiz Runner (R6) ---
  api.post("/quizzes", async (req, res) => {
    const body = newQuiz.parse(req.body);
    res.status(201).json(await s.quizzes.createQuiz(sid(req), { ...body, examId: body.examId ?? null }));
  });

  api.post("/quizzes/:id/questions/:qid/answer", (req, res) => {
    const { choice } = answer.parse(req.body);
    res.json(s.quizzes.answer(sid(req), String(req.params.id), String(req.params.qid), choice));
  });

  api.post("/quizzes/:id/questions/:qid/flag", (req, res) => {
    const { reason } = flag.parse(req.body ?? {});
    s.quizzes.flag(sid(req), String(req.params.id), String(req.params.qid), reason ?? null);
    res.status(204).end();
  });

  api.get("/quizzes/:id/result", (req, res) => {
    res.json(s.quizzes.result(sid(req), String(req.params.id)));
  });

  app.use("/api", api);

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const [status, error, message] = describe(err);
    if (status >= 500) console.error(err);
    res.status(status).json({ error, message });
  });

  return app;
}

function describe(err: unknown): [number, string, string] {
  if (err instanceof z.ZodError) return [400, "invalid_request", err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")];
  if (err instanceof SyntaxError) return [400, "invalid_json", "Request body is not valid JSON"];
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") return [413, "file_too_large", "This file is too large. Cue reads slide files up to 25 MB."];
    return [400, "invalid_request", "Send one slide file, in the field named slides"];
  }
  if (err instanceof UnreadableFileError) return [400, "unreadable_file", err.message];
  if (err instanceof FileTooLargeError) return [413, "file_too_large", "This file is too large. Cue reads slide files up to 25 MB."];
  if (err instanceof AlreadyAddedError) return [409, "already_added", err.message];
  if (err instanceof NotCanvasCourseError) return [400, "not_canvas_course", err.message];
  if (err instanceof CanvasFileLockedError) return [409, "canvas_file_locked", "This file is locked in Canvas, so Cue can't read it."];
  if (err instanceof CanvasFileGoneError) return [404, "canvas_file_gone", err.message + "."];
  if (err instanceof InvalidItemError) return [400, "invalid_request", err.message];
  if (err instanceof InvalidQuietHoursError) return [400, "invalid_quiet_hours", err.message];
  if (err instanceof NotAFollowUpError) return [400, "not_a_follow_up", err.message];
  if (err instanceof NotFoundError) return [404, "not_found", err.message];
  if (err instanceof InvalidMaterialError) return [400, "invalid_request", err.message];
  if (err instanceof TopicExistsError) return [409, "topic_exists", err.message];
  if (err instanceof InvalidQuizError) return [400, "invalid_request", err.message];
  if (err instanceof QuizLimitError) return [429, "quiz_limit", err.message];
  if (err instanceof QuestionsUnavailableError) return [502, "questions_unavailable", err.message];
  if (err instanceof AlreadyAnsweredError) return [409, "already_answered", err.message];
  if (err instanceof BlockMoveError) return [409, "block_move_invalid", err.message];
  if (err instanceof InvalidCanvasUrlError) return [400, "invalid_canvas_url", err.message];
  if (err instanceof AccountNotLinkedError) return [409, "account_not_linked", err.message];
  if (err instanceof CanvasNotConnectedError) return [409, "canvas_not_connected", err.message];
  if (err instanceof CanvasAuthError) return [409, "canvas_token_rejected", "Canvas no longer accepts Cue's access. Connect again."];
  if (err instanceof LoginExpiredError) return [409, "login_expired", err.message];
  if (err instanceof CanvasLoginRefusedError) return [409, "canvas_login_failed", "Canvas did not complete the login"];
  if (err instanceof LoginUnavailableError) return [404, "login_unavailable", err.message];
  if (err instanceof SyncExpiredError) return [409, "sync_expired", err.message];
  if (err instanceof CanvasUnavailableError) return [502, "canvas_unavailable", err.message];
  return [500, "server_error", "Something went wrong"];
}
