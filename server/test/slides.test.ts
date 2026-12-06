import { describe, expect, it } from "vitest";
import { readSlides, readWithinLimits, SLIDE_LIMITS, slideKind, tidy, UnreadableFileError, type SlideReader } from "../src/materials/slides.js";
import { makePdf } from "./pdfFixture.js";

const unreadable = (p: Promise<unknown>) => expect(p).rejects.toBeInstanceOf(UnreadableFileError);

describe("reading slide text", () => {
  it("reads a PDF's text page by page, tidied, pages separated by a blank line", async () => {
    const pdf = makePdf(["Observer   pattern\nThe subject notifies   its listeners", "Strategy (one interface)"]);
    expect(await readSlides(pdf, SLIDE_LIMITS)).toEqual({
      text: "Observer pattern\nThe subject notifies its listeners\n\nStrategy (one interface)",
      pages: 2,
      cut: false,
    });
  });

  it("gives no text for a PDF of blank pages, like scanned slides", async () => {
    expect(await readSlides(makePdf(["", "", ""]), SLIDE_LIMITS)).toEqual({ text: "", pages: 3, cut: false });
  });

  it("refuses files that aren't a readable PDF", async () => {
    await unreadable(readSlides(Buffer.from("%PDF-1.4\nthis is not really a PDF"), SLIDE_LIMITS));
    await unreadable(readSlides(Buffer.from([]), SLIDE_LIMITS));
    await unreadable(readSlides(Buffer.from("Just some notes in a text file"), SLIDE_LIMITS));
    await unreadable(readSlides(Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]), SLIDE_LIMITS)); // a PNG
    // A PDF cut off halfway through.
    const whole = makePdf(["Some text"]);
    await unreadable(readSlides(whole.subarray(0, whole.length / 2), SLIDE_LIMITS));
  });

  it("refuses a PDF locked with a password", async () => {
    await unreadable(readSlides(makePdf(["Secret"], { encrypt: true }), SLIDE_LIMITS));
  });

  it("refuses PowerPoint files for now and old .ppt files", async () => {
    await unreadable(readSlides(Buffer.from("PK\u0003\u0004rest of a zip"), SLIDE_LIMITS));
    await unreadable(readSlides(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), SLIDE_LIMITS));
  });

  it("refuses a file with more pages than the limit before reading any text", async () => {
    const pdf = makePdf(Array.from({ length: 501 }, (_, i) => `Page ${i + 1}`));
    const started = Date.now();
    await unreadable(readSlides(pdf, SLIDE_LIMITS));
    expect(Date.now() - started).toBeLessThan(5_000);
    expect((await readSlides(makePdf(["a", "b", "c"]), { ...SLIDE_LIMITS, maxPages: 3 })).pages).toBe(3);
  });

  it("refuses a read that takes longer than the time limit", async () => {
    const slow: SlideReader = () => new Promise((resolve) => setTimeout(() => resolve({ text: "late", pages: 1, cut: false }), 500));
    await unreadable(readWithinLimits(slow, Buffer.from("%PDF-"), { ...SLIDE_LIMITS, maxMs: 20 }));
    const quick: SlideReader = async () => ({ text: "fast", pages: 1, cut: false });
    expect((await readWithinLimits(quick, Buffer.from("%PDF-"), SLIDE_LIMITS)).text).toBe("fast");
  });

  it("turns a reader's own failure into an unreadable file", async () => {
    const broken: SlideReader = async () => {
      throw new Error("boom");
    };
    await unreadable(readWithinLimits(broken, Buffer.from("%PDF-"), SLIDE_LIMITS));
  });

  it("cuts text longer than the limit and says so", async () => {
    const read = await readSlides(makePdf(["A".repeat(60), "B".repeat(60)]), { ...SLIDE_LIMITS, maxChars: 80 });
    expect(read.cut).toBe(true);
    expect(read.text.length).toBeLessThanOrEqual(80);
    expect(read.text.startsWith("A".repeat(60))).toBe(true);
  });

  it("judges a file by its content, not its name", () => {
    expect(slideKind(makePdf(["x"]))).toBe("pdf");
    expect(slideKind(Buffer.from("PK\u0003\u0004"))).toBe("pptx");
    expect(slideKind(Buffer.from("hello"))).toBeNull();
    expect(tidy("  a \t b \n\n\n c d  ")).toBe("a b\nc d");
  });
});
