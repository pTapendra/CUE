import { NotFoundError, type ScheduleService } from "../schedule/ScheduleService.js";
import type { MaterialRepository, SlideColumns, StoredMaterial } from "./MaterialRepository.js";
import { readSlides, readWithinLimits, SLIDE_LIMITS, type SlideLimits, type SlideReader } from "./slides.js";
import {
  NOTE_MAX,
  TOPIC_NAME_MAX,
  type MaterialDetail,
  type MaterialSaved,
  type MaterialSummary,
  type SlideFile,
  type Topic,
  type TopicSummary,
} from "./types.js";

/** A topic name already used in the course, ignoring case. */
export class TopicExistsError extends Error {
  constructor() {
    super("This course already has a topic with that name");
    this.name = "TopicExistsError";
  }
}

/** Material details that don't fit the rules; the message says which. */
export class InvalidMaterialError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidMaterialError";
  }
}

export const LITTLE_TEXT_WARNING =
  "Cue found little text in these slides. Scanned slides and text inside pictures can't be read. " +
  "Add a note in your own words so quizzes have something to use.";
export const TEXT_CUT_WARNING = "These slides have more text than Cue keeps, so Cue kept the first part.";

/** Under this many characters in all, or under `LITTLE_TEXT_PER_PAGE` per page, a slide file has little text. */
export const LITTLE_TEXT_TOTAL = 200;
export const LITTLE_TEXT_PER_PAGE = 30;

export function hasLittleText(text: string, pages: number): boolean {
  const length = text.replace(/\s+/g, "").length;
  return length < LITTLE_TEXT_TOTAL || length / Math.max(pages, 1) < LITTLE_TEXT_PER_PAGE;
}

/** Where new material goes: an existing topic, or a topic of the course by name (made when it doesn't exist). */
export type TopicChoice = { topicId: string } | { courseId: string; topicName: string };

/** The Canvas file that imported slides came from. */
export interface CanvasOrigin {
  fileId: string;
  updatedAt: string | null;
}

export interface NewMaterial {
  topic: TopicChoice;
  note: string | null;
  examId: string | null;
  slides: SlideFile | null;
  /** Set when `slides` were imported from Canvas. */
  canvas?: CanvasOrigin | null;
}

/** Only the fields given change. `slides: null` removes the slides; new slides without `canvas` are an upload. */
export interface MaterialChanges {
  topicId?: string;
  note?: string | null;
  examId?: string | null;
  slides?: SlideFile | null;
  canvas?: CanvasOrigin | null;
}

/** Where an import goes, checked before anything is read from Canvas. `topicId` is null for a topic still to be made. */
export interface ImportTarget {
  courseId: string;
  topicId: string | null;
  /** Canvas files already in that topic. */
  imported: Set<string>;
}

/** A material's text for a quiz, and where it belongs. */
export interface QuizText {
  id: string;
  topicId: string;
  courseId: string;
  examId: string | null;
  text: string;
}

export interface MaterialOptions {
  now?: () => Date;
  /** Reads a slide file's text; tests replace it to check the time limit. */
  slideReader?: SlideReader;
  slideLimits?: SlideLimits;
}

const SLIDE_NAME_MAX = 200;

/**
 * Material Store (R5): a student's topics in a course and the material under them, a note, slide text or
 * both, optionally for one exam of the course. Courses and exams are checked through the Schedule Manager.
 */
export class MaterialService {
  private readonly now: () => Date;
  private readonly slideReader: SlideReader;
  private readonly slideLimits: SlideLimits;

  constructor(
    private readonly repo: MaterialRepository,
    private readonly schedule: ScheduleService,
    opts: MaterialOptions = {},
  ) {
    this.now = opts.now ?? (() => new Date());
    this.slideReader = opts.slideReader ?? readSlides;
    this.slideLimits = opts.slideLimits ?? SLIDE_LIMITS;
  }

  /**
   * Reads the text of an uploaded slide file. Only the text, the file's name and its page count are kept;
   * the file itself is not. Throws `UnreadableFileError` for a file Cue can't read within the limits.
   */
  async readSlideFile(fileName: string, bytes: Uint8Array): Promise<SlideFile> {
    const { text, pages, cut } = await readWithinLimits(this.slideReader, bytes, this.slideLimits);
    return { name: slideName(fileName), text, pages, cut };
  }

  // --- Topics ---

  /** The course's topics by name; their quiz results are the Progress Tracker's to add. */
  listTopics(studentId: string, courseId: string): Omit<TopicSummary, "lastResult">[] {
    this.checkCourse(studentId, courseId);
    return this.repo.listTopics(studentId, courseId).map((t) => ({ id: t.id, name: t.name, materialCount: t.materialCount }));
  }

  addTopic(studentId: string, courseId: string, name: string): Topic {
    this.checkCourse(studentId, courseId);
    const clean = topicName(name);
    if (this.repo.findTopicByName(studentId, courseId, clean)) throw new TopicExistsError();
    return this.repo.insertTopic(studentId, courseId, clean, this.stamp());
  }

  renameTopic(studentId: string, topicId: string, name: string): Topic {
    const topic = this.findTopic(studentId, topicId);
    const clean = topicName(name);
    const same = this.repo.findTopicByName(studentId, topic.courseId, clean);
    if (same && same.id !== topic.id) throw new TopicExistsError();
    this.repo.renameTopic(studentId, topicId, clean, this.stamp());
    return this.repo.findTopic(studentId, topicId)!;
  }

  /** Deletes the topic and its material. */
  deleteTopic(studentId: string, topicId: string): void {
    if (!this.repo.deleteTopic(studentId, topicId)) throw new NotFoundError("Topic");
  }

  getTopic(studentId: string, topicId: string): { topic: Topic; materials: MaterialSummary[] } {
    const topic = this.findTopic(studentId, topicId);
    return { topic, materials: this.repo.listMaterialsOfTopic(studentId, topicId).map((m) => this.summary(studentId, m)) };
  }

  // --- Material ---

  /**
   * Checks where imported material would go (the topic or course, and the exam) without making anything,
   * and says which Canvas files the topic already has.
   */
  importTarget(studentId: string, choice: TopicChoice, examId: string | null): ImportTarget {
    let courseId: string;
    let topicId: string | null = null;
    if ("topicId" in choice) {
      const topic = this.findTopic(studentId, choice.topicId);
      courseId = topic.courseId;
      topicId = topic.id;
    } else {
      this.checkCourse(studentId, choice.courseId);
      courseId = choice.courseId;
      topicId = this.repo.findTopicByName(studentId, courseId, topicName(choice.topicName))?.id ?? null;
    }
    this.checkExam(studentId, examId, courseId);
    return { courseId, topicId, imported: topicId ? this.repo.importedCanvasFiles(studentId, topicId) : new Set() };
  }

  /** The topic's course, for an import into it. */
  topicCourse(studentId: string, topicId: string): string {
    return this.findTopic(studentId, topicId).courseId;
  }

  /** The material's course and topic, for replacing its slides from Canvas. */
  materialPlace(studentId: string, id: string): { courseId: string; topicId: string } {
    const m = this.findMaterial(studentId, id);
    return { courseId: this.findTopic(studentId, m.topicId).courseId, topicId: m.topicId };
  }

  /**
   * An exam's topics (those with material attached to it, each counting only that material) and the
   * material. An item that is no longer an exam shows none; its links stay.
   */
  examTopics(studentId: string, examId: string): { topics: Omit<TopicSummary, "lastResult">[]; materials: MaterialSummary[] } {
    const item = this.schedule.findItem(studentId, examId);
    if (!item) throw new NotFoundError("Exam");
    if (item.kind !== "exam") return { topics: [], materials: [] };
    const stored = this.repo.listMaterialsOfExam(studentId, examId);
    const topics = new Map<string, Omit<TopicSummary, "lastResult">>();
    for (const m of stored) {
      const t = topics.get(m.topicId) ?? { id: m.topicId, name: m.topicName, materialCount: 0 };
      t.materialCount++;
      topics.set(m.topicId, t);
    }
    return { topics: [...topics.values()], materials: stored.map((m) => this.summary(studentId, m)) };
  }

  /** Each of these exams' topics (those with material attached to it), for the topics to review. */
  examTopicLists(studentId: string, examIds: string[]): Map<string, { id: string; name: string }[]> {
    const out = new Map<string, { id: string; name: string }[]>();
    for (const examId of new Set(examIds)) {
      const topics = new Map<string, string>();
      for (const m of this.repo.listMaterialsOfExam(studentId, examId)) topics.set(m.topicId, m.topicName);
      out.set(examId, [...topics].map(([id, name]) => ({ id, name })));
    }
    return out;
  }

  /** Every material of the course, for choosing what a quiz uses. */
  courseMaterial(studentId: string, courseId: string): MaterialSummary[] {
    this.checkCourse(studentId, courseId);
    return this.repo.listMaterialsOfCourse(studentId, courseId).map((m) => this.summary(studentId, m));
  }

  /**
   * The text of these materials for a quiz: each piece's note and slide text, with its topic, course and
   * exam. Nothing else about the material (file names, titles) is given. IDs that aren't the student's
   * are left out; the caller refuses the request when any is missing.
   */
  quizMaterial(studentId: string, ids: string[]): QuizText[] {
    return this.repo.findMaterials(studentId, ids).map((m) => ({
      id: m.id,
      topicId: m.topicId,
      courseId: m.courseId,
      examId: m.examId,
      text: [m.note, m.slideText].filter((t): t is string => !!t && t.trim() !== "").join("\n\n"),
    }));
  }

  /** The current names of these topics of the student. */
  topicNames(studentId: string, topicIds: string[]): Map<string, string> {
    return this.repo.topicNames(studentId, [...new Set(topicIds)]);
  }

  getMaterial(studentId: string, id: string): MaterialDetail {
    const m = this.findMaterial(studentId, id);
    return { ...this.summary(studentId, m), slideText: m.slideText };
  }

  addMaterial(studentId: string, v: NewMaterial): MaterialSaved {
    const note = noteText(v.note);
    if (note === null && v.slides === null) throw new InvalidMaterialError("Add a note, a slide file or both");
    return this.repo.transaction(() => {
      const topic = this.chooseTopic(studentId, v.topic);
      this.checkExam(studentId, v.examId, topic.courseId);
      const stored = this.repo.insertMaterial(
        studentId,
        { topicId: topic.id, examId: v.examId, note, ...slideColumns(v.slides, v.canvas ?? null) },
        this.stamp(),
      );
      return { material: this.summary(studentId, stored), warning: warningFor(v.slides) };
    });
  }

  updateMaterial(studentId: string, id: string, v: MaterialChanges): MaterialSaved {
    const saved = this.findMaterial(studentId, id);
    const topic = this.findTopic(studentId, v.topicId ?? saved.topicId);
    const current = this.findTopic(studentId, saved.topicId);
    if (topic.courseId !== current.courseId) throw new InvalidMaterialError("topicId: must be a topic of the same course");
    const note = "note" in v ? noteText(v.note ?? null) : saved.note;
    const slides: SlideColumns =
      v.slides === undefined
        ? {
            slideName: saved.slideName,
            slideText: saved.slideText,
            slidePages: saved.slidePages,
            littleText: saved.littleText,
            canvasFileId: saved.canvasFileId,
            canvasUpdatedAt: saved.canvasUpdatedAt,
          }
        : slideColumns(v.slides, v.canvas ?? null);
    if (note === null && slides.slideName === null) {
      throw new InvalidMaterialError("Material needs a note or a slide file; delete it instead");
    }
    const examId = "examId" in v ? (v.examId ?? null) : saved.examId;
    if (examId !== saved.examId || topic.id !== saved.topicId) this.checkExam(studentId, examId, topic.courseId);
    const stored = this.repo.updateMaterial(studentId, id, { topicId: topic.id, examId, note, ...slides }, this.stamp());
    return { material: this.summary(studentId, stored), warning: v.slides ? warningFor(v.slides) : null };
  }

  deleteMaterial(studentId: string, id: string): void {
    if (!this.repo.deleteMaterial(studentId, id)) throw new NotFoundError("Material");
  }

  // --- Helpers ---

  private chooseTopic(studentId: string, choice: TopicChoice): Topic {
    if ("topicId" in choice) return this.findTopic(studentId, choice.topicId);
    this.checkCourse(studentId, choice.courseId);
    const name = topicName(choice.topicName);
    return this.repo.findTopicByName(studentId, choice.courseId, name) ?? this.repo.insertTopic(studentId, choice.courseId, name, this.stamp());
  }

  /** An exam link must point at one of the student's exams in the topic's course. */
  private checkExam(studentId: string, examId: string | null, courseId: string): void {
    if (examId === null) return;
    const item = this.schedule.findItem(studentId, examId);
    if (!item) throw new NotFoundError("Exam");
    if (item.kind !== "exam" || item.courseId !== courseId) {
      throw new InvalidMaterialError("examId: must be an exam in the topic's course");
    }
  }

  private checkCourse(studentId: string, courseId: string): void {
    if (!this.schedule.findCourse(studentId, courseId)) throw new NotFoundError("Course");
  }

  private findTopic(studentId: string, topicId: string): Topic {
    const topic = this.repo.findTopic(studentId, topicId);
    if (!topic) throw new NotFoundError("Topic");
    return topic;
  }

  private findMaterial(studentId: string, id: string): StoredMaterial {
    const m = this.repo.findMaterial(studentId, id);
    if (!m) throw new NotFoundError("Material");
    return m;
  }

  /** The material as the app shows it; the exam's title comes from the Schedule Manager. */
  private summary(studentId: string, m: StoredMaterial): MaterialSummary {
    const exam = m.examId ? this.schedule.findItem(studentId, m.examId) : null;
    return {
      id: m.id,
      topicId: m.topicId,
      note: m.note,
      slideName: m.slideName,
      slidePages: m.slidePages,
      littleText: m.littleText,
      source: m.canvasFileId ? "canvas" : "upload",
      examId: m.examId,
      examTitle: exam?.title ?? null,
      updatedAt: m.updatedAt,
    };
  }

  private stamp(): string {
    return this.now().toISOString();
  }
}

/** The file's own name without any folder, as the student will see it. */
function slideName(raw: string): string {
  const base = raw.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f]/g, "").trim();
  return (base || "Slides").slice(0, SLIDE_NAME_MAX);
}

function topicName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length === 0 || name.length > TOPIC_NAME_MAX) {
    throw new InvalidMaterialError(`Topic names are 1 to ${TOPIC_NAME_MAX} characters`);
  }
  return name;
}

/** A note as stored: trimmed, null when empty. */
function noteText(raw: string | null): string | null {
  const note = raw?.trim() ?? "";
  if (note.length > NOTE_MAX) throw new InvalidMaterialError(`Notes are at most ${NOTE_MAX} characters`);
  return note.length === 0 ? null : note;
}

function slideColumns(slides: SlideFile | null, canvas: CanvasOrigin | null): SlideColumns {
  if (!slides) return { slideName: null, slideText: null, slidePages: null, littleText: false, canvasFileId: null, canvasUpdatedAt: null };
  return {
    slideName: slides.name,
    slideText: slides.text,
    slidePages: slides.pages,
    littleText: hasLittleText(slides.text, slides.pages),
    canvasFileId: canvas?.fileId ?? null,
    canvasUpdatedAt: canvas?.updatedAt ?? null,
  };
}

function warningFor(slides: SlideFile | null): string | null {
  if (!slides) return null;
  if (hasLittleText(slides.text, slides.pages)) return LITTLE_TEXT_WARNING;
  return slides.cut ? TEXT_CUT_WARNING : null;
}
