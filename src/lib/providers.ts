import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";

const { posts, providers, providerMembers } = schema;

/** Recomputes the cached rating / count / recommend % shown on provider pages. */
export async function refreshProviderStats(providerId: number) {
  await db
    .update(providers)
    .set({
      reviewCount: sql`(SELECT count(*) FROM ${posts} WHERE ${posts.providerId} = ${providerId} AND NOT ${posts.hidden})`,
      ratingAvg: sql`(SELECT round(avg(${posts.rating}), 2) FROM ${posts} WHERE ${posts.providerId} = ${providerId} AND NOT ${posts.hidden})`,
      recommendPct: sql`(SELECT round(100.0 * count(*) FILTER (WHERE ${posts.recommend}) / nullif(count(*), 0)) FROM ${posts} WHERE ${posts.providerId} = ${providerId} AND NOT ${posts.hidden})`,
    })
    .where(eq(providers.id, providerId));
}

export async function isProviderMember(providerId: number, userId: number) {
  const row = await db
    .select({ userId: providerMembers.userId })
    .from(providerMembers)
    .where(and(eq(providerMembers.providerId, providerId), eq(providerMembers.userId, userId)))
    .limit(1);
  return row.length > 0;
}

/** Follows `merged_into_id` so links to a merged duplicate still resolve; the page then redirects to the main slug. */
export async function findProviderBySlug(slug: string) {
  const [provider] = await db.select().from(providers).where(eq(providers.slug, slug)).limit(1);
  if (!provider?.mergedIntoId) return provider;
  const [target] = await db.select().from(providers).where(eq(providers.id, provider.mergedIntoId)).limit(1);
  return target ?? provider;
}
