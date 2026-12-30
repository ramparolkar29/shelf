import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/url";

describe("safeNext", () => {
  it("keeps a plain in-site path", () => {
    expect(safeNext("/app/7c1")).toBe("/app/7c1");
  });

  it("defaults when nothing usable was supplied", () => {
    expect(safeNext(undefined)).toBe("/app");
    expect(safeNext("")).toBe("/app");
    expect(safeNext("app/dashboard")).toBe("/app");
  });

  it("refuses a protocol-relative host", () => {
    expect(safeNext("//evil.test/x")).toBe("/app");
  });

  it("refuses a backslash, which browsers read as a slash", () => {
    expect(safeNext("/\\evil.test")).toBe("/app");
  });

  it("honours a different fallback", () => {
    expect(safeNext("nope", "/")).toBe("/");
  });
});
