export type ItemKind = 'assignment' | 'exam' | 'event';
export type ItemStatus = 'not_started' | 'in_progress' | 'done' | 'postponed';

export interface Item {
  id: string;
  courseId: string | null;
  courseName: string | null;
  source: 'canvas' | 'manual';
  kind: ItemKind;
  title: string;
  dueAt: string | null;
  endsAt: string | null;
  allDay: boolean;
  studyMinutes: number | null;
  status: ItemStatus;
}

export interface Course {
  id: string;
  source: 'canvas' | 'manual';
  name: string;
  code: string | null;
}

export interface Week {
  from: string;
  to: string;
  items: Item[];
  undated: Item[];
  blocks: StudyBlock[];
  shortfalls: Shortfall[];
}

export interface Overview {
  items: Item[];
  undated: Item[];
  blocks: StudyBlock[];
  shortfalls: Shortfall[];
}

export interface StudyBlock {
  id: string;
  itemId: string;
  itemTitle: string;
  itemKind: ItemKind;
  courseName: string | null;
  itemDueAt: string | null;
  /** The item's study time in minutes: its own amount, else the default for its kind. */
  itemStudyMinutes: number;
  startsAt: string;
  endsAt: string;
  state: 'proposed' | 'accepted';
  index: number;
  total: number;
  clash: { title: string; startsAt: string; endsAt: string } | null;
  /** For an exam's block: its quizzed topics, weakest first. Empty (or absent) when there are none. */
  reviewTopics?: ReviewTopic[];
}

/** A topic a study block says to review, with how its last quiz went. */
export interface ReviewTopic {
  id: string;
  name: string;
  lastResult: { right: number; answered: number; quizAt: string };
}

export interface Shortfall {
  itemId: string;
  itemTitle: string;
  dueAt: string;
  neededMinutes: number;
  plannedMinutes: number;
}

export interface StudyWindow {
  weekday: number;
  enabled: boolean;
  start: string;
  end: string;
}

export interface PlannerSettings {
  timeZone: string | null;
  dailyLimitMinutes: number;
  windows: StudyWindow[];
}

export interface ConnectionStatus {
  connected: boolean;
  baseUrl: string | null;
  lastSyncedAt: string | null;
  /** True when the server is set up for Log in with Canvas. */
  loginAvailable: boolean;
  /** The account has a Canvas identity; it stays true after Disconnect. */
  linked: boolean;
}

export interface CanvasLoginStart {
  authorizeUrl: string;
  state: string;
}

export interface ProposedItem {
  key: string;
  courseName: string;
  kind: ItemKind;
  title: string;
  dueAt: string | null;
  needsDate: boolean;
}

/** One field Canvas changed on a saved item: the saved value, then Canvas's. */
export interface FieldChange {
  field: 'title' | 'dueAt' | 'endsAt' | 'allDay';
  from: string | boolean | null;
  to: string | boolean | null;
}

/** A saved item Canvas changed; Save gives it Canvas's values. */
export interface ChangedItem {
  key: string;
  courseName: string;
  /** The saved kind. */
  kind: ItemKind;
  /** Canvas's title. */
  title: string;
  changes: FieldChange[];
}

/** A saved item Canvas no longer has; Save removes it from Cue. */
export interface RemovedItem {
  key: string;
  courseName: string;
  kind: ItemKind;
  title: string;
  dueAt: string | null;
}

/** What a sync found since the student last saved. */
export interface SyncPreview {
  syncId: string;
  newItems: ProposedItem[];
  changed: ChangedItem[];
  removed: RemovedItem[];
  /** Items the student skipped in an earlier sync. */
  skipped: ProposedItem[];
}

export interface SyncCounts {
  added: number;
  updated: number;
  removed: number;
}

export interface ItemInput {
  title: string;
  kind: ItemKind;
  dueAt: string | null;
  courseId?: string | null;
  endsAt?: string | null;
  studyMinutes?: number;
}

/** A topic as the course page lists it. `lastResult` comes from quizzes. */
export interface TopicSummary {
  id: string;
  name: string;
  materialCount: number;
  lastResult: { right: number; answered: number; quizAt: string } | null;
}

export interface Topic {
  id: string;
  courseId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

/** A piece of study material: a note, the text of a slide file, or both. The server keeps no files. */
export interface Material {
  id: string;
  topicId: string;
  note: string | null;
  slideName: string | null;
  slidePages: number | null;
  /** Cue found little text in the slides (R5's warning applies). */
  littleText: boolean;
  /** "canvas" when the slides were imported from Canvas. */
  source: 'upload' | 'canvas';
  examId: string | null;
  examTitle: string | null;
  updatedAt: string;
}

export interface MaterialDetail extends Material {
  /** The text Cue read from the slides. */
  slideText: string | null;
}

export interface MaterialSaved {
  material: Material;
  warning: string | null;
}

/** A slide file the student picked on the phone, sent from where it is. */
export interface SlidePick {
  uri: string;
  name: string;
  mimeType: string;
  size: number | null;
  /** Reads the file's bytes. Expo's fetch sends a file part only through this; it can't send one by `uri`. */
  bytes?: () => Promise<Uint8Array>;
}

/**
 * What the material sheet saves. `slides`: a new file, `null` to remove the slides, left out to keep them.
 * `canvasFileId` replaces the slides with a file from Canvas instead.
 */
export interface MaterialInput {
  topic: { topicId: string } | { courseId: string; topicName: string };
  note: string;
  examId: string | null;
  slides?: SlidePick | null;
  canvasFileId?: string;
}

/** A PDF or PowerPoint file of a Canvas course that Cue can import. `foundIn` is "Files" or a module's name. */
export interface CanvasFile {
  id: string;
  name: string;
  size: number;
  updatedAt: string | null;
  foundIn: string;
  /** The topic already has this file. */
  alreadyAdded: boolean;
}

/** One file of an import: the material made, or why it couldn't be. */
export interface ImportResult {
  canvasFileId: string;
  material: Material | null;
  warning: string | null;
  error: { error: string; message: string } | null;
}

/** Why a student flagged a question; optional. */
export type FlagReason = 'wrong_answer' | 'not_in_material' | 'unclear' | 'other';

/** Where a quiz was started from; it decides what is preselected and, for an exam, what can be chosen. */
export type QuizScope =
  | { kind: 'topic'; courseId: string; topicId: string }
  | { kind: 'course'; courseId: string }
  | { kind: 'exam'; courseId: string; examId: string };

/** A question as the app gets it: no answer until it is answered. */
export interface QuizQuestion {
  id: string;
  position: number;
  prompt: string;
  options: string[];
  topicName: string;
}

export interface QuizStarted {
  id: string;
  /** "offline": practice questions made without the question service. */
  generator: 'claude' | 'offline';
  /** Cue used part of the material because it was long. */
  trimmed: boolean;
  discarded: number;
  questions: QuizQuestion[];
}

export interface AnswerMarked {
  correct: boolean;
  correctIndex: number;
  explanation: string;
  quote: string;
  topicName: string;
}

export interface QuizResult {
  right: number;
  answered: number;
  topics: { topicId: string; name: string; right: number; answered: number }[];
}

export type ReminderKind = 'start' | 'follow_up';
/** Why a reminder is in the inbox only: quiet hours, the 4-a-day limit, or reminders turned off. */
export type ReminderHeld = 'quiet' | 'limit' | 'off';

/** A start reminder or a follow-up for one accepted study block, as the server plans it. */
export interface Reminder {
  id: string;
  kind: ReminderKind;
  /** When it is about: the block's start, or its end. */
  dueAt: string;
  /** When the phone shows it; null when it is in the inbox only. */
  notifyAt: string | null;
  held: ReminderHeld | null;
  itemId: string;
  itemTitle: string;
  courseName: string | null;
  itemStatus: ItemStatus;
  /** Null once the block is gone. */
  blockId: string | null;
  blockStartsAt: string;
  blockEndsAt: string;
  blockIndex: number;
  blockTotal: number;
}

export interface ReminderSettings {
  enabled: boolean;
  /** "HH:MM", local time. Quiet hours run from quietStart to quietEnd, and may cross midnight. */
  quietStart: string;
  quietEnd: string;
  maxPerDay: number;
}

export interface ReminderList {
  settings: ReminderSettings;
  /** What the phone should have scheduled: the next 14 days. */
  schedule: Reminder[];
  /** Reminders whose time has come and that still need the student, newest first. */
  inbox: Reminder[];
}
