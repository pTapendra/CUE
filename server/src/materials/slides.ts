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
  throw new UnreadableFileError(kind === "pptx" ? "PowerPoint files are not read yet" : "not a PDF or PowerPoint file");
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
