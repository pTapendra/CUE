#!/usr/bin/env node
// A small fake Canvas for developing and testing Cue without installing the
// real Canvas (which needs Docker and about 60 GB). No dependencies: Node 22+
// and the Ruby that ships with macOS (only to read the seed YAML).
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

import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.MOCK_CANVAS_PORT ?? 4000);
const CLIENT_ID = process.env.MOCK_CANVAS_CLIENT_ID ?? "cue-mock";
const CLIENT_SECRET = process.env.MOCK_CANVAS_CLIENT_SECRET ?? "cue-mock-secret";
const TOKEN_SECONDS = Number(process.env.MOCK_CANVAS_TOKEN_SECONDS ?? 3600);
const OOB = "urn:ietf:wg:oauth:2.0:oob";
const SEED_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "seed", "local-canvas-seed.yml");

// --- demo data ---------------------------------------------------------------

function readSeed(file) {
  try {
    const json = execFileSync("ruby", ["-ryaml", "-rjson", "-e", "print JSON.generate(YAML.load_file(ARGV[0]))", file], {
      encoding: "utf8",
    });
    return JSON.parse(json);
  } catch (err) {
    console.error(`Could not read ${file} (needs ruby, which macOS includes): ${err.message}`);
    process.exit(1);
  }
}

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
    // Personal access token for "connect with a token": the first name in lowercase.
    personalToken: s.name.split(" ")[0].toLowerCase(),
    courseIds: courses.filter((c) => s.courses.includes(c.course_code)).map((c) => c.id),
  }));
  return { courses, students };
}

const data = buildData(readSeed(SEED_FILE), new Date());

// --- course files ------------------------------------------------------------
// Software Engineering: one file in Files and a module, one only in a module,
// one locked, and a PowerPoint file in Files. Database Systems hides its Files tab; its slides are in a module.
// Applied Statistics has no files.

/** A small valid PDF, one page per string, so Cue reads real text. */
function makePdf(pages) {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const kids = [];
  for (const text of pages) {
    const lines = text.match(/.{1,80}(\s|$)/g).map((l) => l.trim().replace(/[\\()]/g, (c) => `\\${c}`));
    const stream = `BT /F1 12 Tf 60 740 Td\n${lines.map((l, i) => `${i ? "0 -16 Td " : ""}(${l}) Tj`).join("\n")}\nET`;
    objects.push(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objects.length} 0 R >>`);
    kids.push(objects.length);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const at = Buffer.byteLength(out, "latin1");
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

/** CRC-32, for the zip below. */
function crc32(bytes) {
  let c = -1;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ -1) >>> 0;
}

/** A zip of uncompressed files ({ name: string }), enough for a PowerPoint file. */
function makeZip(files) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameBytes = Buffer.from(name, "utf8");
    const data = Buffer.from(text, "utf8");
    const crc = crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(nameBytes.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE(offset, 42);
    local.push(header, nameBytes, data);
    central.push(entry, nameBytes);
    offset += header.length + nameBytes.length + data.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, dir, end]);
}

/** A small valid PowerPoint file, one slide per list of paragraphs. */
function makePptx(slides) {
  const ns = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const files = {
    "[Content_Types].xml": '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
  };
  const rels = [];
  const ids = [];
  slides.forEach((paragraphs, i) => {
    const body = paragraphs.map((p) => `<a:p><a:r><a:t>${esc(p)}</a:t></a:r></a:p>`).join("");
    files[`ppt/slides/slide${i + 1}.xml`] = `<?xml version="1.0"?><p:sld ${ns}><p:cSld><p:spTree><p:sp><p:txBody><a:bodyPr/>${body}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`;
    rels.push(`<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`);
    ids.push(`<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`);
  });
  files["ppt/presentation.xml"] = `<?xml version="1.0"?><p:presentation ${ns}><p:sldIdLst>${ids.join("")}</p:sldIdLst></p:presentation>`;
  files["ppt/_rels/presentation.xml.rels"] = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`;
  return makeZip(files);
}

const PPTX_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

const SLIDES = {
  "Week 1 - Introduction.pdf": [
    "Software engineering is the disciplined way of building software that works, can be changed and is delivered on time. A process gives the team a shared order of work: requirements, design, construction, testing and maintenance.",
    "Requirements say what the system must do. A functional requirement describes a behaviour, such as letting a student see their exams. A non-functional requirement describes a quality, such as answering within two seconds.",
  ],
  "Week 3 - Design patterns.pdf": [
    "A design pattern is a named, reusable solution to a problem that keeps coming up in design. Patterns give a team words for designs: saying Observer is quicker than explaining the whole idea.",
    "The Observer pattern lets a subject notify a list of observers when its state changes, without knowing their classes. The Strategy pattern puts each algorithm in its own class behind one interface, so the algorithm can be swapped at run time.",
    "The Adapter pattern converts the interface of a class into the interface its clients expect, so classes that could not work together can. It is often used to wrap a library or an outside service.",
  ],
  "Final review.pdf": ["The final exam covers every week."],
  "Week 5 - Testing.pptx": [
    ["Testing", "A unit test checks one small part of a program on its own, with its inputs fixed and its result compared to what is expected."],
    ["Test doubles", "A mock or a fake stands in for an outside service, such as Canvas, so tests run quickly and the same way every time."],
    ["Integration tests", "An integration test runs several parts together, such as the server and its database, to check they work as a whole."],
  ],
  "Normalization.pdf": [
    "Normalization organises a relational database to reduce repeated data. First normal form requires each column to hold a single value and each row to be unique.",
    "Second normal form removes partial dependencies on a composite key. Third normal form removes transitive dependencies, so every non-key column depends only on the key.",
  ],
};

/** Days before `start`, as Canvas's updated_at. */
const daysAgo = (start, days) => new Date(start.getTime() - days * 86400000).toISOString();

function buildFiles(start) {
  const file = (course, n, name, fields) => ({
    id: course * 100 + n,
    course,
    display_name: name,
    filename: name.replace(/\s+/g, "_"),
    "content-type": name.endsWith(".pptx") ? PPTX_TYPE : "application/pdf",
    updated_at: daysAgo(start, fields.daysAgo),
    locked_for_user: fields.locked === true,
    inFiles: fields.inFiles !== false,
    bytes: name.endsWith(".pptx") ? makePptx(SLIDES[name]) : makePdf(SLIDES[name]),
    verifier: rand(),
  });
  const files = [
    file(101, 1, "Week 1 - Introduction.pdf", { daysAgo: 30 }),
    file(101, 2, "Week 3 - Design patterns.pdf", { daysAgo: 14, inFiles: false }),
    file(101, 3, "Final review.pdf", { daysAgo: 2, locked: true }),
    file(101, 4, "Week 5 - Testing.pptx", { daysAgo: 7 }),
    file(102, 1, "Normalization.pdf", { daysAgo: 10, inFiles: false }),
  ];
  // Week 3 comes without its items, as Canvas does for big modules: Cue reads them separately.
  const modules = [
    { id: 1, course: 101, name: "Week 1", fileIds: [10101], inline: true },
    { id: 3, course: 101, name: "Week 3", fileIds: [10102, 10103], inline: false },
    { id: 21, course: 102, name: "Unit 1", fileIds: [10201], inline: true },
  ];
  return { files, modules, hiddenFiles: new Set([102]) };
}

// --- tokens ------------------------------------------------------------------
// Tokens carry the student ID, so they keep working if this restarts; expiry
// and revocation are remembered only while it runs.

const rand = () => randomBytes(12).toString("hex");
const STARTED = new Date();
const courseFiles = buildFiles(STARTED);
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
    const next = new URL(url.pathname + url.search, `http://${req.headers.host}`);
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
  const url = f.locked_for_user ? "" : `http://${req.headers.host}/files/${f.id}/download?download_frd=1&verifier=${f.verifier}`;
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
  const host = (req.headers.host ?? "localhost").replace(/:\d+$/, "");
  const sig = storeSignature(f);
  return send(res, 302, "", { Location: `http://${host}:${PORT + 1}/blob/${f.id}/${encodeURIComponent(f.filename)}?sig=${sig}` });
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
  const address = addresses[0] ?? "localhost";
  console.log(`Mock Canvas on http://${address}:${PORT} (dates count from today)\n`);
  console.log("For Log in with Canvas, put these in server/.env and restart Cue's server:");
  console.log(`  CUE_CANVAS_URL=http://${address}:${PORT}`);
  console.log(`  CUE_CANVAS_CLIENT_ID=${CLIENT_ID}`);
  console.log(`  CUE_CANVAS_CLIENT_SECRET=${CLIENT_SECRET}`);
  console.log("  CUE_ALLOW_INSECURE_CANVAS=1\n");
  console.log("To connect with a token instead, use the address above and a student's first name as the token:");
  console.log(`  ${data.students.map((s) => `${s.personalToken} (${s.name})`).join(", ")}\n`);
});
