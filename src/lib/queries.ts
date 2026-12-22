import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { ReviewCardData } from "@/components/review-card";
import type { PriceUnit } from "./format";

const { posts, providers, user, boosters } = schema;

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
  boosterName: boosters.name,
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
    .leftJoin(boosters, eq(boosters.id, posts.boosterId))
    .where(eq(posts.hidden, false))
    .orderBy(desc(posts.createdAt))
    .limit(limit);
  return rows.map(toCard);
}

export type ReviewSort = "newest" | "helpful" | "lowest";

/** A provider's visible reviews, optionally only those naming one booster. */
export async function providerReviews(
  providerId: number,
  sort: ReviewSort = "newest",
  boosterId?: number,
): Promise<ReviewCardData[]> {
  const order =
    sort === "helpful" ? [desc(posts.helpfulCount), desc(posts.createdAt)] : sort === "lowest" ? [posts.rating, desc(posts.createdAt)] : [desc(posts.createdAt)];
  const rows = await db
    .select(reviewCardFields)
    .from(posts)
    .innerJoin(user, eq(user.id, posts.userId))
    .innerJoin(providers, eq(providers.id, posts.providerId))
    .leftJoin(boosters, eq(boosters.id, posts.boosterId))
    .where(
      and(
        eq(posts.providerId, providerId),
        eq(posts.hidden, false),
        boosterId ? eq(posts.boosterId, boosterId) : undefined,
      ),
    )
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

export type ProviderSort = "relevance" | "reputation" | "popular" | "price";

export type ProviderListItem = {
  id: number;
  name: string;
  slug: string;
  status: string;
  reviewCount: number;
  ratingAvg: number | null;
  recommendPct: number | null;
  servicesText: string | null;
  priceMin: number | null;
  priceMax: number | null;
  /** The provider's own price and its unit, besides its boosters' hourly prices. */
  basePrice: number | null;
  basePriceUnit: PriceUnit | null;
  /** Reviews in the last 30 days: how much the provider is talked about now. */
  recentReviews: number;
  boosterCount: number;
};

/**
 * Lists providers for search and browsing.
 * - q: matches the provider's name, services and areas (accent-insensitive), a typo
 *   in its name, or a booster's name
 * - reputation: rating weighted by review count (Bayesian average), so 4.8 from 200
 *   reviews ranks above 5.0 from 2
 * - popular: most reviews in the last 30 days
 * - price: cheapest first, in `priceUnit`
 * - maxPrice / price sort per hour: the lower of the provider's own hourly price and its cheapest
 *   booster; per match: the provider's own per-match price (providers without one are left out
 *   of a max-price filter and sorted last)
 */
export async function findProviders({
  q = "",
  sort = q ? "relevance" : "reputation",
  maxPrice,
  priceUnit = "hour",
  verifiedOnly = false,
  limit = 30,
}: {
  q?: string;
  sort?: ProviderSort;
  maxPrice?: number | null;
  priceUnit?: PriceUnit;
  verifiedOnly?: boolean;
  limit?: number;
}): Promise<ProviderListItem[]> {
  const query = sql`websearch_to_tsquery('simple', f_unaccent(${q}))`;
  const match = q
    ? sql`AND (p.search_vector @@ ${query}
          OR f_unaccent(lower(p.name)) % f_unaccent(lower(${q}))
          OR EXISTS (SELECT 1 FROM boosters b WHERE b.provider_id = p.id AND b.active
                     AND (f_unaccent(lower(b.name)) % f_unaccent(lower(${q}))
                          OR f_unaccent(lower(b.name)) LIKE '%' || f_unaccent(lower(${q})) || '%')))`
    : sql``;
  // LEAST skips NULLs, so either price alone counts.
  const unitPrice =
    priceUnit === "match"
      ? sql`(CASE WHEN p.base_price_unit = 'match' THEN p.base_price END)`
      : sql`LEAST(p.price_min, CASE WHEN p.base_price_unit = 'hour' THEN p.base_price END)`;
  const reputation = sql`(5 * 3.5 + p.review_count * coalesce(p.rating_avg, 0)) / (5 + p.review_count)`;
  const order =
    sort === "relevance" && q
      ? sql`ts_rank(p.search_vector, ${query}) + similarity(f_unaccent(lower(p.name)), f_unaccent(lower(${q}))) DESC, ${reputation} DESC`
      : sort === "popular"
        ? sql`recent_reviews DESC, p.review_count DESC`
        : sort === "price"
          ? sql`${unitPrice} ASC NULLS LAST, ${reputation} DESC`
          : sql`${reputation} DESC, p.review_count DESC`;

  const rows = await db.execute<{
    id: string; // raw SQL returns bigint as a string
    name: string;
    slug: string;
    status: string;
    review_count: number;
    rating_avg: string | null;
    recommend_pct: number | null;
    services_text: string | null;
    price_min: number | null;
    price_max: number | null;
    base_price: number | null;
    base_price_unit: PriceUnit | null;
    recent_reviews: number;
    booster_count: number;
  }>(sql`
    SELECT p.id, p.name, p.slug, p.status, p.review_count, p.rating_avg, p.recommend_pct, p.services_text,
           p.price_min, p.price_max, p.base_price, p.base_price_unit,
           (SELECT count(*)::int FROM posts r
             WHERE r.provider_id = p.id AND NOT r.hidden AND r.created_at > now() - interval '30 days') AS recent_reviews,
           (SELECT count(*)::int FROM boosters b WHERE b.provider_id = p.id AND b.active) AS booster_count
    FROM providers p
    WHERE p.merged_into_id IS NULL
      ${match}
      ${verifiedOnly ? sql`AND p.status = 'verified'` : sql``}
      ${maxPrice ? sql`AND ${unitPrice} <= ${maxPrice}` : sql``}
    ORDER BY ${order}
    LIMIT ${limit}`);

  return [...rows].map((r) => ({
    id: Number(r.id),
    name: r.name,
    slug: r.slug,
    status: r.status,
    reviewCount: r.review_count,
    ratingAvg: r.rating_avg == null ? null : Number(r.rating_avg),
    recommendPct: r.recommend_pct,
    servicesText: r.services_text,
    priceMin: r.price_min,
    priceMax: r.price_max,
    basePrice: r.base_price,
    basePriceUnit: r.base_price_unit,
    recentReviews: r.recent_reviews,
    boosterCount: r.booster_count,
  }));
}

/** Reviews of a provider in the last 30 days. */
export async function recentReviewCount(providerId: number) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(posts)
    .where(and(eq(posts.providerId, providerId), eq(posts.hidden, false), sql`${posts.createdAt} > now() - interval '30 days'`));
  return row.n;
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
    booster_name: string | null;
    provider_name: string;
    provider_slug: string;
    provider_status: string;
  }>(sql`
    SELECT p.id, p.slug, p.title, p.rating, p.recommend, p.pros, p.cons, p.helpful_count, p.comment_count,
           p.created_at, u.name AS author_name, b.name AS booster_name,
           pr.name AS provider_name, pr.slug AS provider_slug, pr.status AS provider_status
    FROM posts p
    JOIN "user" u ON u.id = p.user_id
    JOIN providers pr ON pr.id = p.provider_id
    LEFT JOIN boosters b ON b.id = p.booster_id,
         websearch_to_tsquery('simple', f_unaccent(${q})) AS query
    WHERE NOT p.hidden AND (p.search_vector @@ query OR pr.search_vector @@ query
          OR (b.name IS NOT NULL AND f_unaccent(lower(b.name)) % f_unaccent(lower(${q}))))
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
    boosterName: r.booster_name,
    provider: { name: r.provider_name, slug: r.provider_slug, status: r.provider_status },
  }));
}
