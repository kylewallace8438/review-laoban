import { describe, expect, it } from "vitest";
import { formatUnitPrice } from "./format";
import { MAX_CONTACTS, parseBasePrice, parseContacts } from "./provider-form";

function form(entries: [string, string][]) {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return fd;
}

describe("parseContacts", () => {
  it("pairs each platform with its value, in order", () => {
    const fd = form([
      ["contactPlatform", "Zalo"],
      ["contactValue", "0900 000 000"],
      ["contactPlatform", " Discord "],
      ["contactValue", " team#1234 "],
    ]);
    expect(parseContacts(fd)).toEqual([
      { platform: "Zalo", value: "0900 000 000" },
      { platform: "Discord", value: "team#1234" },
    ]);
  });

  it("drops rows without a value and labels rows without a platform", () => {
    const fd = form([
      ["contactPlatform", "Zalo"],
      ["contactValue", ""],
      ["contactPlatform", ""],
      ["contactValue", "fb.com/team"],
    ]);
    expect(parseContacts(fd)).toEqual([{ platform: "Liên hệ", value: "fb.com/team" }]);
  });

  it("keeps at most MAX_CONTACTS rows", () => {
    const fd = form(Array.from({ length: 15 }, (_, i) => [["contactPlatform", "Zalo"], ["contactValue", `0${i}`]] as [string, string][]).flat());
    expect(parseContacts(fd)).toHaveLength(MAX_CONTACTS);
  });
});

describe("parseBasePrice", () => {
  it("is empty when no price is typed", () => {
    expect(parseBasePrice(form([["basePriceUnit", "match"]]))).toEqual({ ok: true, basePrice: null, basePriceUnit: null });
  });

  it("reads the price and unit", () => {
    expect(parseBasePrice(form([["basePrice", "50k"], ["basePriceUnit", "match"]]))).toEqual({ ok: true, basePrice: 50_000, basePriceUnit: "match" });
    expect(parseBasePrice(form([["basePrice", "120.000"]]))).toEqual({ ok: true, basePrice: 120_000, basePriceUnit: "hour" });
  });

  it("rejects a price it can't read", () => {
    expect(parseBasePrice(form([["basePrice", "rẻ lắm"]]))).toMatchObject({ ok: false });
  });
});

describe("formatUnitPrice", () => {
  it("shows the unit", () => {
    expect(formatUnitPrice(50_000, "match")).toBe("50.000đ/trận");
    expect(formatUnitPrice(120_000, "hour")).toBe("120.000đ/giờ");
    expect(formatUnitPrice(null, "hour")).toBeNull();
  });
});
