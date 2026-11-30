import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { ReviewCardData } from "@/components/review-card";

const { posts, providers, user } = schema;

const reviewCardFields = {
  id: posts.id,
  slug: posts.slug,
  title: posts.title,
  rating: posts.rating,
  recommend: posts.recommend,
  pros: posts.pros,
  cons: posts.cons,
  helpfulCount: posts.helpfulCount,
  commentCount: posts.commentCount,
  createdAt: posts.createdAt,
  authorName: user.name,
  providerName: providers.name,
  providerSlug: providers.slug,
  providerStatus: providers.status,
};

function toCard({ providerName, providerSlug, providerStatus, ...r }: Record<string, unknown> & {
  providerName: string;
  providerSlug: string;
  providerStatus: string;
}) {
  return { ...r, provider: { name: providerName, slug: providerSlug, status: providerStatus } } as ReviewCardData;
}

export async function latestReviews(limit = 20): Promise<ReviewCardData[]> {
  const rows = await db
    .select(reviewCardFields)
    .from(posts)
    .innerJoin(user, eq(user.id, posts.userId))
    .innerJoin(providers, eq(providers.id, posts.providerId))
    .where(eq(posts.hidden, false))
    .orderBy(desc(posts.createdAt))
    .limit(limit);
  return rows.map(toCard);
}

export type ReviewSort = "newest" | "helpful" | "lowest";

export async function providerReviews(providerId: number, sort: ReviewSort = "newest"): Promise<ReviewCardData[]> {
  const order =
    sort === "helpful" ? [desc(posts.helpfulCount), desc(posts.createdAt)] : sort === "lowest" ? [posts.rating, desc(posts.createdAt)] : [desc(posts.createdAt)];
  const rows = await db
    .select(reviewCardFields)
    .from(posts)
    .innerJoin(user, eq(user.id, posts.userId))
    .innerJoin(providers, eq(providers.id, posts.providerId))
    .where(and(eq(posts.providerId, providerId), eq(posts.hidden, false)))
    .orderBy(...order)
    .limit(50);
  return rows.map(toCard);
}

/** Pro/con tags most picked by reviewers of this provider. */
export async function topTags(providerId: number) {
  const rows = await db.execute<{ label: string; kind: "pro" | "con"; n: number }>(sql`
    SELECT t.label, t.kind, count(*)::int AS n
    FROM post_tags pt
    JOIN tags t ON t.id = pt.tag_id
    JOIN posts p ON p.id = pt.post_id
    WHERE p.provider_id = ${providerId} AND NOT p.hidden
    GROUP BY t.id
    ORDER BY n DESC
    LIMIT 12`);
  return [...rows];
}

export async function searchProviders(q: string, verifiedOnly: boolean) {
  const rows = await db.execute<{
    id: string; // raw SQL returns bigint as a string
    name: string;
    slug: string;
    status: string;
    review_count: number;
    rating_avg: string | null;
    services_text: string | null;
  }>(sql`
    SELECT id, name, slug, status, review_count, rating_avg, services_text
    FROM providers,
         websearch_to_tsquery('simple', f_unaccent(${q})) AS query
    WHERE merged_into_id IS NULL
      AND (search_vector @@ query OR f_unaccent(lower(name)) % f_unaccent(lower(${q})))
      ${verifiedOnly ? sql`AND status = 'verified'` : sql``}
    ORDER BY ts_rank(search_vector, query) + similarity(f_unaccent(lower(name)), f_unaccent(lower(${q}))) DESC,
             review_count DESC
    LIMIT 20`);
  return [...rows];
}

export async function searchReviews(q: string): Promise<ReviewCardData[]> {
  const rows = await db.execute<{
    id: string;
    slug: string;
    title: string;
    rating: number;
    recommend: boolean;
    pros: string[];
    cons: string[];
    helpful_count: number;
    comment_count: number;
    created_at: string;
    author_name: string;
    provider_name: string;
    provider_slug: string;
    provider_status: string;
  }>(sql`
    SELECT p.id, p.slug, p.title, p.rating, p.recommend, p.pros, p.cons, p.helpful_count, p.comment_count,
           p.created_at, u.name AS author_name,
           pr.name AS provider_name, pr.slug AS provider_slug, pr.status AS provider_status
    FROM posts p
    JOIN "user" u ON u.id = p.user_id
    JOIN providers pr ON pr.id = p.provider_id,
         websearch_to_tsquery('simple', f_unaccent(${q})) AS query
    WHERE NOT p.hidden AND (p.search_vector @@ query OR pr.search_vector @@ query)
    ORDER BY ts_rank(p.search_vector, query) DESC, p.helpful_count DESC
    LIMIT 20`);
  return [...rows].map((r) => ({
    id: Number(r.id),
    slug: r.slug,
    title: r.title,
    rating: r.rating,
    recommend: r.recommend,
    pros: r.pros,
    cons: r.cons,
    helpfulCount: r.helpful_count,
    commentCount: r.comment_count,
    createdAt: new Date(r.created_at),
    authorName: r.author_name,
    provider: { name: r.provider_name, slug: r.provider_slug, status: r.provider_status },
  }));
}
