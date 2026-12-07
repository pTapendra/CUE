import {
  CanvasAuthError,
  CanvasForbiddenError,
  CanvasUnavailableError,
  FileTooLargeError,
  canvasIdString,
  type CanvasAssignment,
  type CanvasClient,
  type CanvasCourse,
  type CanvasEvent,
  type CanvasFile,
  type CanvasModule,
  type CanvasModuleItem,
} from "./CanvasClient.js";

type Fetch = typeof fetch;

const MAX_PAGES = 50;
const MAX_REDIRECTS = 5;
const DOWNLOAD_MS = 60_000;
export const SLIDE_TYPES = ["application/pdf", "application/vnd.openxmlformats-officedocument.presentationml.presentation"];

/** For the reads where Canvas may refuse the student a resource: tells that apart from a bad token. */
type Refusal = "forbidden" | "auth";

/**
 * Reads from the Canvas REST API with a personal access token.
 * The only request method in this class is GET (read-only Canvas access).
 */
export class HttpCanvasClient implements CanvasClient {
  private readonly baseUrl: string;

  constructor(
    baseUrl: string,
    private readonly token: string,
    private readonly fetchImpl: Fetch = fetch,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  async listCourses(): Promise<CanvasCourse[]> {
    const rows = await this.getAll<any>("/api/v1/courses", {
      enrollment_state: "active",
      per_page: "100",
    });
    return rows
      .filter((c) => c && c.id != null && c.name)
      .map((c) => ({ id: String(c.id), name: String(c.name), courseCode: c.course_code ?? null }));
  }

  async listAssignments(courseId: string): Promise<CanvasAssignment[]> {
    const rows = await this.getAll<any>(`/api/v1/courses/${encodeURIComponent(courseId)}/assignments`, {
      per_page: "100",
      order_by: "due_at",
    });
    return rows.map((a) => ({
      id: String(a.id),
      courseId,
      name: String(a.name ?? "Untitled assignment"),
      dueAt: a.due_at ?? null,
      isQuiz: Array.isArray(a.submission_types) && a.submission_types.includes("online_quiz"),
    }));
  }

  async listCalendarEvents(courseIds: string[], from: Date, to: Date): Promise<CanvasEvent[]> {
    return this.readEvents(courseIds, { start_date: from.toISOString(), end_date: to.toISOString() });
  }

  async listAllCalendarEvents(courseIds: string[]): Promise<CanvasEvent[]> {
    return this.readEvents(courseIds, { all_events: "true" });
  }

  /** Course events from the one events route Cue's login may read, at most 10 context codes per request. */
  private async readEvents(courseIds: string[], range: Record<string, string>): Promise<CanvasEvent[]> {
    const events: CanvasEvent[] = [];
    for (let i = 0; i < courseIds.length; i += 10) {
      const params = new URLSearchParams({ type: "event", ...range, per_page: "100" });
      for (const id of courseIds.slice(i, i + 10)) params.append("context_codes[]", `course_${id}`);
      for (const e of await this.getAll<any>("/api/v1/calendar_events", params)) {
        const event = toEvent(e);
        if (event) events.push(event);
      }
    }
    return events;
  }

  async whoAmI(): Promise<{ id: string }> {
    const res = await this.get(`${this.baseUrl}/api/v1/users/self`);
    let body: any;
    try {
      body = await res.json();
    } catch {
      throw new CanvasUnavailableError("Unreadable reply");
    }
    const id = canvasIdString(body?.id);
    if (id === null) throw new CanvasUnavailableError("Reply had no user ID");
    return { id };
  }

  async listCourseFiles(courseId: string): Promise<CanvasFile[]> {
    const params = new URLSearchParams({ per_page: "100" });
    for (const t of SLIDE_TYPES) params.append("content_types[]", t);
    const rows = await this.getAll<any>(`/api/v1/courses/${encodeURIComponent(courseId)}/files`, params, "forbidden");
    return rows.map(toFile).filter((f): f is CanvasFile => f !== null);
  }

  async listModules(courseId: string): Promise<CanvasModule[]> {
    const rows = await this.getAll<any>(
      `/api/v1/courses/${encodeURIComponent(courseId)}/modules`,
      { "include[]": "items", per_page: "100" },
      "forbidden",
    );
    return rows
      .filter((m) => m && m.id != null)
      .map((m) => ({ id: String(m.id), name: String(m.name ?? "Module"), items: Array.isArray(m.items) ? m.items.map(toItem) : null }));
  }

  async listModuleItems(courseId: string, moduleId: string): Promise<CanvasModuleItem[]> {
    const path = `/api/v1/courses/${encodeURIComponent(courseId)}/modules/${encodeURIComponent(moduleId)}/items`;
    return (await this.getAll<any>(path, { per_page: "100" }, "forbidden")).map(toItem);
  }

  async getCourseFile(courseId: string, fileId: string): Promise<CanvasFile | null> {
    const url = `${this.baseUrl}/api/v1/courses/${encodeURIComponent(courseId)}/files/${encodeURIComponent(fileId)}`;
    const res = await this.get(url, "forbidden", true);
    if (res.status === 404) return null;
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new CanvasUnavailableError("Unreadable reply");
    }
    return toFile(body);
  }

  async download(url: string, maxBytes: number): Promise<Uint8Array> {
    const canvas = new URL(this.baseUrl);
    let current: URL;
    try {
      current = new URL(url, canvas);
    } catch {
      throw new CanvasUnavailableError("Bad download address");
    }
    // The token goes only while every hop so far has stayed on the Canvas host.
    let withToken = current.origin === canvas.origin;
    let triedWithout = false;
    const signal = AbortSignal.timeout(DOWNLOAD_MS);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (current.protocol !== "https:" && !(current.protocol === "http:" && canvas.protocol === "http:")) {
        throw new CanvasUnavailableError("Download address isn't https");
      }
      let res: Response;
      try {
        res = await this.fetchImpl(current.toString(), {
          method: "GET",
          redirect: "manual",
          signal,
          headers: withToken ? { Authorization: `Bearer ${this.token}` } : {},
        });
      } catch (err) {
        throw new CanvasUnavailableError((err as Error).message);
      }
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) throw new CanvasUnavailableError("Redirect without an address");
        current = new URL(location, current);
        if (current.origin !== canvas.origin) withToken = false;
        continue;
      }
      // A scoped token may be refused on the download path; its address carries a verifier of its own.
      if (res.status === 401 && withToken && !triedWithout && current.searchParams.has("verifier")) {
        withToken = false;
        triedWithout = true;
        hop--;
        continue;
      }
      if (res.status === 401 || res.status === 403 || res.status === 404) throw new CanvasForbiddenError();
      if (!res.ok) throw new CanvasUnavailableError(`HTTP ${res.status}`);
      return readCapped(res, maxBytes);
    }
    throw new CanvasUnavailableError("Too many redirects");
  }

  /**
   * GET a list endpoint and follow Canvas's Link: rel="next" pagination. A list it can't read whole
   * fails instead of coming back short: a sync treats what's missing from a list as removed.
   */
  private async getAll<T>(path: string, query: Record<string, string> | URLSearchParams, refusal: Refusal = "auth"): Promise<T[]> {
    const params = query instanceof URLSearchParams ? query : new URLSearchParams(query);
    let url: string | null = `${this.baseUrl}${path}?${params}`;
    const out: T[] = [];
    for (let page = 0; url; page++) {
      if (page === MAX_PAGES) throw new CanvasUnavailableError(`More than ${MAX_PAGES} pages`);
      const res = await this.get(url, refusal);
      const body = (await res.json()) as unknown;
      if (!Array.isArray(body)) throw new CanvasUnavailableError("Expected a list");
      out.push(...(body as T[]));
      url = nextLink(res.headers.get("link"));
      // Never send the token to another host, even if a Link header points there.
      if (url && new URL(url).origin !== new URL(this.baseUrl).origin) throw new CanvasUnavailableError("Next page is on another host");
    }
    return out;
  }

  /**
   * GET with the token. A 401 is a rejected token, except for reads that allow refusals: there, a 401 whose
   * body says `"status": "unauthorized"` (this student may not see it) and a 403 or 404 are `CanvasForbiddenError`.
   */
  private async get(url: string, refusal: Refusal = "auth", allowMissing = false): Promise<Response> {
    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        method: "GET",
        headers: { Authorization: `Bearer ${this.token}`, Accept: "application/json" },
      });
    } catch (err) {
      throw new CanvasUnavailableError((err as Error).message);
    }
    if (allowMissing && res.status === 404) return res;
    if (refusal === "forbidden") {
      if (res.status === 403 || res.status === 404) throw new CanvasForbiddenError();
      if (res.status === 401) {
        const body = (await res.json().catch(() => null)) as { status?: unknown } | null;
        if (body?.status === "unauthorized") throw new CanvasForbiddenError();
      }
    }
    if (res.status === 401) throw new CanvasAuthError();
    if (!res.ok) throw new CanvasUnavailableError(`HTTP ${res.status}`);
    return res;
  }
}

/** A Canvas file object; null when it has no ID. */
function toFile(f: any): CanvasFile | null {
  const id = canvasIdString(f?.id);
  if (id === null) return null;
  return {
    id,
    name: String(f.display_name ?? f.filename ?? "File"),
    size: Number.isFinite(f.size) ? Number(f.size) : 0,
    contentType: String(f["content-type"] ?? f.content_type ?? ""),
    updatedAt: f.updated_at ?? f.modified_at ?? null,
    lockedForUser: f.locked_for_user === true || f.locked === true,
    url: typeof f.url === "string" ? f.url : "",
  };
}

function toItem(i: any): CanvasModuleItem {
  return { type: String(i?.type ?? ""), contentId: canvasIdString(i?.content_id) };
}

/** The body, stopped as soon as it passes `maxBytes`, whatever the file's size said. */
async function readCapped(res: Response, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw new FileTooLargeError();
  if (!res.body) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new FileTooLargeError();
      }
      chunks.push(value);
    }
  } catch (err) {
    if (err instanceof FileTooLargeError) throw err;
    throw new CanvasUnavailableError((err as Error).message);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

/** A Canvas calendar event in a course; null for any other context. */
function toEvent(e: any): CanvasEvent | null {
  const match = /^course_(.+)$/.exec(String(e?.context_code ?? ""));
  if (!match) return null;
  return { id: String(e.id), courseId: match[1], title: String(e.title ?? "Event"), startAt: e.start_at ?? null, endAt: e.end_at ?? null, allDay: e.all_day === true };
}

export function nextLink(header: string | null): string | null {
  if (!header) return null;
  for (const part of header.split(",")) {
    const m = /<([^>]+)>\s*;\s*rel="next"/.exec(part);
    if (m) return m[1];
  }
  return null;
}
