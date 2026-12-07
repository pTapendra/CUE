import {
  CanvasAuthError,
  CanvasUnavailableError,
  type CanvasAssignment,
  type CanvasClient,
  type CanvasCourse,
  type CanvasEvent,
  CanvasForbiddenError,
  FileTooLargeError,
  type CanvasFile,
  type CanvasModule,
} from "./CanvasClient.js";

/** A file in a fake course: what Canvas says about it, its bytes, and whether the Files list shows it. */
export interface FakeCanvasFile {
  courseId: string;
  file: CanvasFile;
  bytes: Uint8Array;
  inFiles: boolean;
}

export interface FakeCanvasData {
  courses: CanvasCourse[];
  assignments: CanvasAssignment[];
  events: CanvasEvent[];
  files?: FakeCanvasFile[];
  /** Each course's modules. A module with `items: null` is read through listModuleItems. */
  modules?: (CanvasModule & { courseId: string; allItems?: CanvasModule["items"] })[];
}

/** In-memory Canvas for tests and offline demos. */
export class FakeCanvasClient implements CanvasClient {
  rejectToken = false;
  /** When set, reading every event of a course (whatever its date) fails as if Canvas could not be reached. */
  failEventLookups = false;
  userId = "42";
  /** Courses whose Files list this student may not see. */
  hiddenFiles = new Set<string>();
  /** Every Canvas read of files and modules, in order. */
  readonly reads: string[] = [];

  constructor(public data: FakeCanvasData) {}

  async listCourses() {
    this.check();
    return this.data.courses;
  }

  async listAssignments(courseId: string) {
    this.check();
    return this.data.assignments.filter((a) => a.courseId === courseId);
  }

  async listCalendarEvents(courseIds: string[], from: Date, to: Date) {
    this.check();
    return this.data.events.filter((e) => {
      if (!courseIds.includes(e.courseId)) return false;
      if (!e.startAt) return true;
      const t = Date.parse(e.startAt);
      return t >= from.getTime() && t <= to.getTime();
    });
  }

  async listAllCalendarEvents(courseIds: string[]) {
    this.check();
    if (this.failEventLookups) throw new CanvasUnavailableError("lookup failed");
    return this.data.events.filter((e) => courseIds.includes(e.courseId));
  }

  async whoAmI() {
    this.check();
    return { id: this.userId };
  }

  async listCourseFiles(courseId: string) {
    this.check();
    this.reads.push(`files ${courseId}`);
    if (this.hiddenFiles.has(courseId)) throw new CanvasForbiddenError();
    return (this.data.files ?? []).filter((f) => f.courseId === courseId && f.inFiles).map((f) => f.file);
  }

  async listModules(courseId: string) {
    this.check();
    this.reads.push(`modules ${courseId}`);
    return (this.data.modules ?? []).filter((m) => m.courseId === courseId).map(({ id, name, items }) => ({ id, name, items }));
  }

  async listModuleItems(courseId: string, moduleId: string) {
    this.check();
    this.reads.push(`module items ${courseId} ${moduleId}`);
    const m = (this.data.modules ?? []).find((x) => x.courseId === courseId && x.id === moduleId);
    return m?.allItems ?? m?.items ?? [];
  }

  async getCourseFile(courseId: string, fileId: string) {
    this.check();
    this.reads.push(`file ${courseId} ${fileId}`);
    return (this.data.files ?? []).find((f) => f.courseId === courseId && f.file.id === fileId)?.file ?? null;
  }

  async download(url: string, maxBytes: number) {
    this.check();
    this.reads.push(`download ${url}`);
    const found = (this.data.files ?? []).find((f) => f.file.url === url);
    if (!found) throw new CanvasForbiddenError();
    if (found.bytes.byteLength > maxBytes) throw new FileTooLargeError();
    return found.bytes;
  }

  private check() {
    if (this.rejectToken) throw new CanvasAuthError();
  }
}
