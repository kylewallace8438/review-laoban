import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/db";
import { findProviderBySlug, isProviderMember, refreshProviderStats } from "@/lib/providers";
import { createPost, createProvider, createUser } from "./factories";

async function reload(id: number) {
  const [p] = await db.select().from(schema.providers).where(eq(schema.providers.id, id));
  return p;
}

describe("refreshProviderStats", () => {
  it("computes count, average rating and recommend % from visible reviews", async () => {
    const user = await createUser();
    const p = await createProvider();
    await createPost(p.id, user.id, { rating: 5, recommend: true });
    await createPost(p.id, user.id, { rating: 4, recommend: true });
    await createPost(p.id, user.id, { rating: 1, recommend: false });
    await createPost(p.id, user.id, { rating: 1, recommend: false, hidden: true });

    await refreshProviderStats(p.id);
    const after = await reload(p.id);
    expect(after.reviewCount).toBe(3);
    expect(after.ratingAvg).toBe("3.33");
    expect(after.recommendPct).toBe(67);
  });

  it("clears the stats when no reviews are left", async () => {
    const p = await createProvider({ reviewCount: 5, ratingAvg: "4.00", recommendPct: 80 });
    await refreshProviderStats(p.id);
    const after = await reload(p.id);
    expect(after.reviewCount).toBe(0);
    expect(after.ratingAvg).toBeNull();
    expect(after.recommendPct).toBeNull();
  });
});

describe("findProviderBySlug", () => {
  it("follows a merged duplicate to the main page", async () => {
    const main = await createProvider({ slug: "main" });
    await createProvider({ slug: "dup", mergedIntoId: main.id });
    expect((await findProviderBySlug("dup"))?.slug).toBe("main");
  });

  it("returns undefined for an unknown slug", async () => {
    expect(await findProviderBySlug("nope")).toBeUndefined();
  });
});

describe("isProviderMember", () => {
  it("is true only for staff of that provider", async () => {
    const owner = await createUser();
    const other = await createUser();
    const p = await createProvider();
    await db.insert(schema.providerMembers).values({ providerId: p.id, userId: owner.id });

    expect(await isProviderMember(p.id, owner.id)).toBe(true);
    expect(await isProviderMember(p.id, other.id)).toBe(false);
  });
});
