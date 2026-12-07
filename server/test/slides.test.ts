import { describe, expect, it } from "vitest";
import { readSlides, readWithinLimits, SLIDE_LIMITS, slideKind, tidy, UnreadableFileError, type SlideReader } from "../src/materials/slides.js";
import { makePdf } from "./pdfFixture.js";
import { makePptx } from "./pptxFixture.js";
import { zipSync } from "fflate";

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

  it("reads a PowerPoint file's text slide by slide, in the presentation's order, skipping speaker notes", async () => {
    const pptx = makePptx(
      [
        [["Observer ", "pattern"], ["The subject  notifies\nits listeners"]],
        [],
        [["Strategy & Adapter <one interface>"]],
      ],
      { notes: "Speaker notes are not read" },
    );
    expect(await readSlides(pptx, SLIDE_LIMITS)).toEqual({
      text: "Observer pattern\nThe subject notifies\nits listeners\n\nStrategy & Adapter <one interface>",
      pages: 3,
      cut: false,
    });
  });

  it("gives no text for a PowerPoint file of pictures only", async () => {
    expect(await readSlides(makePptx([[], []]), SLIDE_LIMITS)).toEqual({ text: "", pages: 2, cut: false });
  });

  it("refuses a damaged zip, a zip that isn't a presentation, and old .ppt files", async () => {
    await unreadable(readSlides(Buffer.from("PK\u0003\u0004rest of a zip"), SLIDE_LIMITS));
    const whole = makePptx([[["Some text"]]]);
    await unreadable(readSlides(whole.subarray(0, whole.length / 2), SLIDE_LIMITS));
    await unreadable(readSlides(makePptx([[["Some text"]]], { withoutPresentation: true }), SLIDE_LIMITS));
    await unreadable(readSlides(Buffer.from(zipSync({ "notes.txt": new TextEncoder().encode("hello") })), SLIDE_LIMITS));
    await unreadable(readSlides(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), SLIDE_LIMITS));
  });

  it("refuses a PowerPoint file with more slides than the limit, and cuts long text like a PDF", async () => {
    const many = makePptx(Array.from({ length: 4 }, (_, i) => [[`Slide ${i}`]]));
    await unreadable(readSlides(many, { ...SLIDE_LIMITS, maxPages: 3 }));
    const long = await readSlides(makePptx([[["word ".repeat(100)]], [["more text here"]]]), { ...SLIDE_LIMITS, maxChars: 50 });
    expect(long.cut).toBe(true);
    expect(long.text.length).toBeLessThanOrEqual(50);
  });

  it("refuses a PowerPoint file that unpacks to far more than its size (a zip bomb)", async () => {
    const huge = new Uint8Array(70 * 1024 * 1024).fill(32);
    const bomb = Buffer.from(zipSync({ "ppt/presentation.xml": new TextEncoder().encode("<p:presentation/>"), "ppt/slides/slide1.xml": huge }, { level: 9 }));
    expect(bomb.length).toBeLessThan(1024 * 1024);
    await unreadable(readSlides(bomb, SLIDE_LIMITS));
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
