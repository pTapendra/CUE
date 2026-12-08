#!/usr/bin/env node
// A small fake Canvas for developing and testing Cue without installing the
// real Canvas (which needs Docker and about 60 GB). Node 22+, on macOS, Windows
// or Linux; it reads the seed YAML with the yaml package, so run npm ci in the
// server folder first (npm run mock-canvas there runs this).
//
//   node scripts/mock-canvas.mjs            # http://<this Mac's address>:4000
//
// It serves the same demo data as the local Canvas, from
// seed/local-canvas-seed.yml, and only what Cue uses:
//
//   GET    /login/oauth2/auth          login page: pick a demo student
//   POST   /login/oauth2/token         exchange a code, or renew
//   DELETE /login/oauth2/token         revoke
//   GET    /api/v1/users/self
//   GET    /api/v1/courses
//   GET    /api/v1/courses/:id/assignments
//   GET    /api/v1/calendar_events
//   GET    /api/v1/courses/:id/files                (Database Systems hides its Files tab)
//   GET    /api/v1/courses/:id/files/:file_id
//   GET    /api/v1/courses/:id/modules
//   GET    /api/v1/courses/:id/modules/:module_id/items
//   GET    /files/:id/download?verifier=...         redirects to the file store
//
// Downloads redirect to a second listener on the next port, standing in for
// the file store Canvas uses. Like it, the store refuses a request that
// carries an Authorization header, so Cue must not send its token there.
//
// Dates count from the day this starts (like running the seed). Restart it to
// move them to today. State (codes, revoked tokens) lives in memory only.
//
// Settings (environment variables):
//   MOCK_CANVAS_PORT           default 4000 (the file store uses the next port)
//   MOCK_CANVAS_CLIENT_ID      default cue-mock
//   MOCK_CANVAS_CLIENT_SECRET  default cue-mock-secret
//   MOCK_CANVAS_TOKEN_SECONDS  default 3600; make it small to test renewal
//   MOCK_CANVAS_URL            the address phones and Cue use for it, when that
//                              isn't the one they connect to (a tunnel's https
//                              address); links it gives out use it
//   MOCK_CANVAS_STORE_URL      the same for the file store (downloads redirect
//                              there); default: the next port on the same host
//
// npm run tunnel (scripts/tunnel.mjs) sets the last two.

import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { fileBytes, fileType, readSeed, SEED_FILE } from "./demo-files.mjs";

const PORT = Number(process.env.MOCK_CANVAS_PORT ?? 4000);
const CLIENT_ID = process.env.MOCK_CANVAS_CLIENT_ID ?? "cue-mock";
const CLIENT_SECRET = process.env.MOCK_CANVAS_CLIENT_SECRET ?? "cue-mock-secret";
const TOKEN_SECONDS = Number(process.env.MOCK_CANVAS_TOKEN_SECONDS ?? 3600);
const OOB = "urn:ietf:wg:oauth:2.0:oob";
const PUBLIC_URL = process.env.MOCK_CANVAS_URL?.trim().replace(/\/+$/, "") || null;
const STORE_URL = process.env.MOCK_CANVAS_STORE_URL?.trim().replace(/\/+$/, "") || null;

/** This mock's address as the caller should use it. */
const baseOf = (req) => PUBLIC_URL ?? `http://${req.headers.host ?? `localhost:${PORT}`}`;
/** The file store's address, for a download redirect. */
const storeOf = (req) => STORE_URL ?? `http://${(req.headers.host ?? "localhost").replace(/:\d+$/, "")}:${PORT + 1}`;

// --- demo data ---------------------------------------------------------------

/** Local time, `days` from `start`, at hh:mm. */
function dayAt(start, days, hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() + days, h, m).toISOString();
}

function buildData(seed, start) {
  const courses = seed.courses.map((c, ci) => {
    const id = 101 + ci;
    const assignments = c.assignments.map((a, ai) => ({
      id: id * 1000 + ai + 1,
      name: a.title,
      due_at: a.due_day == null ? null : dayAt(start, a.due_day, "23:59"),
      points_possible: a.points,
      submission_types: [a.submission],
      course_id: id,
    }));
    if (c.quiz) {
      assignments.push({
        id: id * 1000 + 900,
        name: c.quiz.title,
        due_at: c.quiz.due_day == null ? null : dayAt(start, c.quiz.due_day, "23:59"),
        points_possible: (c.quiz.questions?.length ?? 0) * (seed.quiz_question_points ?? 1),
        submission_types: ["online_quiz"],
        course_id: id,
      });
    }
    const events = (c.events ?? []).map((e, ei) => ({
      id: id * 1000 + 500 + ei,
      title: e.title,
      context_code: `course_${id}`,
      all_day: e.all_day === true,
      start_at: e.all_day ? dayAt(start, e.day, "00:00") : dayAt(start, e.day, e.from),
      end_at: e.all_day ? dayAt(start, e.day, "00:00") : dayAt(start, e.day, e.to),
    }));
    assignments.sort((a, b) => (a.due_at ?? "9999").localeCompare(b.due_at ?? "9999"));
    return { id, name: c.name, course_code: c.code, assignments, events };
  });
  const students = seed.students.map((s, si) => ({
    id: 1 + si,
    name: s.name,
    // Personal access token for "connect with a token": the first name in lowercase + "-demo-token"
    // (Cue's token form needs at least 10 characters, so the first name alone is too short).
    personalToken: `${s.name.split(" ")[0].toLowerCase()}-demo-token`,
    courseIds: courses.filter((c) => s.courses.includes(c.course_code)).map((c) => c.id),
  }));
  return { courses, students };
}

const seed = readSeed(SEED_FILE);
const data = buildData(seed, new Date());

// --- course files ------------------------------------------------------------
// The slide files and modules in the seed (see seed/local-canvas-seed.yml), the
// same ones the local Canvas seed adds: in Files and a module, only in a module,
// locked, a PowerPoint file, and a course that hides its Files tab.

/** Days before `start`, as Canvas's updated_at. */
const daysAgo = (start, days) => new Date(start.getTime() - days * 86400000).toISOString();

function buildFiles(seed, start) {
  const files = [];
  const modules = [];
  const hiddenFiles = new Set();
  seed.courses.forEach((c, ci) => {
    const course = 101 + ci;
    if (c.files_tab_hidden) hiddenFiles.add(course);
    const byName = new Map();
    (c.files ?? []).forEach((f, fi) => {
      const id = course * 100 + fi + 1;
      files.push({
        id,
        course,
        display_name: f.name,
        filename: f.name.replace(/\s+/g, "_"),
        "content-type": fileType(f.name),
        updated_at: daysAgo(start, f.days_ago ?? 0),
        locked_for_user: f.locked === true,
        inFiles: f.only_in_module !== true,
        bytes: fileBytes(f),
        verifier: rand(),
      });
      if (!f.module) return;
      if (!byName.has(f.module)) {
        const mod = { id: course * 10 + byName.size + 1, course, name: f.module, fileIds: [] };
        byName.set(f.module, mod);
        modules.push(mod);
      }
      byName.get(f.module).fileIds.push(id);
    });
  });
  // A module with more than one file comes without its items, as Canvas does
  // for big modules (at a much lower count), so Cue's separate read is used.
  for (const mod of modules) mod.inline = mod.fileIds.length <= 1;
  return { files, modules, hiddenFiles };
}

// --- tokens ------------------------------------------------------------------
// Tokens carry the student ID, so they keep working if this restarts; expiry
// and revocation are remembered only while it runs.

const rand = () => randomBytes(12).toString("hex");
const STARTED = new Date();
const courseFiles = buildFiles(seed, STARTED);
const codes = new Map(); // code -> { studentId, expires }
const accessExpiry = new Map(); // access token -> ms
const revokedGrants = new Set();

function issue(studentId, grant = rand()) {
  const access = `mock-access.${studentId}.${grant}.${rand()}`;
  accessExpiry.set(access, Date.now() + TOKEN_SECONDS * 1000);
  return { access, refresh: `mock-refresh.${studentId}.${grant}` };
}

/** The student a bearer token belongs to, or null. */
function studentForToken(token) {
  if (!token) return null;
  const personal = data.students.find((s) => s.personalToken === token);
  if (personal) return personal;
  const m = /^mock-access\.(\d+)\.([0-9a-f]+)\.[0-9a-f]+$/.exec(token);
  if (!m || revokedGrants.has(m[2])) return null;
  const expires = accessExpiry.get(token);
  if (expires !== undefined && expires < Date.now()) return null;
  return data.students.find((s) => s.id === Number(m[1])) ?? null;
}

// --- HTTP --------------------------------------------------------------------

function send(res, status, body, headers = {}) {
  const isHtml = typeof body === "string";
  res.writeHead(status, {
    "Content-Type": isHtml ? "text/html; charset=utf-8" : "application/json",
    ...headers,
  });
  res.end(isHtml ? body : JSON.stringify(body));
}

const unauthorized = (res) =>
  send(res, 401, { errors: [{ message: "Invalid access token." }] }, { "WWW-Authenticate": 'Bearer realm="canvas-lms"' });

function readBody(req) {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => resolve(body));
  });
}

/** Sends one page of `rows`, with a Link: rel="next" header like Canvas. */
function sendPage(req, res, url, rows) {
  const perPage = Math.min(Math.max(Number(url.searchParams.get("per_page")) || 10, 1), 100);
  const page = Math.max(Number(url.searchParams.get("page")) || 1, 1);
  const headers = {};
  if (page * perPage < rows.length) {
    const next = new URL(url.pathname + url.search, baseOf(req));
    next.searchParams.set("page", String(page + 1));
    headers.Link = `<${next}>; rel="next"`;
  }
  send(res, 200, rows.slice((page - 1) * perPage, page * perPage), headers);
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function loginPage(url) {
  const state = url.searchParams.get("state") ?? "";
  const link = (params) => `/login/oauth2/auth?${new URLSearchParams({ ...params, state })}`;
  const rows = data.students
    .map((s) => {
      const courses = s.courseIds.map((id) => data.courses.find((c) => c.id === id).course_code).join(", ");
      return `<a class="student" href="${esc(link({ mock_login: s.id }))}"><b>${esc(s.name)}</b><span>${esc(courses)}</span></a>`;
    })
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mock Canvas login</title><style>
body{font-family:-apple-system,system-ui,sans-serif;margin:0;padding:24px 16px;background:#f5f5f5;color:#222}
h1{font-size:22px;margin:0 0 4px}p{color:#666;margin:0 0 20px}
.student{display:block;background:#fff;border-radius:10px;padding:14px 16px;margin-bottom:10px;text-decoration:none;color:inherit;box-shadow:0 1px 2px #0002}
.student span{display:block;color:#666;font-size:14px;margin-top:2px}
.deny{display:block;text-align:center;margin-top:16px;color:#b00}
</style></head><body><h1>Mock Canvas</h1><p>Log in to Cue as a demo student.</p>${rows}
<a class="deny" href="${esc(link({ error: "access_denied" }))}">Cancel</a></body></html>`;
}

function handleAuthorize(req, res, url) {
  const q = url.searchParams;
  // The out-of-band return page: Cue's login screen reads the code from this address.
  if (q.has("code") || q.has("error")) {
    return send(res, 200, "<!doctype html><title>Done</title><p>You can return to Cue.</p>");
  }
  const chosen = q.get("mock_login");
  if (chosen) {
    const code = rand();
    codes.set(code, { studentId: Number(chosen), expires: Date.now() + 10 * 60 * 1000 });
    return send(res, 302, "", { Location: `/login/oauth2/auth?${new URLSearchParams({ code, state: q.get("state") ?? "" })}` });
  }
  if (q.get("client_id") !== CLIENT_ID) return send(res, 400, "<p>Unknown client_id. Check CUE_CANVAS_CLIENT_ID.</p>");
  if (q.get("redirect_uri") !== OOB) return send(res, 400, "<p>redirect_uri must be the out-of-band address.</p>");
  return send(res, 200, loginPage(url));
}

async function handleToken(req, res) {
  if (req.method === "DELETE") {
    const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
    const m = /^mock-access\.\d+\.([0-9a-f]+)\./.exec(token);
    if (!m || !studentForToken(token)) return unauthorized(res);
    revokedGrants.add(m[1]);
    return send(res, 200, {});
  }
  const form = new URLSearchParams(await readBody(req));
  if (form.get("client_id") !== CLIENT_ID || form.get("client_secret") !== CLIENT_SECRET) {
    return send(res, 401, { error: "invalid_client" });
  }
  const grantType = form.get("grant_type");
  if (grantType === "authorization_code") {
    const entry = codes.get(form.get("code") ?? "");
    codes.delete(form.get("code") ?? "");
    if (!entry || entry.expires < Date.now()) return send(res, 400, { error: "invalid_grant" });
    const student = data.students.find((s) => s.id === entry.studentId);
    const { access, refresh } = issue(student.id);
    return send(res, 200, {
      access_token: access,
      token_type: "Bearer",
      refresh_token: refresh,
      expires_in: TOKEN_SECONDS,
      user: { id: student.id, name: student.name },
    });
  }
  if (grantType === "refresh_token") {
    const m = /^mock-refresh\.(\d+)\.([0-9a-f]+)$/.exec(form.get("refresh_token") ?? "");
    if (!m || revokedGrants.has(m[2])) return send(res, 400, { error: "invalid_grant" });
    const student = data.students.find((s) => s.id === Number(m[1]));
    if (!student) return send(res, 400, { error: "invalid_grant" });
    const { access } = issue(student.id, m[2]);
    return send(res, 200, { access_token: access, token_type: "Bearer", expires_in: TOKEN_SECONDS, user: { id: student.id, name: student.name } });
  }
  return send(res, 400, { error: "unsupported_grant_type" });
}

function handleApi(req, res, url) {
  const student = studentForToken((req.headers.authorization ?? "").replace(/^Bearer /, ""));
  if (!student) return unauthorized(res);
  const path = url.pathname.replace(/\/+$/, "");
  const myCourses = data.courses.filter((c) => student.courseIds.includes(c.id));

  if (path === "/api/v1/users/self") return send(res, 200, { id: student.id, name: student.name });
  if (path === "/api/v1/courses") {
    return sendPage(req, res, url, myCourses.map(({ id, name, course_code }) => ({ id, name, course_code, workflow_state: "available" })));
  }
  const assignments = /^\/api\/v1\/courses\/(\d+)\/assignments$/.exec(path);
  if (assignments) {
    const course = myCourses.find((c) => c.id === Number(assignments[1]));
    if (!course) return send(res, 404, { errors: [{ message: "The specified resource does not exist." }] });
    return sendPage(req, res, url, course.assignments);
  }
  if (path === "/api/v1/calendar_events") {
    const contexts = url.searchParams.getAll("context_codes[]");
    const from = Date.parse(url.searchParams.get("start_date") ?? "") || -Infinity;
    const to = Date.parse(url.searchParams.get("end_date") ?? "") || Infinity;
    const rows = myCourses
      .filter((c) => contexts.includes(`course_${c.id}`))
      .flatMap((c) => c.events)
      .filter((e) => Date.parse(e.start_at) >= from && Date.parse(e.start_at) <= to);
    return sendPage(req, res, url, rows);
  }
  if (/^\/api\/v1\/courses\/\d+\/(files|modules)/.test(path)) return handleFiles(req, res, url, path, myCourses);
  return send(res, 404, { errors: [{ message: "The specified resource does not exist." }] });
}

const notFound = (res) => send(res, 404, { errors: [{ message: "The specified resource does not exist." }] });

/** A Canvas file object; a locked file has no download address. */
function fileJson(req, f) {
  const url = f.locked_for_user ? "" : `${baseOf(req)}/files/${f.id}/download?download_frd=1&verifier=${f.verifier}`;
  const { id, display_name, filename, updated_at, locked_for_user } = f;
  return { id, display_name, filename, size: f.bytes.length, "content-type": f["content-type"], updated_at, locked_for_user, url };
}

/** Files and modules of the student's courses. */
function handleFiles(req, res, url, path, myCourses) {
  const m = /^\/api\/v1\/courses\/(\d+)\/(files|modules)(?:\/(\d+))?(\/items)?$/.exec(path);
  if (!m) return notFound(res);
  const course = myCourses.find((c) => c.id === Number(m[1]));
  if (!course) return notFound(res);
  const [, , kind, sub, items] = m;
  if (kind === "files" && !items) {
    if (sub) {
      const f = courseFiles.files.find((x) => x.course === course.id && x.id === Number(sub));
      return f ? send(res, 200, fileJson(req, f)) : notFound(res);
    }
    // A hidden Files tab: Canvas answers a student like this, though the token is fine.
    if (courseFiles.hiddenFiles.has(course.id)) return send(res, 401, { status: "unauthorized", errors: [{ message: "user not authorized to perform that action" }] });
    const types = url.searchParams.getAll("content_types[]");
    const rows = courseFiles.files.filter((f) => f.course === course.id && f.inFiles && (types.length === 0 || types.includes(f["content-type"])));
    return sendPage(req, res, url, rows.map((f) => fileJson(req, f)));
  }
  if (kind === "modules") {
    const itemsOf = (mod) => mod.fileIds.map((id, i) => ({ id: mod.id * 100 + i, type: "File", content_id: id, title: courseFiles.files.find((f) => f.id === id).display_name }));
    const mods = courseFiles.modules.filter((x) => x.course === course.id);
    if (sub && items) {
      const mod = mods.find((x) => x.id === Number(sub));
      return mod ? sendPage(req, res, url, itemsOf(mod)) : notFound(res);
    }
    if (sub) return notFound(res);
    const withItems = url.searchParams.getAll("include[]").includes("items");
    return sendPage(req, res, url, mods.map((mod) => ({ id: mod.id, name: mod.name, ...(withItems && mod.inline ? { items: itemsOf(mod) } : {}) })));
  }
  return notFound(res);
}

/** /files/:id/download: with the file's verifier or a valid token, redirects to the file store. */
function handleDownload(req, res, url) {
  const id = Number(/^\/files\/(\d+)\/download$/.exec(url.pathname)[1]);
  const f = courseFiles.files.find((x) => x.id === id && !x.locked_for_user);
  if (!f) return notFound(res);
  const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  const student = studentForToken(token);
  if (url.searchParams.get("verifier") !== f.verifier && !(student && student.courseIds.includes(f.course))) return unauthorized(res);
  const sig = storeSignature(f);
  return send(res, 302, "", { Location: `${storeOf(req)}/blob/${f.id}/${encodeURIComponent(f.filename)}?sig=${sig}` });
}

const storeKey = rand();
const storeSignature = (f) => `${f.id}-${storeKey}`;

/** The file store: serves a file for a good signature, and refuses any request with a token. */
const store = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://store");
  console.log(`store ${req.method} ${url.pathname}${req.headers.authorization ? " (refused: Authorization header)" : ""}`);
  if (req.headers.authorization) return send(res, 400, { error: "Only one auth mechanism allowed" });
  const m = /^\/blob\/(\d+)\//.exec(url.pathname);
  const f = m && courseFiles.files.find((x) => x.id === Number(m[1]));
  if (!f || req.method !== "GET" || url.searchParams.get("sig") !== storeSignature(f)) return send(res, 403, { error: "AccessDenied" });
  res.writeHead(200, { "Content-Type": f["content-type"], "Content-Length": f.bytes.length });
  res.end(f.bytes);
});

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  console.log(`${req.method} ${url.pathname}`);
  try {
    if (url.pathname === "/login/oauth2/auth" && req.method === "GET") return handleAuthorize(req, res, url);
    if (url.pathname === "/login/oauth2/token" && (req.method === "POST" || req.method === "DELETE")) return await handleToken(req, res);
    if (url.pathname.startsWith("/api/v1/") && req.method === "GET") return handleApi(req, res, url);
    if (/^\/files\/\d+\/download$/.test(url.pathname) && req.method === "GET") return handleDownload(req, res, url);
    if (url.pathname === "/") return send(res, 200, "<!doctype html><title>Mock Canvas</title><p>Mock Canvas is running.</p>");
    send(res, 404, { errors: [{ message: "Not found" }] });
  } catch (err) {
    console.error(err);
    send(res, 500, { errors: [{ message: "Mock Canvas error" }] });
  }
});

store.listen(PORT + 1, "0.0.0.0");
server.listen(PORT, "0.0.0.0", () => {
  const addresses = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal)
    .map((i) => i.address);
  const address = PUBLIC_URL ?? `http://${addresses[0] ?? "localhost"}:${PORT}`;
  console.log(`Mock Canvas on ${address} (dates count from today)\n`);
  console.log("For Log in with Canvas, put these in server/.env and restart Cue's server:");
  console.log(`  CUE_CANVAS_URL=${address}`);
  console.log(`  CUE_CANVAS_CLIENT_ID=${CLIENT_ID}`);
  console.log(`  CUE_CANVAS_CLIENT_SECRET=${CLIENT_SECRET}`);
  if (address.startsWith("http:")) console.log("  CUE_ALLOW_INSECURE_CANVAS=1");
  if (!PUBLIC_URL && addresses.length > 1) {
    console.log(`This computer has several addresses (${addresses.join(", ")}). Use the one on the phone's network`);
    console.log("in CUE_CANVAS_URL: usually the Wi-Fi one, not a VPN's, Docker's or a virtual machine's.");
  }
  console.log("");
  console.log("To connect with a token instead, use the address above and one of these tokens:");
  console.log(`  ${data.students.map((s) => `${s.personalToken} (${s.name})`).join(", ")}\n`);
});
