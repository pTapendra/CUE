import type { Course, Item, Material, SlidePick, TopicSummary } from '../api/types';

/** The largest slide file the server reads, so the phone can say so before uploading. */
export const MAX_SLIDE_BYTES = 25 * 1024 * 1024;
export const TOO_LARGE = 'This file is too large. Cue reads slide files up to 25 MB.';
export const LITTLE_TEXT =
  "Cue found little text in these slides. Scanned slides and text inside pictures can't be read. Add a note in your own words so quizzes have something to use.";
export const NOTE_MAX = 10_000;

/** "1 item", "3 items". */
export function materialCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'item' : 'items'}`;
}

/** What a material card says: its heading, and the details under it. */
export function materialLines(m: Material): { heading: string; details: string[] } {
  const details: string[] = [];
  if (m.slideName && m.slidePages !== null) details.push(`${m.slidePages} ${m.slidePages === 1 ? 'page' : 'pages'}`);
  if (m.examTitle) details.push(`For ${m.examTitle}`);
  return { heading: m.slideName ?? 'Note', details };
}

/** The first part of a note, on one line. */
export function notePreview(note: string, max = 140): string {
  const line = note.replace(/\s+/g, ' ').trim();
  return line.length <= max ? line : `${line.slice(0, max - 1).trimEnd()}…`;
}

export interface ExamChoice {
  id: string;
  title: string;
  /** The exam has no course yet: saving puts it in this one. */
  noCourse: boolean;
}

/**
 * The exams material in `courseId` can be for: the course's exams that are still ahead (or undated), then
 * the student's exams with no course. The exam it is already for stays in the list even if it has passed.
 */
export function examChoices(items: Item[], courseId: string, now: Date, currentExamId: string | null = null): ExamChoice[] {
  const ahead = (i: Item) => i.dueAt === null || Date.parse(i.dueAt) >= now.getTime() || i.id === currentExamId;
  const byDate = (a: Item, b: Item) =>
    (a.dueAt === null ? Infinity : Date.parse(a.dueAt)) - (b.dueAt === null ? Infinity : Date.parse(b.dueAt)) ||
    a.title.localeCompare(b.title);
  const exams = items.filter((i) => i.kind === 'exam' && ahead(i));
  const own = exams.filter((i) => i.courseId === courseId).sort(byDate);
  const loose = exams.filter((i) => i.courseId === null).sort(byDate);
  return [
    ...own.map((i) => ({ id: i.id, title: i.title, noCourse: false })),
    ...loose.map((i) => ({ id: i.id, title: i.title, noCourse: true })),
  ];
}

/** Said under the exam choice when the chosen exam has no course. */
export function noCourseLine(course: Course): string {
  return `Saving puts this exam in ${course.code ?? course.name}.`;
}

/** Whether a picked file is too large to upload. */
export function tooLarge(pick: SlidePick): boolean {
  return pick.size !== null && pick.size > MAX_SLIDE_BYTES;
}

/** How many weak topics an exam card shows before "Show all N". */
export const WEAK_SHOWN = 3;

/** "Last quiz: 2 of 5 right", or "Not quizzed yet". */
export function lastQuizLabel(result: TopicSummary['lastResult']): string {
  return result ? `Last quiz: ${result.right} of ${result.answered} right` : 'Not quizzed yet';
}

/** A topic row's line: how much material, and how the last quiz went. */
export function topicMeta(t: TopicSummary): string {
  return `${materialCountLabel(t.materialCount)} · ${lastQuizLabel(t.lastResult)}`;
}

/**
 * An exam's topics, weakest first: the course's topics (which come weakest first) that have material for
 * the exam.
 */
export function examWeakTopics(topics: TopicSummary[], materials: Material[], examId: string): TopicSummary[] {
  const withMaterial = new Set(materials.filter((m) => m.examId === examId).map((m) => m.topicId));
  return topics.filter((t) => withMaterial.has(t.id));
}
