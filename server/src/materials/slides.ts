import { unzipSync } from "fflate";
import { getDocumentProxy } from "unpdf";

/** A file Cue can't read: not a PDF or PowerPoint file, damaged, locked with a password, or too big to read. */
export class UnreadableFileError extends Error {
  constructor(detail: string) {
    super(`Cue can't read this file. Use a PDF or PowerPoint (.pptx) file.`);
    this.name = "UnreadableFileError";
    this.cause = detail;
  }
}

export interface SlideLimits {
  /** More pages (or slides) than this: refused before any text is read. */
  maxPages: number;
  /** Reading the text may take this long; longer is refused. */
  maxMs: number;
  /** Text beyond this many characters is cut. */
  maxChars: number;
}

export const SLIDE_LIMITS: SlideLimits = { maxPages: 500, maxMs: 20_000, maxChars: 300_000 };

/** The largest slide file the server accepts, in bytes. */
export const MAX_SLIDE_BYTES = 25 * 1024 * 1024;

export interface SlideText {
  text: string;
  pages: number;
  cut: boolean;
}

/** Reads a slide file's text; throws `UnreadableFileError` for anything it can't read within the limits. */
export type SlideReader = (bytes: Uint8Array, limits: SlideLimits) => Promise<SlideText>;

export type SlideKind = "pdf" | "pptx";

/** What a file is, judged by its content, never by its name or MIME type. */
export function slideKind(bytes: Uint8Array): SlideKind | null {
  if (startsWith(bytes, "%PDF-")) return "pdf";
  // A PPTX is a zip; whether it holds a presentation is checked when it is read.
  if (startsWith(bytes, "PK\u0003\u0004")) return "pptx";
  return null;
}

/** The text of a PDF or PPTX file, page by page, tidied, cut at `limits.maxChars`. */
export const readSlides: SlideReader = async (bytes, limits) => {
  const kind = slideKind(bytes);
  if (kind === "pdf") return readPdf(bytes, limits);
  if (kind === "pptx") return readPptx(bytes, limits);
  throw new UnreadableFileError("not a PDF or PowerPoint file");
};

/**
 * Runs `reader` with the time limit. The reader also checks the deadline between pages; this catches a
 * reader stuck inside one step.
 */
export async function readWithinLimits(reader: SlideReader, bytes: Uint8Array, limits: SlideLimits): Promise<SlideText> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new UnreadableFileError("took too long to read")), limits.maxMs);
  });
  try {
    return await Promise.race([reader(bytes, limits), late]);
  } catch (err) {
    if (err instanceof UnreadableFileError) throw err;
    throw new UnreadableFileError(err instanceof Error ? err.message : String(err));
  } finally {
    clearTimeout(timer);
  }
}

async function readPdf(bytes: Uint8Array, limits: SlideLimits): Promise<SlideText> {
  const deadline = Date.now() + limits.maxMs;
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    // pdf.js may keep the array it is given, so it gets a copy.
    pdf = await getDocumentProxy(new Uint8Array(bytes), { stopAtErrors: true });
  } catch (err) {
    // Damaged files and files that need a password both end here.
    throw new UnreadableFileError(err instanceof Error ? err.name : "unreadable PDF");
  }
  try {
    const pages = pdf.numPages;
    if (pages > limits.maxPages) throw new UnreadableFileError(`${pages} pages`);
    const texts: string[] = [];
    let length = 0;
    for (let n = 1; n <= pages && length <= limits.maxChars; n++) {
      if (Date.now() > deadline) throw new UnreadableFileError("took too long to read");
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const raw = content.items.map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : "") : "")).join("");
      const text = tidy(raw);
      if (text) {
        texts.push(text);
        length += text.length + 2;
      }
      page.cleanup();
    }
    return cut(texts.join("\n\n"), pages, limits.maxChars);
  } catch (err) {
    if (err instanceof UnreadableFileError) throw err;
    throw new UnreadableFileError(err instanceof Error ? err.message : "unreadable PDF");
  } finally {
    // Frees pdf.js's memory for this file (the destroy method lives on the document's loading task).
    await pdf.loadingTask.destroy().catch(() => {});
  }
}

/** The most XML a PowerPoint file may unpack to, across the parts Cue reads; more is refused (a zip bomb). */
const MAX_PPTX_XML_BYTES = 64 * 1024 * 1024;
const PRESENTATION = "ppt/presentation.xml";
const PRESENTATION_RELS = "ppt/_rels/presentation.xml.rels";
const SLIDE_PART = /^ppt\/slides\/slide\d+\.xml$/;

/**
 * A PowerPoint (.pptx) file's text, slide by slide in the presentation's order, from its `<a:t>` elements.
 * Only the presentation and its slides are unpacked; speaker notes, pictures and the rest are skipped.
 */
async function readPptx(bytes: Uint8Array, limits: SlideLimits): Promise<SlideText> {
  const deadline = Date.now() + limits.maxMs;
  let unpacked = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        const wanted = f.name === PRESENTATION || f.name === PRESENTATION_RELS || SLIDE_PART.test(f.name);
        if (wanted) unpacked += f.originalSize;
        if (unpacked > MAX_PPTX_XML_BYTES) throw new UnreadableFileError("unpacks too large");
        return wanted;
      },
    });
  } catch (err) {
    if (err instanceof UnreadableFileError) throw err;
    throw new UnreadableFileError("damaged zip");
  }
  const xml = (name: string) => (files[name] ? new TextDecoder().decode(files[name]) : null);
  const presentation = xml(PRESENTATION);
  if (presentation === null) throw new UnreadableFileError("a zip without a presentation");

  const order = slideOrder(presentation, xml(PRESENTATION_RELS) ?? "");
  if (order.length > limits.maxPages) throw new UnreadableFileError(`${order.length} slides`);
  const texts: string[] = [];
  let length = 0;
  for (const part of order) {
    if (length > limits.maxChars) break;
    if (Date.now() > deadline) throw new UnreadableFileError("took too long to read");
    const slide = xml(part);
    if (slide === null) continue;
    const text = tidy(slideText(slide));
    if (text) {
      texts.push(text);
      length += text.length + 2;
    }
  }
  return cut(texts.join("\n\n"), order.length, limits.maxChars);
}

/** The slides' parts in the presentation's order: `<p:sldId r:id>` entries looked up in its relationships. */
export function slideOrder(presentation: string, rels: string): string[] {
  const targets = new Map<string, string>();
  for (const rel of rels.match(/<Relationship\b[^>]*>/g) ?? []) {
    const id = attribute(rel, "Id");
    const target = attribute(rel, "Target");
    if (id && target && /\/slide$/.test(attribute(rel, "Type") ?? "")) targets.set(id, partPath(target));
  }
  const order: string[] = [];
  for (const entry of presentation.match(/<p:sldId\b[^>]*>/g) ?? []) {
    const part = targets.get(attribute(entry, "r:id") ?? "");
    if (part && SLIDE_PART.test(part) && !order.includes(part)) order.push(part);
  }
  return order;
}

/** A slide's text: each paragraph (`<a:p>`) on its own line, its runs (`<a:t>`) joined, `<a:br/>` a line break. */
export function slideText(xml: string): string {
  const paragraphs = xml.match(/<a:p\b[^>]*>[\s\S]*?<\/a:p>/g) ?? [];
  return paragraphs
    .map((p) =>
      (p.match(/<a:t\b[^>]*>[\s\S]*?<\/a:t>|<a:br\b[^>]*\/>/g) ?? [])
        .map((run) => (run.startsWith("<a:br") ? "\n" : decodeXml(run.replace(/^<a:t\b[^>]*>|<\/a:t>$/g, ""))))
        .join(""),
    )
    .join("\n");
}

/** A relationship target as a path in the zip: relative to `ppt/`, or absolute from the root. */
function partPath(target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = ["ppt"];
  for (const piece of target.split("/")) {
    if (piece === "..") parts.pop();
    else if (piece !== "." && piece !== "") parts.push(piece);
  }
  return parts.join("/");
}

function attribute(tag: string, name: string): string | null {
  const m = new RegExp(`\\s${name.replace(":", "\\:")}="([^"]*)"`).exec(tag);
  return m ? decodeXml(m[1]!) : null;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (_, e: string) => {
    if (e[0] !== "#") return ENTITIES[e]!;
    const code = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}

/** One page's text: spaces collapsed within lines, blank lines dropped. */
export function tidy(raw: string): string {
  return raw
    .split(/\r?\n/)
    .map((line) => line.replace(/[\s ]+/g, " ").trim())
    .filter((line) => line.length > 0)
    .join("\n");
}

function cut(text: string, pages: number, maxChars: number): SlideText {
  if (text.length <= maxChars) return { text, pages, cut: false };
  return { text: text.slice(0, maxChars).trimEnd(), pages, cut: true };
}

function startsWith(bytes: Uint8Array, prefix: string): boolean {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) if (bytes[i] !== prefix.charCodeAt(i)) return false;
  return true;
}
