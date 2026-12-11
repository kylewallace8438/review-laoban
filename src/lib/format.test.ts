import { describe, expect, it } from "vitest";
import { formatPriceRange, lines, parsePrice, stars } from "./format";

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

describe("parsePrice", () => {
  it.each([
    ["120000", 120000],
    ["120.000", 120000],
    ["120,000", 120000],
    ["120k", 120000],
    ["120K", 120000],
    ["1.5tr", 1500000],
    ["150.000đ", 150000],
    ["150.000 đ/giờ", 150000],
  ])("reads %s", (input, expected) => {
    expect(parsePrice(input)).toBe(expected);
  });

  it.each(["", "abc", "50", "-100000", "999999999999"])("rejects %s", (input) => {
    expect(parsePrice(input)).toBeNull();
  });
});

describe("formatPriceRange", () => {
  it("shows a range, a single price, or nothing", () => {
    expect(formatPriceRange(80000, 150000)).toBe("80.000–150.000đ/giờ");
    expect(formatPriceRange(120000, 120000)).toBe("120.000đ/giờ");
    expect(formatPriceRange(null, null)).toBeNull();
  });
});
