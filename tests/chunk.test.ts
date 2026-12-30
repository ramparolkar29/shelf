import { describe, expect, it } from "vitest";
import { chunkLabel, chunkText, estimatePages, normaliseText } from "@/lib/chunk";

function filler(chars: number): string {
  return Array.from({ length: Math.ceil(chars / 10) }, (_, i) =>
    String(i % 10).padEnd(10, "x"),
  )
    .join("")
    .slice(0, chars);
}

describe("chunkText", () => {
  it("returns nothing for empty or whitespace-only input", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("   \n\n  \t ")).toEqual([]);
  });

  it("keeps a short document in one chunk starting at zero", () => {
    const chunks = chunkText("Short note about recursion.");
    expect(chunks).toHaveLength(1);
    expect(chunks[0].index).toBe(0);
    expect(chunks[0].start).toBe(0);
    expect(chunks[0].text).toBe("Short note about recursion.");
  });

  it("splits a long document into several chunks", () => {
    const chunks = chunkText(filler(10_000), { size: 1200, overlap: 200 });
    expect(chunks.length).toBeGreaterThanOrEqual(8);
  });

  it("overlaps neighbours by exactly the requested amount", () => {
    const chunks = chunkText(filler(10_000), { size: 1200, overlap: 200 });
    for (let i = 1; i < chunks.length; i++) {
      expect(chunks[i].start).toBe(chunks[i - 1].end - 200);
    }
  });

  it("never produces a chunk larger than the requested size", () => {
    const chunks = chunkText(filler(9_000), { size: 1200, overlap: 200 });
    for (const chunk of chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(1200);
    }
  });

  it("reports offsets that slice back to the chunk text", () => {
    const normalised = normaliseText(filler(5_000));
    const chunks = chunkText(filler(5_000), { size: 1200, overlap: 200 });
    for (const chunk of chunks) {
      expect(normalised.slice(chunk.start, chunk.end)).toBe(chunk.text);
    }
  });

  it("covers the whole document and indexes chunks in order", () => {
    const chunks = chunkText(filler(4_000), { size: 1200, overlap: 200 });
    expect(chunks[0].start).toBe(0);
    expect(chunks[chunks.length - 1].end).toBe(normaliseText(filler(4_000)).length);
    expect(chunks.map((c) => c.index)).toEqual(chunks.map((_, i) => i));
  });

  it("caps overlap at half the window so it cannot loop forever", () => {
    const chunks = chunkText(filler(3_000), { size: 1000, overlap: 999 });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.length).toBeLessThan(10);
  });

  it("normalises carriage returns and runs of blank lines before splitting", () => {
    const chunks = chunkText("a\r\n\r\n\r\n\r\nb");
    expect(chunks[0].text).toBe("a\n\nb");
  });
});

describe("normaliseText", () => {
  it("strips control characters and non-breaking spaces", () => {
    expect(normaliseText("hello\u0000world\u00a0!")).toBe("helloworld !");
  });

  it("collapses spaces but keeps a single paragraph break", () => {
    expect(normaliseText("one   two\n\n\n\nthree")).toBe("one two\n\nthree");
  });
});

describe("estimatePages", () => {
  it("never reports zero pages", () => {
    expect(estimatePages(0)).toBe(1);
    expect(estimatePages(120)).toBe(1);
  });

  it("scales with length", () => {
    expect(estimatePages(9000)).toBe(3);
  });
});

describe("chunkLabel", () => {
  it("uses the first line", () => {
    expect(chunkLabel("Chapter 3: Trees\nmore text")).toBe("Chapter 3: Trees");
  });

  it("trims long labels with an ellipsis", () => {
    const label = chunkLabel(`x`.repeat(300));
    expect(label.length).toBeLessThanOrEqual(91);
    expect(label.endsWith("…")).toBe(true);
  });
});
