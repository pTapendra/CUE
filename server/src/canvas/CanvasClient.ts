/**
 * Adapter interface for Canvas (see Table 2: CanvasClient).
 * Subsystems depend on this interface, never on the HTTP details,
 * so the access route (personal token now, OAuth later) can change here alone.
 * Every method is a read: Cue never writes to Canvas.
 * The login's token requests (exchange, renew, revoke) live in CanvasLogin.
 */
/** A Canvas ID from a JSON reply (a number or a string) as a string, or null if it is neither. */
export function canvasIdString(raw: unknown): string | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return String(raw);
  if (typeof raw === "string" && raw !== "") return raw;
  return null;
}

export interface CanvasClient {
  listCourses(): Promise<CanvasCourse[]>;
  listAssignments(courseId: string): Promise<CanvasAssignment[]>;
  listCalendarEvents(courseIds: string[], from: Date, to: Date): Promise<CanvasEvent[]>;
  /** Every event of these courses, whatever its date (Canvas leaves deleted events out). */
  listAllCalendarEvents(courseIds: string[]): Promise<CanvasEvent[]>;
  /** Who the token belongs to (GET /api/v1/users/self). */
  whoAmI(): Promise<{ id: string }>;
  /** A course's PDF and PowerPoint files. `CanvasForbiddenError` when the student may not see the Files list. */
  listCourseFiles(courseId: string): Promise<CanvasFile[]>;
  /** A course's modules, with their items when Canvas includes them (`items: null` otherwise). */
  listModules(courseId: string): Promise<CanvasModule[]>;
  listModuleItems(courseId: string, moduleId: string): Promise<CanvasModuleItem[]>;
  /** One file of a course; null when it isn't there. `CanvasForbiddenError` when the student may not see it. */
  getCourseFile(courseId: string, fileId: string): Promise<CanvasFile | null>;
  /**
   * A file's bytes from its download address. The token is sent only to the Canvas host, never after a
   * redirect to another one. `FileTooLargeError` past `maxBytes`.
   */
  download(url: string, maxBytes: number): Promise<Uint8Array>;
}

export interface CanvasFile {
  id: string;
  name: string;
  /** In bytes. */
  size: number;
  contentType: string;
  updatedAt: string | null;
  lockedForUser: boolean;
  /** Where the file downloads from; empty when Canvas gives none (for example, a locked file). */
  url: string;
}

export interface CanvasModule {
  id: string;
  name: string;
  items: CanvasModuleItem[] | null;
}

export interface CanvasModuleItem {
  type: string;
  /** For a `File` item, the file's ID. */
  contentId: string | null;
}

export interface CanvasCourse {
  id: string;
  name: string;
  courseCode: string | null;
}

export interface CanvasAssignment {
  id: string;
  courseId: string;
  name: string;
  dueAt: string | null;
  /** Canvas marks graded quizzes with this submission type. */
  isQuiz: boolean;
}

export interface CanvasEvent {
  id: string;
  courseId: string;
  title: string;
  startAt: string | null;
  endAt: string | null;
  allDay: boolean;
}

export type CanvasClientFactory = (baseUrl: string, token: string) => CanvasClient;

/** Canvas refused the token (expired, revoked or wrong). */
export class CanvasAuthError extends Error {
  constructor() {
    super("Canvas rejected the access token");
    this.name = "CanvasAuthError";
  }
}

/** Canvas could not be reached or returned an unexpected error. */
export class CanvasUnavailableError extends Error {
  constructor(detail: string) {
    super(`Canvas is unavailable: ${detail}`);
    this.name = "CanvasUnavailableError";
  }
}

/** Canvas refuses this student this resource (a hidden Files tab, a locked module), not the token itself. */
export class CanvasForbiddenError extends CanvasUnavailableError {
  constructor() {
    super("not allowed for this student");
    this.name = "CanvasForbiddenError";
  }
}

/** A download was larger than Cue reads. */
export class FileTooLargeError extends Error {
  constructor() {
    super("The file is larger than Cue reads");
    this.name = "FileTooLargeError";
  }
}
