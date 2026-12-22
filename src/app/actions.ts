"use server";

import { and, count, eq, gte, inArray, sql } from "drizzle-orm";
import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { refreshAiSummary } from "@/lib/ai-summary";
import { lines, parsePrice } from "@/lib/format";
import { providerPath, reviewPath } from "@/lib/paths";
import {
  createBooster,
  findManagedProviderWithSameName,
  findProviderBySlug,
  findProviderWithSameName,
  isProviderMember,
  otherManagedProvider,
  refreshProviderStats,
} from "@/lib/providers";
import { MAX_IMAGE_BYTES, MAX_IMAGES_PER_POST, uploadReviewImage, uploadsEnabled } from "@/lib/r2";
import { requireStaff, requireUser } from "@/lib/session";
import { nextFreeSlug } from "@/lib/slug";
import { parseBasePrice, parseContacts } from "@/lib/provider-form";
import { insertWithSlug } from "@/lib/slugs";
import { verifyTurnstile } from "@/lib/turnstile";

const {
  posts,
  providers,
  boosters,
  postImages,
  postTags,
  comments,
  votes,
  reports,
  claimRequests,
  providerMembers,
  providerCategories,
} = schema;

const MAX_REVIEWS_PER_DAY = 5;

export type FormState = { error?: string };

/** Reads a positive integer id from a form field; null when missing or malformed. */
function formId(formData: FormData, key: string) {
  const n = Number(formData.get(key));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Regenerates the provider's AI pros/cons summary after the response is sent, if it's stale. */
function refreshSummaryLater(providerId: number) {
  after(() => refreshAiSummary(providerId).catch((e) => console.warn("[ai-summary]", e)));
}

/** Verified members of the provider, and moderators/admins. */
async function canManageProvider(providerId: number, user: { id: number; role: string }) {
  return user.role === "admin" || user.role === "mod" || (await isProviderMember(providerId, user.id));
}

/** Same-site path to return to after sign-in, sent by forms as `back`. */
function formBack(formData: FormData) {
  const back = String(formData.get("back") ?? "/");
  return back.startsWith("/") && !back.startsWith("//") ? back : "/";
}

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

const reviewSchema = z.object({
  title: z.string().trim().min(5, "Tiêu đề quá ngắn").max(150),
  body: z.string().trim().max(10_000),
  rating: z.coerce.number().int().min(1).max(5),
  recommend: z.enum(["yes", "no"]),
});

export async function createReview(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser("/write");

  if (!(await verifyTurnstile(formData))) return { error: "Xác minh chống spam thất bại, thử lại." };

  const parsed = reviewSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const pros = lines(formData.get("pros"));
  const cons = lines(formData.get("cons"));
  const tagIds = formData
    .getAll("tagIds")
    .map(Number)
    .filter((n) => Number.isSafeInteger(n) && n > 0)
    .slice(0, 10);
  const images = formData
    .getAll("images")
    .filter((f): f is File => f instanceof File && f.size > 0)
    .slice(0, MAX_IMAGES_PER_POST);
  if (images.some((f) => f.size > MAX_IMAGE_BYTES || !f.type.startsWith("image/"))) {
    return { error: "Mỗi ảnh phải là file ảnh và nhỏ hơn 5 MB." };
  }
  if (images.length > 0 && !uploadsEnabled) return { error: "Chưa bật tải ảnh lên." };

  const [{ value: todayCount }] = await db
    .select({ value: count() })
    .from(posts)
    .where(and(eq(posts.userId, user.id), gte(posts.createdAt, sql`now() - interval '1 day'`)));
  if (todayCount >= MAX_REVIEWS_PER_DAY) return { error: "Bạn đã đăng quá nhiều review hôm nay." };

  // Resolve the provider, creating an unclaimed page when it doesn't exist yet.
  const pickedId = formId(formData, "providerId");
  let provider: { id: number; slug: string };
  if (pickedId) {
    const [p] = await db.select({ id: providers.id, slug: providers.slug }).from(providers).where(eq(providers.id, pickedId));
    if (!p) return { error: "Không tìm thấy nơi cung cấp." };
    if (await isProviderMember(p.id, user.id)) {
      return { error: "Bạn không thể review dịch vụ của chính mình." };
    }
    provider = p;
  } else {
    const name = String(formData.get("newProviderName") ?? "").trim().slice(0, 120);
    if (name.length < 2) return { error: "Hãy nhập tên nơi cung cấp dịch vụ kéo." };
    // Typing their own page's name instead of picking it would open a duplicate page and review that.
    if (await findManagedProviderWithSameName(user.id, name)) {
      return { error: "Bạn không thể review dịch vụ của chính mình." };
    }
    const categoryId = formId(formData, "categoryId");
    provider = await insertWithSlug(providers, name, async (slug) => {
      const [created] = await db
        .insert(providers)
        .values({ name, slug, createdBy: user.id })
        .returning({ id: providers.id, slug: providers.slug });
      return created;
    });
    if (categoryId) {
      await db.insert(providerCategories).values({ providerId: provider.id, categoryId }).onConflictDoNothing();
    }
  }

  // Optional booster: one already listed under this provider, or a new one.
  let boosterId: number | null = null;
  const pickedBooster = formId(formData, "boosterId");
  const newBoosterName = String(formData.get("newBoosterName") ?? "").trim().slice(0, 60);
  if (pickedBooster) {
    const [b] = await db
      .select({ id: boosters.id })
      .from(boosters)
      .where(and(eq(boosters.id, pickedBooster), eq(boosters.providerId, provider.id)));
    if (!b) return { error: "Người kéo không thuộc nơi cung cấp này." };
    boosterId = b.id;
  } else if (newBoosterName) {
    if (newBoosterName.length < 2) return { error: "Tên người kéo quá ngắn." };
    const rawPrice = formData.get("newBoosterPrice");
    const pricePerHour = parsePrice(rawPrice);
    if (String(rawPrice ?? "").trim() && pricePerHour == null) {
      return { error: "Giá/giờ không hợp lệ. Ví dụ: 120000 hoặc 120k." };
    }
    boosterId = (await createBooster(provider.id, { name: newBoosterName, pricePerHour, createdBy: user.id })).id;
  }

  const post = await insertWithSlug(posts, parsed.data.title, async (slug) => {
    const [created] = await db
      .insert(posts)
      .values({
        providerId: provider.id,
        userId: user.id,
        boosterId,
        title: parsed.data.title,
        slug,
        body: parsed.data.body,
        rating: parsed.data.rating,
        recommend: parsed.data.recommend === "yes",
        pros,
        cons,
      })
      .returning({ id: posts.id, slug: posts.slug });
    return created;
  });

  if (tagIds.length > 0) {
    await db
      .insert(postTags)
      .values(tagIds.map((tagId) => ({ postId: post.id, tagId })))
      .onConflictDoNothing();
  }

  for (const [i, file] of images.entries()) {
    const img = await uploadReviewImage(file, post.id, i);
    await db.insert(postImages).values({ postId: post.id, r2Key: img.key, width: img.width, height: img.height, position: i });
  }

  await refreshProviderStats(provider.id);
  refreshSummaryLater(provider.id);
  revalidatePath("/", "layout");
  redirect(reviewPath(provider.slug, post.slug));
}

// ---------------------------------------------------------------------------
// Discussion
// ---------------------------------------------------------------------------

export async function addComment(formData: FormData) {
  const user = await requireUser(formBack(formData));
  const postId = formId(formData, "postId");
  const body = String(formData.get("body") ?? "").trim().slice(0, 3000);
  if (!postId || !body) return;
  const parentId = formId(formData, "parentId");

  const [post] = await db
    .select({ providerId: posts.providerId, providerStatus: providers.status })
    .from(posts)
    .innerJoin(providers, eq(providers.id, posts.providerId))
    .where(eq(posts.id, postId));
  if (!post) return;
  // Only members of a verified page answer as the business; a page waiting for review doesn't yet.
  const isOfficial = post.providerStatus === "verified" && (await isProviderMember(post.providerId, user.id));

  await db.insert(comments).values({ postId, userId: user.id, body, parentId, isOfficial });
  await db.update(posts).set({ commentCount: sql`${posts.commentCount} + 1` }).where(eq(posts.id, postId));
  refresh();
}

export async function toggleHelpful(formData: FormData) {
  const user = await requireUser(formBack(formData));
  const postId = formId(formData, "postId");
  if (!postId) return;
  const key = and(eq(votes.userId, user.id), eq(votes.targetType, "post"), eq(votes.targetId, postId));

  const removed = await db.delete(votes).where(key).returning();
  if (removed.length === 0) {
    await db.insert(votes).values({ userId: user.id, targetType: "post", targetId: postId });
  }
  await db
    .update(posts)
    .set({ helpfulCount: sql`${posts.helpfulCount} + ${removed.length === 0 ? 1 : -1}` })
    .where(eq(posts.id, postId));
  refresh();
}

export async function reportContent(formData: FormData) {
  const targetType = z.enum(["post", "comment", "provider"]).parse(formData.get("targetType"));
  const back = formBack(formData);
  const user = await requireUser(back);
  const targetId = formId(formData, "targetId");
  if (!targetId) redirect(back);
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 500) || "Không rõ lý do";
  await db.insert(reports).values({ reporterId: user.id, targetType, targetId, reason });
  redirect(`${back}?reported=1`);
}

// ---------------------------------------------------------------------------
// Verified accounts: claiming and managing a provider page
// ---------------------------------------------------------------------------

const claimMethodSchema = z.enum(["email", "dns", "document", "social"]);

const ONE_PAGE_ERROR = "Mỗi tài khoản chỉ có 1 trang dịch vụ, và bạn đã có trang của mình.";

export async function submitClaim(_prev: FormState, formData: FormData): Promise<FormState> {
  const slug = String(formData.get("slug"));
  const user = await requireUser(`/claim/${slug}`);
  const provider = await findProviderBySlug(slug);
  if (!provider) return { error: "Không tìm thấy trang." };
  if (provider.status === "verified") return { error: "Trang này đã được xác minh." };
  if (await otherManagedProvider(user.id, provider.id)) return { error: ONE_PAGE_ERROR };

  const method = claimMethodSchema.safeParse(formData.get("method"));
  const evidence = String(formData.get("evidence") ?? "").trim().slice(0, 1000);
  if (!method.success || evidence.length < 3) return { error: "Hãy chọn cách xác minh và nhập bằng chứng." };

  await db.insert(claimRequests).values({ providerId: provider.id, userId: user.id, method: method.data, evidence });
  await db.update(providers).set({ status: "pending" }).where(eq(providers.id, provider.id));
  revalidatePath(`/p/${provider.slug}`);
  redirect(`/p/${provider.slug}?claimed=1`);
}


export type CreateProviderState = FormState & { existing?: { name: string; slug: string; status: string } };

/**
 * A carry business creates its own page from /nha-cung-cap: the user becomes its owner right away
 * (edit the profile, add boosters), and the page waits as "pending" until an admin verifies it.
 * No proof is asked for here. TODO: notify admins of new pages (not built yet).
 */
export async function createProviderPage(_prev: CreateProviderState, formData: FormData): Promise<CreateProviderState> {
  const user = await requireUser("/nha-cung-cap/tao-trang");
  const text = (k: string, max: number) => String(formData.get(k) ?? "").trim().slice(0, max);

  const name = text("name", 120);
  if (name.length < 2) return { error: "Hãy nhập tên dịch vụ." };
  const contacts = parseContacts(formData);
  if (contacts.length === 0) return { error: "Hãy thêm ít nhất một cách liên hệ (Zalo, Discord, hotline…)." };
  const price = parseBasePrice(formData);
  if (!price.ok) return { error: price.error };
  const existing = await findProviderWithSameName(name);
  if (existing) {
    return { error: "Đã có trang dịch vụ trùng tên.", existing };
  }

  const own = await otherManagedProvider(user.id);
  if (own) return { error: ONE_PAGE_ERROR };

  const provider = await insertWithSlug(providers, name, async (slug) => {
    const [created] = await db
      .insert(providers)
      .values({
        name,
        slug,
        status: "pending",
        createdBy: user.id,
        contacts,
        basePrice: price.basePrice,
        basePriceUnit: price.basePriceUnit,
        servicesText: text("servicesText", 3000) || null,
        description: text("description", 3000) || null,
        areas: lines(formData.get("areas"), 20),
      })
      .returning({ id: providers.id, slug: providers.slug });
    return created;
  });
  try {
    await db.insert(providerMembers).values({ providerId: provider.id, userId: user.id, role: "owner" });
  } catch (e) {
    await db.delete(providers).where(eq(providers.id, provider.id));
    throw e;
  }

  revalidatePath("/dich-vu");
  redirect(`${providerPath(provider.slug)}?created=1`);
}

export async function updateProviderProfile(formData: FormData) {
  const slug = String(formData.get("slug"));
  const user = await requireUser(`/p/${slug}/edit`);
  const provider = await findProviderBySlug(slug);
  if (!provider || !(await isProviderMember(provider.id, user.id))) redirect(`/p/${slug}`);

  const price = parseBasePrice(formData);
  if (!price.ok) redirect(`/p/${provider.slug}/edit?loi=gia`);

  const text = (k: string, max: number) => String(formData.get(k) ?? "").trim().slice(0, max) || null;
  await db
    .update(providers)
    .set({
      description: text("description", 3000),
      servicesText: text("servicesText", 3000),
      website: text("website", 300),
      contacts: parseContacts(formData),
      basePrice: price.basePrice,
      basePriceUnit: price.basePriceUnit,
      areas: lines(formData.get("areas"), 20),
    })
    .where(eq(providers.id, provider.id));
  revalidatePath(`/p/${provider.slug}`);
  redirect(`/p/${provider.slug}`);
}

// ---------------------------------------------------------------------------
// Boosters (người kéo): managed by the provider's verified members and staff
// ---------------------------------------------------------------------------

export async function addBooster(_prev: FormState, formData: FormData): Promise<FormState> {
  const slug = String(formData.get("slug"));
  const user = await requireUser(`/p/${slug}/edit`);
  const provider = await findProviderBySlug(slug);
  if (!provider || !(await canManageProvider(provider.id, user))) return { error: "Bạn không quản lý trang này." };

  const name = String(formData.get("name") ?? "").trim().slice(0, 60);
  if (name.length < 2) return { error: "Hãy nhập tên người kéo." };
  const rawPrice = formData.get("pricePerHour");
  const pricePerHour = parsePrice(rawPrice);
  if (String(rawPrice ?? "").trim() && pricePerHour == null) return { error: "Giá/giờ không hợp lệ. Ví dụ: 120000 hoặc 120k." };

  await createBooster(provider.id, { name, pricePerHour, createdBy: user.id });
  await refreshProviderStats(provider.id);
  revalidatePath(providerPath(provider.slug));
  refresh();
  return {};
}

/** Changes a booster's name or price, or removes it from the list (old reviews keep it). */
export async function updateBooster(formData: FormData) {
  const user = await requireUser("/");
  const boosterId = formId(formData, "boosterId");
  if (!boosterId) return;
  const [booster] = await db.select().from(boosters).where(eq(boosters.id, boosterId));
  if (!booster || !(await canManageProvider(booster.providerId, user))) return;

  if (formData.get("intent") === "remove") {
    await db.update(boosters).set({ active: false }).where(eq(boosters.id, boosterId));
  } else {
    const name = String(formData.get("name") ?? "").trim().slice(0, 60);
    const rawPrice = formData.get("pricePerHour");
    const pricePerHour = parsePrice(rawPrice);
    await db
      .update(boosters)
      .set({
        ...(name.length >= 2 ? { name } : {}),
        // An empty field clears the price; an unreadable one leaves it unchanged.
        ...(String(rawPrice ?? "").trim() === "" ? { pricePerHour: null } : pricePerHour != null ? { pricePerHour } : {}),
      })
      .where(eq(boosters.id, boosterId));
  }
  await refreshProviderStats(booster.providerId);
  refresh();
}

/** Staff: regenerate a provider's AI summary now. */
export async function regenerateAiSummary(formData: FormData) {
  await requireStaff();
  const provider = await findProviderBySlug(String(formData.get("slug")));
  if (!provider) return;
  await refreshAiSummary(provider.id, { force: true });
  refresh();
}

// ---------------------------------------------------------------------------
// Admin / moderation
// ---------------------------------------------------------------------------

export async function reviewClaim(formData: FormData) {
  const admin = await requireStaff();
  const claimId = formId(formData, "claimId");
  if (!claimId) return;
  let approve = formData.get("decision") === "approve";
  let note = String(formData.get("note") ?? "").trim() || null;

  await db.transaction(async (tx) => {
    // The claimant may have created or been given another page since sending the claim: one page per account.
    if (approve) {
      const [pending] = await tx.select().from(claimRequests).where(eq(claimRequests.id, claimId));
      if (pending && (await otherManagedProvider(pending.userId, pending.providerId, tx))) {
        approve = false;
        note = "Tài khoản này đã có trang dịch vụ khác (mỗi tài khoản chỉ có 1 trang).";
      }
    }
    const [claim] = await tx
      .update(claimRequests)
      .set({ status: approve ? "approved" : "rejected", reviewedBy: admin.id, reviewedAt: new Date(), note })
      .where(and(eq(claimRequests.id, claimId), eq(claimRequests.status, "pending")))
      .returning();
    if (!claim) return;
    if (approve) {
      await tx
        .insert(providerMembers)
        .values({ providerId: claim.providerId, userId: claim.userId, role: "owner" })
        .onConflictDoNothing();
      await tx.update(providers).set({ status: "verified", verifiedAt: new Date() }).where(eq(providers.id, claim.providerId));
    } else {
      const [stillPending] = await tx
        .select({ value: count() })
        .from(claimRequests)
        .where(and(eq(claimRequests.providerId, claim.providerId), eq(claimRequests.status, "pending")));
      if (stillPending.value === 0) {
        await tx
          .update(providers)
          .set({ status: "unclaimed" })
          .where(and(eq(providers.id, claim.providerId), eq(providers.status, "pending")));
      }
    }
  });
  refresh();
}

/** Moves every review from a duplicate provider page into the main one. */
export async function mergeProviders(formData: FormData) {
  await requireStaff();
  const fromSlug = String(formData.get("fromSlug") ?? "").trim();
  const intoSlug = String(formData.get("intoSlug") ?? "").trim();
  if (!fromSlug || !intoSlug || fromSlug === intoSlug) redirect("/admin?merge=invalid");

  const rows = await db.select().from(providers).where(inArray(providers.slug, [fromSlug, intoSlug]));
  const from = rows.find((r) => r.slug === fromSlug);
  const into = rows.find((r) => r.slug === intoSlug);
  if (!from || !into) redirect("/admin?merge=notfound");

  await db.transaction(async (tx) => {
    // Boosters move too; a slug already used on the main page gets a number.
    const taken = (await tx.select({ slug: boosters.slug }).from(boosters).where(eq(boosters.providerId, into.id))).map(
      (b) => b.slug,
    );
    for (const b of await tx.select().from(boosters).where(eq(boosters.providerId, from.id))) {
      const slug = nextFreeSlug(b.slug, taken);
      taken.push(slug);
      await tx.update(boosters).set({ providerId: into.id, slug }).where(eq(boosters.id, b.id));
    }
    await tx.update(posts).set({ providerId: into.id }).where(eq(posts.providerId, from.id));
    await tx.update(providers).set({ mergedIntoId: into.id }).where(eq(providers.id, from.id));
  });
  await refreshProviderStats(into.id);
  await refreshProviderStats(from.id);
  refreshSummaryLater(into.id);
  revalidatePath("/", "layout");
  redirect("/admin?merge=ok");
}

export async function resolveReport(formData: FormData) {
  await requireStaff();
  const reportId = formId(formData, "reportId");
  if (!reportId) return;
  const hide = formData.get("decision") === "hide";

  const [report] = await db
    .update(reports)
    .set({ status: hide ? "resolved" : "dismissed" })
    .where(eq(reports.id, reportId))
    .returning();
  if (report && hide) {
    if (report.targetType === "post") {
      const [post] = await db.update(posts).set({ hidden: true }).where(eq(posts.id, report.targetId)).returning();
      if (post) {
        await refreshProviderStats(post.providerId);
        refreshSummaryLater(post.providerId);
      }
    } else if (report.targetType === "comment") {
      await db.update(comments).set({ hidden: true }).where(eq(comments.id, report.targetId));
    }
  }
  refresh();
}
