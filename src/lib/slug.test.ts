import { describe, expect, it } from "vitest";
import { nextFreeSlug, slugify } from "./slug";

describe("slugify", () => {
  it("strips Vietnamese diacritics, including đ/Đ", () => {
    expect(slugify("Điện lạnh Hùng Phát")).toBe("dien-lanh-hung-phat");
    expect(slugify("Ngân hàng & ví điện tử")).toBe("ngan-hang-vi-dien-tu");
  });

  it("collapses punctuation and trims dashes", () => {
    expect(slugify("  --Viettel!!  Internet--  ")).toBe("viettel-internet");
  });

  it("never adds random characters", () => {
    expect(slugify("Nhà Sạch")).toBe("nha-sach");
  });

  it("falls back to 'item' when nothing usable is left", () => {
    expect(slugify("!!!")).toBe("item");
  });

  it("caps the length without leaving a trailing dash", () => {
    const slug = slugify("thợ đến đúng giờ ".repeat(20));
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("nextFreeSlug", () => {
  it("uses the base when it's free", () => {
    expect(nextFreeSlug("viettel", [])).toBe("viettel");
  });

  it("numbers clashes from 2", () => {
    expect(nextFreeSlug("viettel", ["viettel"])).toBe("viettel-2");
    expect(nextFreeSlug("viettel", ["viettel", "viettel-2", "viettel-3"])).toBe("viettel-4");
  });

  it("fills the first gap", () => {
    expect(nextFreeSlug("viettel", ["viettel", "viettel-3"])).toBe("viettel-2");
  });
});
