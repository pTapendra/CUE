import { randomUUID } from "node:crypto";
import type { Db } from "../db.js";
import type { Topic } from "./types.js";

/** A material row as stored: the exam is only an ID here; its title belongs to the Schedule Manager. */
export interface StoredMaterial {
  id: string;
  topicId: string;
  examId: string | null;
  note: string | null;
  slideName: string | null;
  slideText: string | null;
  slidePages: number | null;
  littleText: boolean;
  /** Set when the slides were imported from Canvas. */
  canvasFileId: string | null;
  canvasUpdatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The slide part of a material; all null when it has no slides. The Canvas file is set for imported slides. */
export interface SlideColumns {
  slideName: string | null;
  slideText: string | null;
  slidePages: number | null;
  littleText: boolean;
  canvasFileId: string | null;
  canvasUpdatedAt: string | null;
}

/** The topic already has material imported from this Canvas file. */
export class AlreadyAddedError extends Error {
  constructor() {
    super("This file is already in this topic.");
    this.name = "AlreadyAddedError";
  }
}

/** Runs a write, turning the one-file-per-topic rule into `AlreadyAddedError`. */
function oncePerTopic<T>(write: () => T): T {
  try {
    return write();
  } catch (e) {
    if ((e as { code?: string }).code === "SQLITE_CONSTRAINT_UNIQUE" && String((e as Error).message).includes("canvas_file_id")) {
      throw new AlreadyAddedError();
    }
    throw e;
  }
}

interface MaterialRow {
  id: string;
  topic_id: string;
  exam_item_id: string | null;
  note: string | null;
  slide_name: string | null;
  slide_text: string | null;
  slide_pages: number | null;
  little_text: number;
  canvas_file_id: string | null;
  canvas_updated_at: string | null;
  created_at: string;
  updated_at: string;
}

const toMaterial = (r: MaterialRow): StoredMaterial => ({
  id: r.id,
  topicId: r.topic_id,
  examId: r.exam_item_id,
  note: r.note,
  slideName: r.slide_name,
  slideText: r.slide_text,
  slidePages: r.slide_pages,
  littleText: r.little_text === 1,
  canvasFileId: r.canvas_file_id,
  canvasUpdatedAt: r.canvas_updated_at,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const TOPIC_SELECT = "SELECT id, course_id AS courseId, name, created_at AS createdAt, updated_at AS updatedAt FROM topics";
const MATERIAL_SELECT = `SELECT id, topic_id, exam_item_id, note, slide_name, slide_text, slide_pages, little_text,
  canvas_file_id, canvas_updated_at, created_at, updated_at FROM materials`;

/** Data owned by the Material Store: topics, and the notes and slide text under them. */
export class MaterialRepository {
  constructor(private readonly db: Db) {}

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }

  /** A course's topics by name, each with how much material it has. */
  listTopics(studentId: string, courseId: string): (Topic & { materialCount: number })[] {
    return this.db
      .prepare(
        `SELECT t.id, t.course_id AS courseId, t.name, t.created_at AS createdAt, t.updated_at AS updatedAt,
                (SELECT COUNT(*) FROM materials m WHERE m.topic_id = t.id) AS materialCount
         FROM topics t WHERE t.student_id = ? AND t.course_id = ? ORDER BY t.name COLLATE NOCASE`,
      )
      .all(studentId, courseId) as (Topic & { materialCount: number })[];
  }

  findTopic(studentId: string, topicId: string): Topic | null {
    return (this.db.prepare(`${TOPIC_SELECT} WHERE student_id = ? AND id = ?`).get(studentId, topicId) as Topic | undefined) ?? null;
  }

  /** The course's topic with this name, ignoring case. */
  findTopicByName(studentId: string, courseId: string, name: string): Topic | null {
    return (this.db
      .prepare(`${TOPIC_SELECT} WHERE student_id = ? AND course_id = ? AND name = ? COLLATE NOCASE`)
      .get(studentId, courseId, name) as Topic | undefined) ?? null;
  }

  insertTopic(studentId: string, courseId: string, name: string, now: string): Topic {
    const id = randomUUID();
    this.db
      .prepare("INSERT INTO topics (id, student_id, course_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(id, studentId, courseId, name, now, now);
    return { id, courseId, name, createdAt: now, updatedAt: now };
  }

  renameTopic(studentId: string, topicId: string, name: string, now: string): void {
    this.db.prepare("UPDATE topics SET name = ?, updated_at = ? WHERE student_id = ? AND id = ?").run(name, now, studentId, topicId);
  }

  /** Deletes the topic and, through the foreign key, its material. */
  deleteTopic(studentId: string, topicId: string): boolean {
    return this.db.prepare("DELETE FROM topics WHERE student_id = ? AND id = ?").run(studentId, topicId).changes > 0;
  }

  listMaterialsOfTopic(studentId: string, topicId: string): StoredMaterial[] {
    return (this.db
      .prepare(`${MATERIAL_SELECT} WHERE student_id = ? AND topic_id = ? ORDER BY created_at, rowid`)
      .all(studentId, topicId) as MaterialRow[]).map(toMaterial);
  }

  /** Every material of a course, by topic name, then oldest first. */
  listMaterialsOfCourse(studentId: string, courseId: string): StoredMaterial[] {
    return (this.db
      .prepare(
        `SELECT m.id, m.topic_id, m.exam_item_id, m.note, m.slide_name, m.slide_text, m.slide_pages, m.little_text,
                m.canvas_file_id, m.canvas_updated_at, m.created_at, m.updated_at
         FROM materials m JOIN topics t ON t.id = m.topic_id
         WHERE m.student_id = ? AND t.course_id = ? ORDER BY t.name COLLATE NOCASE, m.created_at, m.rowid`,
      )
      .all(studentId, courseId) as MaterialRow[]).map(toMaterial);
  }

  /** The material attached to an exam, by topic name, then oldest first. */
  listMaterialsOfExam(studentId: string, examId: string): (StoredMaterial & { topicName: string })[] {
    const rows = this.db
      .prepare(
        `SELECT m.id, m.topic_id, m.exam_item_id, m.note, m.slide_name, m.slide_text, m.slide_pages, m.little_text,
                m.canvas_file_id, m.canvas_updated_at, m.created_at, m.updated_at, t.name AS topic_name
         FROM materials m JOIN topics t ON t.id = m.topic_id
         WHERE m.student_id = ? AND m.exam_item_id = ? ORDER BY t.name COLLATE NOCASE, m.created_at, m.rowid`,
      )
      .all(studentId, examId) as (MaterialRow & { topic_name: string })[];
    return rows.map((r) => ({ ...toMaterial(r), topicName: r.topic_name }));
  }

  /** These materials of the student, each with its topic's course; IDs that aren't the student's are left out. */
  findMaterials(studentId: string, ids: string[]): (StoredMaterial & { courseId: string })[] {
    if (ids.length === 0) return [];
    const rows = this.db
      .prepare(
        `SELECT m.id, m.topic_id, m.exam_item_id, m.note, m.slide_name, m.slide_text, m.slide_pages, m.little_text,
                m.canvas_file_id, m.canvas_updated_at, m.created_at, m.updated_at, t.course_id
         FROM materials m JOIN topics t ON t.id = m.topic_id
         WHERE m.student_id = ? AND m.id IN (${ids.map(() => "?").join(", ")})`,
      )
      .all(studentId, ...ids) as (MaterialRow & { course_id: string })[];
    return rows.map((r) => ({ ...toMaterial(r), courseId: r.course_id }));
  }

  /** The names of these topics of the student, by ID. */
  topicNames(studentId: string, ids: string[]): Map<string, string> {
    if (ids.length === 0) return new Map();
    const rows = this.db
      .prepare(`SELECT id, name FROM topics WHERE student_id = ? AND id IN (${ids.map(() => "?").join(", ")})`)
      .all(studentId, ...ids) as { id: string; name: string }[];
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  findMaterial(studentId: string, id: string): StoredMaterial | null {
    const row = this.db.prepare(`${MATERIAL_SELECT} WHERE student_id = ? AND id = ?`).get(studentId, id) as MaterialRow | undefined;
    return row ? toMaterial(row) : null;
  }

  insertMaterial(
    studentId: string,
    v: { topicId: string; examId: string | null; note: string | null } & SlideColumns,
    now: string,
  ): StoredMaterial {
    const id = randomUUID();
    oncePerTopic(() =>
      this.db
        .prepare(
          `INSERT INTO materials (id, student_id, topic_id, exam_item_id, note, slide_name, slide_text, slide_pages,
             little_text, source, canvas_file_id, canvas_updated_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id, studentId, v.topicId, v.examId, v.note, v.slideName, v.slideText, v.slidePages, v.littleText ? 1 : 0,
          sourceOf(v), v.canvasFileId, v.canvasUpdatedAt, now, now,
        ),
    );
    return this.findMaterial(studentId, id)!;
  }

  /** Replaces every editable field with the given values. */
  updateMaterial(
    studentId: string,
    id: string,
    v: { topicId: string; examId: string | null; note: string | null } & SlideColumns,
    now: string,
  ): StoredMaterial {
    oncePerTopic(() =>
      this.db
        .prepare(
          `UPDATE materials SET topic_id = ?, exam_item_id = ?, note = ?, slide_name = ?, slide_text = ?, slide_pages = ?,
             little_text = ?, source = ?, canvas_file_id = ?, canvas_updated_at = ?, updated_at = ?
           WHERE student_id = ? AND id = ?`,
        )
        .run(
          v.topicId, v.examId, v.note, v.slideName, v.slideText, v.slidePages, v.littleText ? 1 : 0,
          sourceOf(v), v.canvasFileId, v.canvasUpdatedAt, now, studentId, id,
        ),
    );
    return this.findMaterial(studentId, id)!;
  }

  /** The Canvas files already imported into this topic of the student. */
  importedCanvasFiles(studentId: string, topicId: string): Set<string> {
    const rows = this.db
      .prepare("SELECT canvas_file_id AS id FROM materials WHERE student_id = ? AND topic_id = ? AND canvas_file_id IS NOT NULL")
      .all(studentId, topicId) as { id: string }[];
    return new Set(rows.map((r) => r.id));
  }

  deleteMaterial(studentId: string, id: string): boolean {
    return this.db.prepare("DELETE FROM materials WHERE student_id = ? AND id = ?").run(studentId, id).changes > 0;
  }
}

const sourceOf = (v: SlideColumns) => (v.canvasFileId ? "canvas" : "upload");
