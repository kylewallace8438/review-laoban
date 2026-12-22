import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const tsvector = customType<{ data: string }>({
  dataType: () => "tsvector",
});

// Every table uses bigint identity keys. IDs never appear in URLs: providers and
// reviews are addressed by slug.
const id = () => bigint("id", { mode: "number" }).primaryKey().generatedByDefaultAsIdentity();
const ref = (name: string) => bigint(name, { mode: "number" });

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

// ---------------------------------------------------------------------------
// Auth (Better Auth). Users sign in only through Google / Facebook / Zalo.
// ---------------------------------------------------------------------------

export const userRole = pgEnum("user_role", ["user", "mod", "admin"]);

export const user = pgTable("user", {
  id: id(),
  name: text("name").notNull(),
  // Zalo does not share email, so Zalo-only users get a placeholder `<id>@zalo.invalid`.
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: userRole("role").notNull().default("user"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = pgTable(
  "session",
  {
    id: id(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: ref("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: id(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: ref("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("account_user_idx").on(t.userId),
    uniqueIndex("account_provider_uq").on(t.providerId, t.accountId),
  ],
);

export const verification = pgTable("verification", {
  id: id(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ---------------------------------------------------------------------------
// Directory: categories and providers
// ---------------------------------------------------------------------------

export const categories = pgTable("categories", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  parentId: ref("parent_id"),
});

export const providerStatus = pgEnum("provider_status", ["unclaimed", "pending", "verified"]);

export const priceUnit = pgEnum("price_unit", ["hour", "match"]);

/** One way to reach a provider: the platform as the owner typed it ("Zalo", "Discord"…) and the handle or number. */
export type ProviderContact = { platform: string; value: string };

export const providers = pgTable(
  "providers",
  {
    id: id(),
    name: text("name").notNull(),
    // URL is /p/<slug>, e.g. "team-keo-dap-zero" (clashes get -2, -3 …).
    slug: text("slug").notNull().unique(),
    status: providerStatus("status").notNull().default("unclaimed"),
    description: text("description"),
    // Free-form list or paragraph of what the provider offers.
    servicesText: text("services_text"),
    website: text("website"),
    contacts: jsonb("contacts").$type<ProviderContact[]>().notNull().default([]),
    // The provider's own price (VND) per hour or per match; boosters can still have their own hourly price.
    basePrice: integer("base_price"),
    basePriceUnit: priceUnit("base_price_unit"),
    areas: text("areas").array().notNull().default(sql`'{}'::text[]`),
    logoKey: text("logo_key"),
    createdBy: ref("created_by").references(() => user.id, { onDelete: "set null" }),
    mergedIntoId: ref("merged_into_id"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    // Cached aggregates, kept in sync by src/lib/providers.ts#refreshProviderStats.
    reviewCount: integer("review_count").notNull().default(0),
    ratingAvg: numeric("rating_avg", { precision: 3, scale: 2 }),
    recommendPct: smallint("recommend_pct"),
    // Price range in VND per hour across the provider's active boosters.
    priceMin: integer("price_min"),
    priceMax: integer("price_max"),
    // AI summary of the reviews (src/lib/ai-summary.ts).
    aiPros: text("ai_pros"),
    aiCons: text("ai_cons"),
    aiSummaryAt: timestamp("ai_summary_at", { withTimezone: true }),
    // Visible review count the summary was made from, to know when it's stale.
    aiSummaryReviewCount: integer("ai_summary_review_count"),
    // Set while a summary is being generated, so concurrent reviews don't start a second one.
    aiSummaryRequestedAt: timestamp("ai_summary_requested_at", { withTimezone: true }),
    // Maintained by a database trigger (see drizzle/0001_search.sql).
    searchVector: tsvector("search_vector"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("providers_search_idx").using("gin", t.searchVector),
    index("providers_status_idx").on(t.status),
  ],
);

// Boosters (người kéo): the players who do the carries for a provider. Each has
// their own price per hour. Reviews can name the booster who carried them.
export const boosters = pgTable(
  "boosters",
  {
    id: id(),
    providerId: ref("provider_id")
      .notNull()
      .references(() => providers.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // Unique within the provider; used to filter its reviews (?nguoi-keo=<slug>).
    slug: text("slug").notNull(),
    // VND per hour; null when unknown.
    pricePerHour: integer("price_per_hour"),
    // Inactive boosters stay on old reviews but leave the provider's list.
    active: boolean("active").notNull().default(true),
    createdBy: ref("created_by").references(() => user.id, { onDelete: "set null" }),
    // Cached aggregates, kept in sync by refreshProviderStats.
    reviewCount: integer("review_count").notNull().default(0),
    ratingAvg: numeric("rating_avg", { precision: 3, scale: 2 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("boosters_provider_slug_uq").on(t.providerId, t.slug)],
);

export const providerCategories = pgTable(
  "provider_categories",
  {
    providerId: ref("provider_id")
      .notNull()
      .references(() => providers.id, { onDelete: "cascade" }),
    categoryId: ref("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.providerId, t.categoryId] })],
);

export const memberRole = pgEnum("member_role", ["owner", "staff"]);

export const providerMembers = pgTable(
  "provider_members",
  {
    providerId: ref("provider_id")
      .notNull()
      .references(() => providers.id, { onDelete: "cascade" }),
    userId: ref("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: memberRole("role").notNull().default("owner"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.providerId, t.userId] })],
);

export const claimMethod = pgEnum("claim_method", ["email", "dns", "document", "social"]);
export const claimStatus = pgEnum("claim_status", ["pending", "approved", "rejected"]);

export const claimRequests = pgTable(
  "claim_requests",
  {
    id: id(),
    providerId: ref("provider_id")
      .notNull()
      .references(() => providers.id, { onDelete: "cascade" }),
    userId: ref("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    method: claimMethod("method").notNull(),
    // What the claimant gave as proof: an email, domain, page URL, or note.
    evidence: text("evidence").notNull(),
    // Private R2 object key for an uploaded document, never served publicly.
    evidenceKey: text("evidence_key"),
    status: claimStatus("status").notNull().default("pending"),
    reviewedBy: ref("reviewed_by").references(() => user.id, { onDelete: "set null" }),
    note: text("note"),
    createdAt: createdAt(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  },
  (t) => [index("claim_requests_status_idx").on(t.status)],
);

// ---------------------------------------------------------------------------
// Reviews (posts), tags, images, discussion
// ---------------------------------------------------------------------------

export const posts = pgTable(
  "posts",
  {
    id: id(),
    providerId: ref("provider_id")
      .notNull()
      .references(() => providers.id, { onDelete: "cascade" }),
    userId: ref("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // Optional: the booster who did the carry.
    boosterId: ref("booster_id").references(() => boosters.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    // URL is /p/<provider slug>/<review slug>. Unique site-wide so a review keeps
    // its link when its provider is renamed or merged.
    slug: text("slug").notNull().unique(),
    body: text("body").notNull().default(""),
    pros: text("pros").array().notNull().default(sql`'{}'::text[]`),
    cons: text("cons").array().notNull().default(sql`'{}'::text[]`),
    rating: smallint("rating").notNull(),
    recommend: boolean("recommend").notNull(),
    helpfulCount: integer("helpful_count").notNull().default(0),
    commentCount: integer("comment_count").notNull().default(0),
    hidden: boolean("hidden").notNull().default(false),
    // Maintained by a database trigger (see drizzle/0001_search.sql).
    searchVector: tsvector("search_vector"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("posts_provider_idx").on(t.providerId, t.createdAt),
    index("posts_booster_idx").on(t.boosterId),
    index("posts_user_idx").on(t.userId),
    index("posts_created_idx").on(t.createdAt),
    index("posts_search_idx").using("gin", t.searchVector),
  ],
);

export const tagKind = pgEnum("tag_kind", ["pro", "con"]);

export const tags = pgTable(
  "tags",
  {
    id: id(),
    // Null means the tag applies to every category.
    categoryId: ref("category_id").references(() => categories.id, { onDelete: "cascade" }),
    kind: tagKind("kind").notNull(),
    label: text("label").notNull(),
  },
  (t) => [index("tags_category_idx").on(t.categoryId)],
);

export const postTags = pgTable(
  "post_tags",
  {
    postId: ref("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    tagId: ref("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.postId, t.tagId] }), index("post_tags_tag_idx").on(t.tagId)],
);

export const postImages = pgTable(
  "post_images",
  {
    id: id(),
    postId: ref("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    r2Key: text("r2_key").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    position: smallint("position").notNull().default(0),
  },
  (t) => [index("post_images_post_idx").on(t.postId)],
);

export const comments = pgTable(
  "comments",
  {
    id: id(),
    postId: ref("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    userId: ref("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    parentId: ref("parent_id"),
    body: text("body").notNull(),
    // Set when the author is a member of the reviewed provider.
    isOfficial: boolean("is_official").notNull().default(false),
    hidden: boolean("hidden").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("comments_post_idx").on(t.postId, t.createdAt)],
);

export const voteTarget = pgEnum("vote_target", ["post", "comment"]);

export const votes = pgTable(
  "votes",
  {
    userId: ref("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    targetType: voteTarget("target_type").notNull(),
    targetId: ref("target_id").notNull(),
    value: smallint("value").notNull().default(1),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.targetType, t.targetId] })],
);

export const reportTarget = pgEnum("report_target", ["post", "comment", "provider"]);
export const reportStatus = pgEnum("report_status", ["open", "resolved", "dismissed"]);

export const reports = pgTable(
  "reports",
  {
    id: id(),
    reporterId: ref("reporter_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    targetType: reportTarget("target_type").notNull(),
    targetId: ref("target_id").notNull(),
    reason: text("reason").notNull(),
    status: reportStatus("status").notNull().default("open"),
    createdAt: createdAt(),
  },
  (t) => [index("reports_status_idx").on(t.status)],
);
