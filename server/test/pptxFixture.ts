import { strToU8, zipSync } from "fflate";

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const SLIDE_TYPE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide";

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** One slide's XML: each paragraph is a list of runs; "\n" inside a run becomes a line break. */
function slideXml(paragraphs: string[][]): string {
  const body = paragraphs
    .map((runs) => `<a:p>${runs.map((r) => r.split("\n").map((t) => `<a:r><a:rPr lang="en-US"/><a:t>${escape(t)}</a:t></a:r>`).join("<a:br/>")).join("")}</a:p>`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld ${NS}><p:cSld><p:spTree><p:sp><p:txBody><a:bodyPr/>${body}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`;
}

/**
 * Builds a small, valid PowerPoint file in memory for tests. Each slide is a list of paragraphs, each a list
 * of text runs. The slide parts are numbered in reverse of the presentation's order, so a reader that
 * follows file names instead of the presentation gets them wrong. `notes` adds speaker notes, which Cue skips.
 */
export function makePptx(slides: string[][][], opts: { notes?: string; withoutPresentation?: boolean } = {}): Buffer {
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
    "_rels/.rels": strToU8('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>'),
  };
  const rels: string[] = [];
  const ids: string[] = [];
  slides.forEach((paragraphs, i) => {
    const file = slides.length - i; // reverse numbering
    files[`ppt/slides/slide${file}.xml`] = strToU8(slideXml(paragraphs));
    rels.push(`<Relationship Id="rId${i + 10}" Type="${SLIDE_TYPE}" Target="slides/slide${file}.xml"/>`);
    ids.push(`<p:sldId id="${256 + i}" r:id="rId${i + 10}"/>`);
  });
  if (opts.notes) files["ppt/notesSlides/notesSlide1.xml"] = strToU8(slideXml([[opts.notes]]));
  if (!opts.withoutPresentation) {
    files["ppt/presentation.xml"] = strToU8(`<?xml version="1.0"?><p:presentation ${NS}><p:sldIdLst>${ids.join("")}</p:sldIdLst></p:presentation>`);
    files["ppt/_rels/presentation.xml.rels"] = strToU8(
      `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`,
    );
  }
  return Buffer.from(zipSync(files));
}
