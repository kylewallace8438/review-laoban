import { and, asc, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { nextFreeSlug, slugify } from "./slug";

const { posts, providers, providerMembers, boosters } = schema;

/**
 * Recomputes the cached numbers shown on provider pages: rating, review count and
 * recommend % (provider and each booster), and the price range of active boosters.
 */
export async function refreshProviderStats(providerId: number) {
  await db
    .update(providers)
    .set({
      reviewCount: sql`(SELECT count(*) FROM ${posts} WHERE ${posts.providerId} = ${providerId} AND NOT ${posts.hidden})`,
      ratingAvg: sql`(SELECT round(avg(${posts.rating}), 2) FROM ${posts} WHERE ${posts.providerId} = ${providerId} AND NOT ${posts.hidden})`,
      recommendPct: sql`(SELECT round(100.0 * count(*) FILTER (WHERE ${posts.recommend}) / nullif(count(*), 0)) FROM ${posts} WHERE ${posts.providerId} = ${providerId} AND NOT ${posts.hidden})`,
      priceMin: sql`(SELECT min(${boosters.pricePerHour}) FROM ${boosters} WHERE ${boosters.providerId} = ${providerId} AND ${boosters.active})`,
      priceMax: sql`(SELECT max(${boosters.pricePerHour}) FROM ${boosters} WHERE ${boosters.providerId} = ${providerId} AND ${boosters.active})`,
    })
    .where(eq(providers.id, providerId));

  await db.execute(sql`
    UPDATE boosters b SET
      review_count = s.n,
      rating_avg = s.avg
    FROM (
      SELECT b2.id, count(p.id) AS n, round(avg(p.rating), 2) AS avg
      FROM boosters b2
      LEFT JOIN posts p ON p.booster_id = b2.id AND NOT p.hidden
      WHERE b2.provider_id = ${providerId}
      GROUP BY b2.id
    ) s
    WHERE b.id = s.id`);
}

/** Active boosters of a provider, cheapest first (unknown price last). */
export async function listBoosters(providerId: number) {
  return db
    .select()
    .from(boosters)
    .where(and(eq(boosters.providerId, providerId), eq(boosters.active, true)))
    .orderBy(sql`${boosters.pricePerHour} ASC NULLS LAST`, asc(boosters.name));
}

/** Adds a booster to a provider with a slug unique within that provider. */
export async function createBooster(
  providerId: number,
  { name, pricePerHour, createdBy }: { name: string; pricePerHour: number | null; createdBy: number | null },
) {
  const base = slugify(name, 60);
  const taken = await db
    .select({ slug: boosters.slug })
    .from(boosters)
    .where(and(eq(boosters.providerId, providerId), sql`(${boosters.slug} = ${base} OR ${boosters.slug} ~ ${`^${base}-[0-9]+$`})`));
  const [booster] = await db
    .insert(boosters)
    .values({ providerId, name, slug: nextFreeSlug(base, taken.map((t) => t.slug)), pricePerHour, createdBy })
    .returning();
  return booster;
}

export async function isProviderMember(providerId: number, userId: number) {
  const row = await db
    .select({ userId: providerMembers.userId })
    .from(providerMembers)
    .where(and(eq(providerMembers.providerId, providerId), eq(providerMembers.userId, userId)))
    .limit(1);
  return row.length > 0;
}

/**
 * Ids of the provider pages the user owns or staffs. A user can't review these. That includes every page they
 * made from /nha-cung-cap, since that makes them its owner. Pages they only started while writing a review
 * don't count: those belong to the business, not to them.
 */
export async function managedProviderIds(userId: number) {
  const rows = await db
    .select({ id: providerMembers.providerId })
    .from(providerMembers)
    .where(eq(providerMembers.userId, userId));
  return rows.map((r) => r.id);
}

type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * A live page the user already manages, other than `exceptProviderId` (the page being claimed, which they may
 * already be on). Each account has at most one provider page, whether created or claimed, so while this returns
 * a page the account can't create or claim another.
 */
export async function otherManagedProvider(userId: number, exceptProviderId?: number, exec: Executor = db) {
  const [row] = await exec
    .select({ id: providers.id, name: providers.name, slug: providers.slug })
    .from(providerMembers)
    .innerJoin(providers, eq(providers.id, providerMembers.providerId))
    .where(
      and(
        eq(providerMembers.userId, userId),
        isNull(providers.mergedIntoId),
        exceptProviderId ? ne(providers.id, exceptProviderId) : undefined,
      ),
    )
    .limit(1);
  return row;
}

/** A page the user manages with a name that gives the same slug, e.g. "team keo zero" for their own "Team Kéo Zero". */
export async function findManagedProviderWithSameName(userId: number, name: string) {
  const base = slugify(name);
  const [row] = await db
    .select({ id: providers.id, name: providers.name })
    .from(providerMembers)
    .innerJoin(providers, eq(providers.id, providerMembers.providerId))
    .where(
      and(
        eq(providerMembers.userId, userId),
        sql`(${providers.slug} = ${base} OR ${providers.slug} ~ ${`^${base}-[0-9]+$`})`,
      ),
    )
    .limit(1);
  return row;
}

/** Follows `merged_into_id` so links to a merged duplicate still resolve; the page then redirects to the main slug. */
export async function findProviderBySlug(slug: string) {
  const [provider] = await db.select().from(providers).where(eq(providers.slug, slug)).limit(1);
  if (!provider?.mergedIntoId) return provider;
  const [target] = await db.select().from(providers).where(eq(providers.id, provider.mergedIntoId)).limit(1);
  return target ?? provider;
}

/** Provider pages the user owns or staffs, newest first, with their verification status. */
export async function listManagedProviders(userId: number) {
  return db
    .select({ name: providers.name, slug: providers.slug, status: providers.status, reviewCount: providers.reviewCount })
    .from(providerMembers)
    .innerJoin(providers, eq(providers.id, providerMembers.providerId))
    .where(and(eq(providerMembers.userId, userId), isNull(providers.mergedIntoId)))
    .orderBy(desc(providerMembers.createdAt));
}

/** A live provider page whose slug comes from the same name, e.g. "Team Kéo Zero" vs "team keo zero". */
export async function findProviderWithSameName(name: string) {
  const base = slugify(name);
  const [row] = await db
    .select({ name: providers.name, slug: providers.slug, status: providers.status })
    .from(providers)
    .where(and(isNull(providers.mergedIntoId), sql`(${providers.slug} = ${base} OR ${providers.slug} ~ ${`^${base}-[0-9]+$`})`))
    .orderBy(asc(providers.id))
    .limit(1);
  return row;
}
