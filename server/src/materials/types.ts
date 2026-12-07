export interface Topic {
  id: string;
  courseId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

/** A topic as the course page and an exam list it, with the result of its last quiz (null if never quizzed). */
export interface TopicSummary {
  id: string;
  name: string;
  materialCount: number;
  lastResult: { right: number; answered: number; quizAt: string } | null;
}

/** A piece of material without its slide text, which can be long. */
export interface MaterialSummary {
  id: string;
  topicId: string;
  note: string | null;
  slideName: string | null;
  slidePages: number | null;
  littleText: boolean;
  /** Where the slides came from: "canvas" when imported, otherwise "upload" (also for a note alone). */
  source: "upload" | "canvas";
  examId: string | null;
  examTitle: string | null;
  updatedAt: string;
}

export interface MaterialDetail extends MaterialSummary {
  slideText: string | null;
}

/** What `addMaterial` and `updateMaterial` reply: the material, and a warning for the student, if any. */
export interface MaterialSaved {
  material: MaterialSummary;
  warning: string | null;
}

/** Text read from a slide file. */
export interface SlideFile {
  name: string;
  text: string;
  pages: number;
  /** The text was longer than Cue keeps and was cut. */
  cut: boolean;
}

export const NOTE_MAX = 10_000;
export const TOPIC_NAME_MAX = 80;
