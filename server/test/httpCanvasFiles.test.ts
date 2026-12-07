import { describe, expect, it } from "vitest";
import { CanvasAuthError, CanvasForbiddenError, CanvasUnavailableError, FileTooLargeError } from "../src/canvas/CanvasClient.js";
import { HttpCanvasClient } from "../src/canvas/HttpCanvasClient.js";

const BASE = "https://school.instructure.com";
const STORAGE = "https://files.storage.example";

type Reply = { status?: number; body?: unknown; bytes?: Uint8Array; location?: string; link?: string };
type Call = { url: string; auth: string | null; redirect: RequestRedirect | undefined };

/** A fetch that answers each address from `replies` (matched by prefix) and records what it was sent. */
function fakeFetch(replies: Record<string, Reply | ((auth: string | null) => Reply)>) {
  const calls: Call[] = [];
  const impl = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const auth = new Headers(init?.headers).get("authorization");
    calls.push({ url, auth, redirect: init?.redirect });
    const key = Object.keys(replies)
      .filter((k) => url.startsWith(k))
      .sort((a, b) => b.length - a.length)[0];
    const found = key ? replies[key] : { status: 404, body: {} };
    const r = typeof found === "function" ? found(auth) : found;
    const headers: Record<string, string> = {};
    if (r.location) headers.location = r.location;
    if (r.link) headers.link = r.link;
    const body = r.bytes ?? (r.body === undefined ? null : JSON.stringify(r.body));
    return new Response(body as BodyInit | null, { status: r.status ?? 200, headers });
  }) as typeof fetch;
  return { impl, calls };
}

const PDF = new TextEncoder().encode("%PDF-1.4 slides");
const file = (id: number, extra: object = {}) => ({
  id,
  display_name: `File ${id}.pdf`,
  size: 1000,
  "content-type": "application/pdf",
  updated_at: "2026-11-01T00:00:00Z",
  url: `${BASE}/files/${id}/download?verifier=v${id}`,
  ...extra,
});

describe("HttpCanvasClient: course files and modules", () => {
  it("asks for PDF and PowerPoint files, follows pages, and reads each file's details", async () => {
    const { impl, calls } = fakeFetch({
      [`${BASE}/api/v1/courses/7/files?`]: { body: [file(1)], link: `<${BASE}/api/v1/courses/7/files?page=2>; rel="next"` },
      [`${BASE}/api/v1/courses/7/files?page=2`]: { body: [file(2, { locked_for_user: true, url: "" })] },
    });
    const files = await new HttpCanvasClient(BASE, "tok", impl).listCourseFiles("7");
    expect(files).toEqual([
      { id: "1", name: "File 1.pdf", size: 1000, contentType: "application/pdf", updatedAt: "2026-11-01T00:00:00Z", lockedForUser: false, url: `${BASE}/files/1/download?verifier=v1` },
      { id: "2", name: "File 2.pdf", size: 1000, contentType: "application/pdf", updatedAt: "2026-11-01T00:00:00Z", lockedForUser: true, url: "" },
    ]);
    const first = new URL(calls[0]!.url);
    expect(first.searchParams.getAll("content_types[]")).toEqual([
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ]);
    expect(calls.every((c) => c.auth === "Bearer tok")).toBe(true);
  });

  it("tells a hidden Files tab apart from a rejected token", async () => {
    const hidden = fakeFetch({ [`${BASE}/api/v1/courses/7/files`]: { status: 401, body: { status: "unauthorized", errors: [{ message: "user not authorized" }] } } });
    await expect(new HttpCanvasClient(BASE, "tok", hidden.impl).listCourseFiles("7")).rejects.toBeInstanceOf(CanvasForbiddenError);
    const forbidden = fakeFetch({ [`${BASE}/api/v1/courses/7/files`]: { status: 403, body: {} } });
    await expect(new HttpCanvasClient(BASE, "tok", forbidden.impl).listCourseFiles("7")).rejects.toBeInstanceOf(CanvasForbiddenError);
    const rejected = fakeFetch({ [`${BASE}/api/v1/courses/7/files`]: { status: 401, body: { errors: [{ message: "Invalid access token." }] } } });
    await expect(new HttpCanvasClient(BASE, "tok", rejected.impl).listCourseFiles("7")).rejects.toBeInstanceOf(CanvasAuthError);
  });

  it("reads modules with their items, and a module's items on their own", async () => {
    const { impl, calls } = fakeFetch({
      [`${BASE}/api/v1/courses/7/modules?`]: {
        body: [
          { id: 10, name: "Week 1", items: [{ type: "File", content_id: 1 }, { type: "Page", content_id: 5 }] },
          { id: 11, name: "Week 2" },
        ],
      },
      [`${BASE}/api/v1/courses/7/modules/11/items`]: { body: [{ type: "File", content_id: 3 }] },
    });
    const client = new HttpCanvasClient(BASE, "tok", impl);
    expect(await client.listModules("7")).toEqual([
      { id: "10", name: "Week 1", items: [{ type: "File", contentId: "1" }, { type: "Page", contentId: "5" }] },
      { id: "11", name: "Week 2", items: null },
    ]);
    expect(new URL(calls[0]!.url).searchParams.get("include[]")).toBe("items");
    expect(await client.listModuleItems("7", "11")).toEqual([{ type: "File", contentId: "3" }]);
  });

  it("reads one file, and a file that isn't there is null", async () => {
    const { impl } = fakeFetch({ [`${BASE}/api/v1/courses/7/files/1`]: { body: file(1) } });
    const client = new HttpCanvasClient(BASE, "tok", impl);
    expect((await client.getCourseFile("7", "1"))?.name).toBe("File 1.pdf");
    expect(await client.getCourseFile("7", "2")).toBeNull();
  });
});

describe("HttpCanvasClient: downloads", () => {
  it("follows a redirect to another host without the token", async () => {
    const { impl, calls } = fakeFetch({
      [`${BASE}/files/1/download`]: { status: 302, location: `${STORAGE}/blob/1?sig=abc` },
      [`${STORAGE}/blob/1`]: (auth) => (auth ? { status: 400, body: { error: "two auth methods" } } : { bytes: PDF }),
    });
    const bytes = await new HttpCanvasClient(BASE, "tok", impl).download(`${BASE}/files/1/download?verifier=v1`, 1000);
    expect(new TextDecoder().decode(bytes)).toBe("%PDF-1.4 slides");
    expect(calls).toEqual([
      { url: `${BASE}/files/1/download?verifier=v1`, auth: "Bearer tok", redirect: "manual" },
      { url: `${STORAGE}/blob/1?sig=abc`, auth: null, redirect: "manual" },
    ]);
  });

  it("never sends the token again once a redirect has left Canvas, even back to Canvas", async () => {
    const { impl, calls } = fakeFetch({
      [`${BASE}/files/1/download`]: { status: 302, location: `${STORAGE}/hop` },
      [`${STORAGE}/hop`]: { status: 302, location: `${BASE}/files/1/final` },
      [`${BASE}/files/1/final`]: { bytes: PDF },
    });
    await new HttpCanvasClient(BASE, "tok", impl).download(`${BASE}/files/1/download`, 1000);
    expect(calls.map((c) => c.auth)).toEqual(["Bearer tok", null, null]);
  });

  it("never sends the token to an address that isn't on Canvas", async () => {
    const { impl, calls } = fakeFetch({ [`${STORAGE}/blob/1`]: { bytes: PDF } });
    await new HttpCanvasClient(BASE, "tok", impl).download(`${STORAGE}/blob/1`, 1000);
    expect(calls).toEqual([{ url: `${STORAGE}/blob/1`, auth: null, redirect: "manual" }]);
  });

  it("refuses a redirect to plain http when Canvas is on https", async () => {
    const { impl, calls } = fakeFetch({ [`${BASE}/files/1/download`]: { status: 302, location: "http://files.storage.example/blob/1" } });
    await expect(new HttpCanvasClient(BASE, "tok", impl).download(`${BASE}/files/1/download`, 1000)).rejects.toBeInstanceOf(CanvasUnavailableError);
    expect(calls).toHaveLength(1);
  });

  it("gives up after five redirects", async () => {
    const { impl, calls } = fakeFetch({ [`${STORAGE}/loop`]: { status: 302, location: `${STORAGE}/loop` } });
    await expect(new HttpCanvasClient(BASE, "tok", impl).download(`${STORAGE}/loop`, 1000)).rejects.toThrow("Too many redirects");
    expect(calls).toHaveLength(6);
  });

  it("tries a verifier address once without the token when Canvas refuses the token there", async () => {
    const { impl, calls } = fakeFetch({
      [`${BASE}/files/1/download`]: (auth) => (auth ? { status: 401, body: {} } : { bytes: PDF }),
    });
    const bytes = await new HttpCanvasClient(BASE, "tok", impl).download(`${BASE}/files/1/download?verifier=v1`, 1000);
    expect(bytes.byteLength).toBe(PDF.byteLength);
    expect(calls.map((c) => c.auth)).toEqual(["Bearer tok", null]);
  });

  it("stops reading past the size limit, whatever the file said its size was", async () => {
    const big = new Uint8Array(5000);
    const { impl } = fakeFetch({ [`${STORAGE}/big`]: { bytes: big } });
    await expect(new HttpCanvasClient(BASE, "tok", impl).download(`${STORAGE}/big`, 4096)).rejects.toBeInstanceOf(FileTooLargeError);
  });

  it("a refused download is CanvasForbiddenError", async () => {
    const { impl } = fakeFetch({ [`${STORAGE}/blob`]: { status: 403, body: {} } });
    await expect(new HttpCanvasClient(BASE, "tok", impl).download(`${STORAGE}/blob`, 1000)).rejects.toBeInstanceOf(CanvasForbiddenError);
  });
});
