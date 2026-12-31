import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { extractPptxText } from "@/lib/pptx";

const slideXml = (paragraphs: string) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
  `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
  `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
  `<p:cSld><p:spTree><p:sp><p:txBody>${paragraphs}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`;

const para = (text: string) => `<a:p><a:r><a:t>${text}</a:t></a:r></a:p>`;

// Real decks reference slides relative to ppt/ ("slides/slide1.xml"), and the
// id list here deliberately points at slide2 before slide1 to catch any
// implementation that sorts by filename instead of presentation order.
const relsXml =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>` +
  `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>` +
  `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>` +
  `</Relationships>`;

const presentationXml =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<p:presentation xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
  `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
  `<p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId3"/></p:sldIdLst>` +
  `</p:presentation>`;

function deck(one: string, two: string): Uint8Array {
  return zipSync({
    "ppt/presentation.xml": strToU8(presentationXml),
    "ppt/_rels/presentation.xml.rels": strToU8(relsXml),
    "ppt/slides/slide1.xml": strToU8(slideXml(one)),
    "ppt/slides/slide2.xml": strToU8(slideXml(two)),
  });
}

describe("extractPptxText", () => {
  it("orders slides by sldIdLst through the rels file, not by filename", () => {
    const { slides, slideCount } = extractPptxText(
      deck(
        para("Slide one title") + para("Bullet A"),
        para("Slide two title") + para("Only point"),
      ),
    );
    expect(slides).toEqual(["Slide two title\nOnly point", "Slide one title\nBullet A"]);
    expect(slideCount).toBe(2);
  });

  it("unescapes xml entities and collapses whitespace inside runs", () => {
    const { slides } = extractPptxText(
      deck(para("Costs &amp; profit &lt;10&#37;") + para("deep   space"), ""),
    );
    expect(slides).toEqual(["Costs & profit <10%\ndeep space"]);
  });

  it("skips empty paragraphs and empty slides but counts them in slideCount", () => {
    const empties = `<a:p><a:pPr/></a:p><a:p><a:endParaRPr/></a:p>`;
    const { slides, slideCount } = extractPptxText(deck(para("keep"), empties));
    expect(slides).toEqual(["keep"]);
    expect(slideCount).toBe(2);
  });

  it("falls back to numeric filename order without the ordering files", () => {
    const zip = zipSync({
      "ppt/slides/slide2.xml": strToU8(slideXml(para("two"))),
      "ppt/slides/slide1.xml": strToU8(slideXml(para("one"))),
    });
    expect(extractPptxText(zip).slides).toEqual(["one", "two"]);
  });
});
