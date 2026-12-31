import { describe, expect, it } from "vitest";
import { splitMath } from "@/lib/client/math";

describe("splitMath", () => {
  it("keeps plain prose as one text segment", () => {
    expect(splitMath("Vacuum mein sabhi ki speed c hoti hai.")).toEqual([
      { type: "text", text: "Vacuum mein sabhi ki speed c hoti hai." },
    ]);
  });

  it("splits inline $...$ latex from surrounding prose", () => {
    const segments = splitMath("yaani $c = 3 \\times 10^8$ hoti hai.");
    expect(segments).toEqual([
      { type: "text", text: "yaani " },
      { type: "math", latex: "c = 3 \\times 10^8", display: false },
      { type: "text", text: " hoti hai." },
    ]);
  });

  it("splits display $$...$$ across lines", () => {
    const segments = splitMath("before\n$$\\int_0^1 x\\,dx = \\frac{1}{2}$$\nafter");
    expect(segments).toEqual([
      { type: "text", text: "before\n" },
      { type: "math", latex: "\\int_0^1 x\\,dx = \\frac{1}{2}", display: true },
      { type: "text", text: "\nafter" },
    ]);
  });

  it("supports \\( \\) and \\[ \\] delimiters", () => {
    expect(splitMath("so \\(E = mc^2\\) holds")).toEqual([
      { type: "text", text: "so " },
      { type: "math", latex: "E = mc^2", display: false },
      { type: "text", text: " holds" },
    ]);
    expect(splitMath("\\[x = 2\\]")).toEqual([
      { type: "math", latex: "x = 2", display: true },
    ]);
  });

  it("leaves money-like dollar text as prose", () => {
    expect(splitMath("I paid $5 and $10 there")).toEqual([
      { type: "text", text: "I paid $5 and $10 there" },
    ]);
  });

  it("leaves single-letter dollars without formula signals as prose", () => {
    expect(splitMath("buy $x$ and $y$")).toEqual([{ type: "text", text: "buy $x$ and $y$" }]);
  });

  it("handles mixed math and money in one string", () => {
    const segments = splitMath("$5 ticket, and $v = c$ in vacuum");
    expect(segments).toEqual([
      { type: "text", text: "$5 ticket, and " },
      { type: "math", latex: "v = c", display: false },
      { type: "text", text: " in vacuum" },
    ]);
  });
});
