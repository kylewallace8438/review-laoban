import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("keeps same-site relative paths", () => {
    expect(safeNext("/write?provider=abc")).toBe("/write?provider=abc");
  });

  it.each([undefined, "", "https://evil.example", "//evil.example", "javascript:alert(1)"])(
    "falls back to / for %s",
    (value) => {
      expect(safeNext(value)).toBe("/");
    },
  );

  it("ignores repeated query params", () => {
    expect(safeNext(["/a", "/b"])).toBe("/");
  });
});
