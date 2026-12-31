import { describe, expect, it } from "vitest";
import { accepts, assertReadable, kindOf } from "@/lib/parse";

describe("accepts", () => {
  it.each(["notes.pdf", "Notes.PDF", "chapter.txt", "readme.md", "essay.docx", "deck.pptx"])(
    "allows %s",
    (name) => {
      expect(accepts(name, "")).toBe(true);
    },
  );

  it.each(["setup.exe", "photo.png", "archive.zip", "notes", "sheet.csv", "lecture.ppt"])(
    "rejects %s",
    (name) => {
      expect(accepts(name, "")).toBe(false);
    },
  );

  it("matches the declared mime for each supported kind", () => {
    expect(accepts("a.pdf", "application/pdf")).toBe(true);
    expect(accepts("a.txt", "text/plain")).toBe(true);
    expect(accepts("a.md", "text/markdown")).toBe(true);
    expect(accepts("a.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe(true);
    expect(accepts("a.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation")).toBe(true);
  });

  it("rejects a pdf extension carrying a different mime", () => {
    expect(accepts("invoice.pdf", "application/x-msdownload")).toBe(false);
  });

  it("rejects an image mime on a pdf name", () => {
    expect(accepts("scan.pdf", "image/png")).toBe(false);
  });

  it("trusts the extension when the mime is the generic default", () => {
    expect(accepts("notes.pdf", "application/octet-stream")).toBe(true);
  });
});

describe("kindOf", () => {
  it("maps extensions to parser kinds", () => {
    expect(kindOf("a.pdf")).toBe("pdf");
    expect(kindOf("a.markdown")).toBe("text");
    expect(kindOf("a.docx")).toBe("docx");
    expect(kindOf("a.pptx")).toBe("pptx");
    expect(kindOf("a.ppt")).toBeNull();
    expect(kindOf("a.xlsx")).toBeNull();
  });
});

describe("assertReadable", () => {
  it("rejects a scanned pdf that produced almost nothing", () => {
    expect(() => assertReadable("page one image only")).toThrowError(/No readable text/);
  });

  it("accepts a real document and returns the normalised text", () => {
    const text = "x".repeat(400);
    expect(assertReadable(text)).toBe(text);
  });
});
