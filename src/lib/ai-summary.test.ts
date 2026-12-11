import { describe, expect, it } from "vitest";
import { buildPrompt, parseSummary, summaryIsStale, type ReviewForSummary } from "./ai-summary";

const review = (over: Partial<ReviewForSummary> = {}): ReviewForSummary => ({
  title: "Kéo nhanh, loot nhiều",
  rating: 5,
  recommend: true,
  pros: ["Kéo nhanh", "Vui vẻ"],
  cons: ["Hơi đắt"],
  body: "Đi Đập Zero 2 tiếng, ra được nhiều đồ xịn.",
  boosterName: "Hưng",
  ...over,
});

describe("buildPrompt", () => {
  it("lists every review with rating, booster, pros, cons and details", () => {
    const prompt = buildPrompt("Team Kéo Đập Zero", [review(), review({ rating: 2, recommend: false, boosterName: null })]);
    expect(prompt).toContain("Dịch vụ: Team Kéo Đập Zero");
    expect(prompt).toContain("Số review: 2");
    expect(prompt).toContain("Review 1: 5/5 sao, có khuyên dùng, người kéo: Hưng");
    expect(prompt).toContain("Review 2: 2/5 sao, không khuyên dùng\n");
    expect(prompt).toContain("Ưu điểm: Kéo nhanh; Vui vẻ");
    expect(prompt).toContain("Nhược điểm: Hơi đắt");
    expect(prompt).toContain("Chi tiết: Đi Đập Zero 2 tiếng");
  });

  it("clips very long review text", () => {
    const prompt = buildPrompt("X", [review({ body: "a".repeat(5000) })]);
    expect(prompt.length).toBeLessThan(1500);
    expect(prompt).toContain("…");
  });

  it("leaves out the oldest reviews past the size budget", () => {
    const many = Array.from({ length: 60 }, (_, i) => review({ title: `Review mới thứ ${i + 1}`, body: "x".repeat(600) }));
    const prompt = buildPrompt("X", many);
    expect(prompt.length).toBeLessThan(21_000);
    expect(prompt).toContain("Review mới thứ 1\n");
    expect(prompt).not.toContain("Review mới thứ 60");
    expect(prompt).toMatch(/Số review: \d+\n/);
    expect(prompt).not.toContain("Số review: 60");
  });
});

describe("parseSummary", () => {
  it("reads the model's JSON and tidies whitespace", () => {
    expect(parseSummary('{"pros":"  Kéo nhanh,\\n loot nhiều. ","cons":"Giá hơi cao."}')).toEqual({
      pros: "Kéo nhanh, loot nhiều.",
      cons: "Giá hơi cao.",
    });
  });

  it("accepts an already-parsed object (JSON mode)", () => {
    expect(parseSummary({ pros: "Kéo nhanh.", cons: "Giá cao." })).toEqual({ pros: "Kéo nhanh.", cons: "Giá cao." });
  });

  it("finds the JSON inside a code fence, a reasoning block or a sentence", () => {
    const expected = { pros: "Kéo nhanh.", cons: "Giá cao." };
    expect(parseSummary('```json\n{"pros":"Kéo nhanh.","cons":"Giá cao."}\n```')).toEqual(expected);
    expect(parseSummary('<think>{"pros":"sai"}</think>{"pros":"Kéo nhanh.","cons":"Giá cao."}')).toEqual(expected);
    expect(parseSummary('Kết quả: {"pros":"Kéo nhanh.","cons":"Giá cao."} Hết.')).toEqual(expected);
  });

  it.each(["not json", "{ broken", null, 42])("rejects %s", (text) => {
    expect(parseSummary(text)).toBeNull();
  });

  it.each(["{}", '{"pros":"ok"}', '{"pros":"","cons":"x"}', '{"pros":1,"cons":2}'])("rejects %s", (text) => {
    expect(parseSummary(text)).toBeNull();
  });

  it("caps the length of each part", () => {
    const s = parseSummary(JSON.stringify({ pros: "x".repeat(5000), cons: "y" }));
    expect(s?.pros).toHaveLength(600);
  });
});

describe("summaryIsStale", () => {
  it("waits for at least 3 reviews", () => {
    expect(summaryIsStale({ reviewCount: 2, aiSummaryReviewCount: null })).toBe(false);
    expect(summaryIsStale({ reviewCount: 3, aiSummaryReviewCount: null })).toBe(true);
  });

  it("refreshes after 3 more (or fewer, after moderation) reviews", () => {
    expect(summaryIsStale({ reviewCount: 5, aiSummaryReviewCount: 3 })).toBe(false);
    expect(summaryIsStale({ reviewCount: 6, aiSummaryReviewCount: 3 })).toBe(true);
    expect(summaryIsStale({ reviewCount: 4, aiSummaryReviewCount: 7 })).toBe(true);
  });
});
