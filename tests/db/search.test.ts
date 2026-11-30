import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/db";
import { searchProviders, searchReviews, topTags } from "@/lib/queries";
import { createPost, createProvider, createUser } from "./factories";

describe("Vietnamese accent-insensitive search", () => {
  it("unaccents text, including đ/Đ", async () => {
    const [row] = await db.execute<{ v: string }>(sql`SELECT f_unaccent('Điện lạnh Hùng Phát nạp gas') AS v`);
    expect(row.v).toBe("Dien lanh Hung Phat nap gas");
  });

  it("finds providers by services text typed without accents", async () => {
    await createProvider({ name: "Điện lạnh Hùng Phát", servicesText: "Sửa điều hòa, nạp gas máy lạnh" });
    await createProvider({ name: "Giúp việc Nhà Sạch", servicesText: "Dọn nhà theo giờ" });

    const results = await searchProviders("nap gas dieu hoa", false);
    expect(results.map((r) => r.name)).toEqual(["Điện lạnh Hùng Phát"]);
  });

  it("tolerates typos in provider names", async () => {
    await createProvider({ name: "Internet Viettel" });
    const results = await searchProviders("internet vietel", false);
    expect(results.map((r) => r.name)).toContain("Internet Viettel");
  });

  it("filters to verified providers", async () => {
    await createProvider({ name: "Sửa xe Minh", status: "verified" });
    await createProvider({ name: "Sửa xe Long" });
    const results = await searchProviders("sua xe", true);
    expect(results.map((r) => r.name)).toEqual(["Sửa xe Minh"]);
  });

  it("skips providers merged into another page", async () => {
    const main = await createProvider({ name: "Spa Hoa Mai" });
    await createProvider({ name: "Spa Hoa Mai Cũ", mergedIntoId: main.id });
    const results = await searchProviders("spa hoa mai", false);
    expect(results.map((r) => r.name)).toEqual(["Spa Hoa Mai"]);
  });

  it("re-indexes a provider when its services change", async () => {
    const p = await createProvider({ name: "Tiệm A", servicesText: "Cắt tóc" });
    expect(await searchProviders("goi dau", false)).toHaveLength(0);
    await db.update(schema.providers).set({ servicesText: "Cắt tóc, gội đầu" }).where(sql`id = ${p.id}`);
    expect((await searchProviders("goi dau", false)).map((r) => r.name)).toEqual(["Tiệm A"]);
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
