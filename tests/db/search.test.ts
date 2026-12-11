import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/db";
import { findProviders, searchReviews, topTags } from "@/lib/queries";
import { createBooster, createPost, createProvider, createUser } from "./factories";

describe("Vietnamese accent-insensitive search", () => {
  it("unaccents text, including đ/Đ", async () => {
    const [row] = await db.execute<{ v: string }>(sql`SELECT f_unaccent('Điện lạnh Hùng Phát nạp gas') AS v`);
    expect(row.v).toBe("Dien lanh Hung Phat nap gas");
  });

  it("finds providers by services text typed without accents", async () => {
    await createProvider({ name: "Điện lạnh Hùng Phát", servicesText: "Sửa điều hòa, nạp gas máy lạnh" });
    await createProvider({ name: "Giúp việc Nhà Sạch", servicesText: "Dọn nhà theo giờ" });

    const results = await findProviders({ q: "nap gas dieu hoa" });
    expect(results.map((r) => r.name)).toEqual(["Điện lạnh Hùng Phát"]);
  });

  it("tolerates typos in provider names", async () => {
    await createProvider({ name: "Internet Viettel" });
    const results = await findProviders({ q: "internet vietel" });
    expect(results.map((r) => r.name)).toContain("Internet Viettel");
  });

  it("filters to verified providers", async () => {
    await createProvider({ name: "Sửa xe Minh", status: "verified" });
    await createProvider({ name: "Sửa xe Long" });
    const results = await findProviders({ q: "sua xe", verifiedOnly: true });
    expect(results.map((r) => r.name)).toEqual(["Sửa xe Minh"]);
  });

  it("skips providers merged into another page", async () => {
    const main = await createProvider({ name: "Spa Hoa Mai" });
    await createProvider({ name: "Spa Hoa Mai Cũ", mergedIntoId: main.id });
    const results = await findProviders({ q: "spa hoa mai" });
    expect(results.map((r) => r.name)).toEqual(["Spa Hoa Mai"]);
  });

  it("re-indexes a provider when its services change", async () => {
    const p = await createProvider({ name: "Tiệm A", servicesText: "Cắt tóc" });
    expect(await findProviders({ q: "goi dau" })).toHaveLength(0);
    await db.update(schema.providers).set({ servicesText: "Cắt tóc, gội đầu" }).where(sql`id = ${p.id}`);
    expect((await findProviders({ q: "goi dau" })).map((r) => r.name)).toEqual(["Tiệm A"]);
  });

  it("finds reviews by pros/cons and skips hidden ones", async () => {
    const user = await createUser();
    const p = await createProvider({ name: "Nhà mạng X" });
    await createPost(p.id, user.id, { title: "Mạng nhanh", cons: ["Tổng đài chờ lâu"] });
    await createPost(p.id, user.id, { title: "Bị ẩn", cons: ["Tổng đài chờ lâu"], hidden: true });

    const results = await searchReviews("tong dai cho lau");
    expect(results.map((r) => r.title)).toEqual(["Mạng nhanh"]);
    expect(results[0].provider?.name).toBe("Nhà mạng X");
  });
});

describe("topTags", () => {
  it("counts tags across a provider's visible reviews", async () => {
    const user = await createUser();
    const p = await createProvider();
    const [onTime, late] = await db
      .insert(schema.tags)
      .values([
        { label: "Đúng giờ", kind: "pro" },
        { label: "Trễ hẹn", kind: "con" },
      ])
      .returning();
    const a = await createPost(p.id, user.id);
    const b = await createPost(p.id, user.id);
    const hidden = await createPost(p.id, user.id, { hidden: true });
    await db.insert(schema.postTags).values([
      { postId: a.id, tagId: onTime.id },
      { postId: b.id, tagId: onTime.id },
      { postId: b.id, tagId: late.id },
      { postId: hidden.id, tagId: late.id },
    ]);

    expect(await topTags(p.id)).toEqual([
      { label: "Đúng giờ", kind: "pro", n: 2 },
      { label: "Trễ hẹn", kind: "con", n: 1 },
    ]);
  });
});

describe("findProviders for carry services", () => {
  it("finds a provider by one of its boosters' names, accents and typos included", async () => {
    const p = await createProvider({ name: "Team Kéo Đập Zero" });
    await createBooster(p.id, { name: "Hưng Bắn Tỉa" });
    await createProvider({ name: "Shop Khác" });

    expect((await findProviders({ q: "hung ban tia" })).map((r) => r.name)).toEqual(["Team Kéo Đập Zero"]);
    expect((await findProviders({ q: "hưng bắn tỉa" })).map((r) => r.name)).toEqual(["Team Kéo Đập Zero"]);
  });

  it("reports the price range, booster count and recent reviews", async () => {
    const user = await createUser();
    const p = await createProvider({ name: "Team A", priceMin: 80000, priceMax: 150000 });
    await createBooster(p.id, { name: "A1" });
    await createBooster(p.id, { name: "A2" });
    await createBooster(p.id, { name: "A3 nghỉ", active: false });
    await createPost(p.id, user.id);
    await createPost(p.id, user.id, { createdAt: new Date(Date.now() - 60 * 86400_000) });

    const [row] = await findProviders({});
    expect(row).toMatchObject({ name: "Team A", priceMin: 80000, priceMax: 150000, boosterCount: 2, recentReviews: 1 });
  });

  it("filters by the most you want to pay per hour", async () => {
    await createProvider({ name: "Rẻ", priceMin: 60000, priceMax: 90000 });
    await createProvider({ name: "Đắt", priceMin: 200000, priceMax: 300000 });
    await createProvider({ name: "Chưa có giá" });

    expect((await findProviders({ maxPrice: 100000 })).map((r) => r.name)).toEqual(["Rẻ"]);
  });

  it("filters and sorts per hour using the cheaper of the hourly base price and the cheapest booster", async () => {
    await createProvider({ name: "Giờ rẻ", basePrice: 70000, basePriceUnit: "hour", priceMin: 150000 });
    await createProvider({ name: "Người kéo rẻ", basePrice: 200000, basePriceUnit: "hour", priceMin: 90000 });
    await createProvider({ name: "Theo trận", basePrice: 30000, basePriceUnit: "match" });
    await createProvider({ name: "Đắt", basePrice: 300000, basePriceUnit: "hour" });

    expect((await findProviders({ maxPrice: 100000 })).map((r) => r.name)).toEqual(["Giờ rẻ", "Người kéo rẻ"]);
    expect((await findProviders({ sort: "price" })).map((r) => r.name)).toEqual(["Giờ rẻ", "Người kéo rẻ", "Đắt", "Theo trận"]);
  });

  it("filters and sorts per match using only per-match base prices", async () => {
    await createProvider({ name: "Trận rẻ", basePrice: 30000, basePriceUnit: "match" });
    await createProvider({ name: "Trận đắt", basePrice: 80000, basePriceUnit: "match" });
    await createProvider({ name: "Theo giờ", basePrice: 20000, basePriceUnit: "hour", priceMin: 20000 });

    expect((await findProviders({ priceUnit: "match", maxPrice: 50000 })).map((r) => r.name)).toEqual(["Trận rẻ"]);
    expect((await findProviders({ priceUnit: "match", sort: "price" })).map((r) => r.name)).toEqual(["Trận rẻ", "Trận đắt", "Theo giờ"]);
  });

  it("ranks by reputation: many good reviews beat a few perfect ones", async () => {
    await createProvider({ name: "Ít review", reviewCount: 2, ratingAvg: "5.00" });
    await createProvider({ name: "Nhiều review", reviewCount: 200, ratingAvg: "4.80" });
    await createProvider({ name: "Tệ", reviewCount: 50, ratingAvg: "2.10" });

    expect((await findProviders({ sort: "reputation" })).map((r) => r.name)).toEqual(["Nhiều review", "Ít review", "Tệ"]);
  });

  it("ranks by popularity (reviews in the last 30 days) and by price", async () => {
    const user = await createUser();
    const old = await createProvider({ name: "Cũ", reviewCount: 100, priceMin: 50000 });
    const hot = await createProvider({ name: "Đang hot", priceMin: 120000 });
    for (let i = 0; i < 3; i++) await createPost(hot.id, user.id);
    await createPost(old.id, user.id, { createdAt: new Date(Date.now() - 90 * 86400_000) });

    expect((await findProviders({ sort: "popular" })).map((r) => r.name)).toEqual(["Đang hot", "Cũ"]);
    expect((await findProviders({ sort: "price" })).map((r) => r.name)).toEqual(["Cũ", "Đang hot"]);
  });
});
