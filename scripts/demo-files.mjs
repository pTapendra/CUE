// The demo slide files, made from the text in seed/local-canvas-seed.yml, for
// the mock Canvas (scripts/mock-canvas.mjs) and the local Canvas seed
// (scripts/local-canvas-seed.sh). Node 22+ reads the YAML with the yaml package
// from server/node_modules (after npm ci in server), on macOS, Windows or Linux;
// without it, with Ruby (which macOS includes).
//
//   node scripts/demo-files.mjs [seed.yml]
//
// prints a marker line and then every file as JSON ({ "files": { "<course
// code>/<file name>": "<base64>" } }), which local-canvas-seed.sh appends to
// the YAML it sends to Canvas.

import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const SEED_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "seed", "local-canvas-seed.yml");
export const PPTX_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
/** Separates the YAML from the files on the seed's stdin. */
export const FILES_MARKER = "--- # cue-seed-files";

/** The seed YAML as plain objects. Exits if it can't be read. */
export function readSeed(file) {
  const yaml = serverYaml();
  try {
    if (yaml) return yaml.parse(readFileSync(file, "utf8"));
    const json = execFileSync("ruby", ["-ryaml", "-rjson", "-e", "print JSON.generate(YAML.load_file(ARGV[0]))", file], {
      encoding: "utf8",
    });
    return JSON.parse(json);
  } catch (err) {
    console.error(`Could not read ${file}: ${err.message}`);
    if (!yaml) console.error("Run npm ci in the server folder first: it installs the yaml package this needs.");
    process.exit(1);
  }
}

/** The yaml package installed in server/node_modules, or null before npm ci there. */
function serverYaml() {
  try {
    return createRequire(join(dirname(fileURLToPath(import.meta.url)), "..", "server", "package.json"))("yaml");
  } catch {
    return null;
  }
}

/** A small valid PDF, one page per string, so Cue reads real text. */
export function makePdf(pages) {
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
export function makePptx(slides) {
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

/** A seed file's content type. */
export const fileType = (name) => (name.endsWith(".pptx") ? PPTX_TYPE : "application/pdf");

/** A seed file's bytes: a PowerPoint file from slides, a PDF from pages. */
export const fileBytes = (file) => (file.slides ? makePptx(file.slides) : makePdf(file.pages));

/** Every course's files, keyed "<course code>/<file name>", as base64. */
export function encodedFiles(seed) {
  const files = {};
  for (const course of seed.courses) {
    for (const file of course.files ?? []) files[`${course.code}/${file.name}`] = fileBytes(file).toString("base64");
  }
  return files;
}

const runDirectly = process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (runDirectly) {
  const seed = readSeed(process.argv[2] ?? SEED_FILE);
  process.stdout.write(`${FILES_MARKER}\n${JSON.stringify({ files: encodedFiles(seed) })}\n`);
}
