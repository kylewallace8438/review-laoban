import { describe, expect, it } from "vitest";
import { lines, stars } from "./format";

describe("lines", () => {
  it("splits a textarea into trimmed, non-empty lines", () => {
    expect(lines("  Đúng giờ \n\n Giá rẻ\n   \n")).toEqual(["Đúng giờ", "Giá rẻ"]);
  });

  it("limits the number of items", () => {
    expect(lines("a\nb\nc\nd", 2)).toEqual(["a", "b"]);
  });

  it("handles a missing field", () => {
    expect(lines(null)).toEqual([]);
  });
});

describe("stars", () => {
  it("renders filled and empty stars out of five", () => {
    expect(stars(3)).toBe("★★★☆☆");
    expect(stars(5)).toBe("★★★★★");
  });
});
