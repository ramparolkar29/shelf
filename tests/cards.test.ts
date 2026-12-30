import { describe, expect, it } from "vitest";
import {
  CARD_WIDTH,
  GAP_X,
  PER_ROW,
  cameraDepth,
  cardFace,
  layoutCards,
  wrapLines,
} from "@/lib/three/cards";

describe("layoutCards", () => {
  it("places nothing for zero or nonsense counts", () => {
    expect(layoutCards(0)).toEqual([]);
    expect(layoutCards(-3)).toEqual([]);
    expect(layoutCards(Number.NaN)).toEqual([]);
  });

  it("centres a single card on the origin", () => {
    expect(layoutCards(1)).toEqual([{ x: 0, y: 0, z: 0 }]);
  });

  it("gives every card a distinct position", () => {
    const seen = new Set(layoutCards(17).map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`));
    expect(seen.size).toBe(17);
  });

  it("never lets two cards in a row overlap", () => {
    const positions = layoutCards(10);
    for (const row of [positions.slice(0, 5), positions.slice(5)]) {
      const xs = row.map((p) => p.x).sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i += 1) {
        expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(CARD_WIDTH + GAP_X - 1e-9);
      }
    }
  });

  it("breaks into rows of five", () => {
    const positions = layoutCards(6);
    expect(positions[0].y).toBeGreaterThan(positions[PER_ROW].y);
    expect(positions[PER_ROW].x).toBeCloseTo(0, 6);
  });

  it("centres each row and the whole block vertically", () => {
    const positions = layoutCards(8);
    const firstRow = positions.slice(0, 5);
    const secondRow = positions.slice(5);
    const mean = (rows: { x: number; y: number }[], key: "x" | "y") =>
      rows.reduce((sum, p) => sum + p[key], 0) / rows.length;

    expect(mean(firstRow, "x")).toBeCloseTo(0, 6);
    expect(mean(secondRow, "x")).toBeCloseTo(0, 6);
    expect(mean(firstRow, "y")).toBeCloseTo(-mean(secondRow, "y"), 6);
    expect(mean(firstRow, "y")).toBeGreaterThan(mean(secondRow, "y"));
  });

  it("keeps rows centred when the last row is partial", () => {
    const positions = layoutCards(7);
    const last = positions.slice(5);
    expect(last).toHaveLength(2);
    expect(last[0].x).toBeCloseTo(-(CARD_WIDTH + GAP_X) / 2, 6);
    expect(last[1].x).toBeCloseTo((CARD_WIDTH + GAP_X) / 2, 6);
  });
});

describe("cameraDepth", () => {
  it("keeps an empty shelf close", () => {
    expect(cameraDepth(0)).toBe(5);
  });

  it("backs further away as the shelf widens", () => {
    expect(cameraDepth(10)).toBeGreaterThan(cameraDepth(1));
  });

  it("backs further away on a narrow viewport", () => {
    expect(cameraDepth(10, 0.8)).toBeGreaterThan(cameraDepth(10, 2));
  });

  it("accounts for height once rows stack on a wide viewport", () => {
    expect(cameraDepth(12, 3)).toBeGreaterThan(cameraDepth(5, 3));
  });
});

describe("wrapLines", () => {
  it("wraps on word boundaries", () => {
    expect(wrapLines("systems lecture seven indexing", 16, 3)).toEqual([
      "systems lecture",
      "seven indexing",
    ]);
  });

  it("caps the line count and marks the cut", () => {
    const lines = wrapLines("one two three four five six seven", 8, 2);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe("one two");
  });

  it("truncates a single word longer than the budget", () => {
    const lines = wrapLines("supercalifragilistic", 10, 1);
    expect(lines).toEqual(["supercali…"]);
  });

  it("returns nothing for blank input", () => {
    expect(wrapLines("   ", 20, 3)).toEqual([]);
  });
});

describe("cardFace", () => {
  it("shows pages only for paginated kinds that report them", () => {
    expect(cardFace({ title: "a", kind: "pdf", pageCount: 34, chunkCount: 61 }).meta).toBe(
      "34p · 61 chunks",
    );
    expect(cardFace({ title: "a", kind: "text", pageCount: 12, chunkCount: 4 }).meta).toBe(
      "4 chunks",
    );
  });
});
