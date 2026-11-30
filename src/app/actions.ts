"use server";

import { and, count, eq, gte, inArray, sql } from "drizzle-orm";
import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { lines } from "@/lib/format";
import { reviewPath } from "@/lib/paths";
import { findProviderBySlug, isProviderMember, refreshProviderStats } from "@/lib/providers";
import { MAX_IMAGE_BYTES, MAX_IMAGES_PER_POST, uploadReviewImage, uploadsEnabled } from "@/lib/r2";
import { requireStaff, requireUser } from "@/lib/session";
import { insertWithSlug } from "@/lib/slugs";
import { verifyTurnstile } from "@/lib/turnstile";

const { posts, providers, postImages, postTags, comments, votes, reports, claimRequests, providerMembers, providerCategories } =
  schema;

const MAX_REVIEWS_PER_DAY = 5;

export type FormState = { error?: string };

/** Reads a positive integer id from a form field; null when missing or malformed. */
function formId(formData: FormData, key: string) {
  const n = Number(formData.get(key));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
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
    if (!p) return { error: "Không tìm thấy nhà cung cấp." };
    if (await isProviderMember(p.id, user.id)) {
      return { error: "Bạn không thể review dịch vụ của chính mình." };
    }
    provider = p;
  } else {
    const name = String(formData.get("newProviderName") ?? "").trim().slice(0, 120);
    if (name.length < 2) return { error: "Hãy nhập tên dịch vụ / nhà cung cấp." };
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

  const post = await insertWithSlug(posts, parsed.data.title, async (slug) => {
    const [created] = await db
      .insert(posts)
      .values({
        providerId: provider.id,
        userId: user.id,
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

  const [post] = await db.select({ providerId: posts.providerId }).from(posts).where(eq(posts.id, postId));
  if (!post) return;
  const isOfficial = await isProviderMember(post.providerId, user.id);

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

export async function submitClaim(_prev: FormState, formData: FormData): Promise<FormState> {
  const slug = String(formData.get("slug"));
  const user = await requireUser(`/claim/${slug}`);
  const provider = await findProviderBySlug(slug);
  if (!provider) return { error: "Không tìm thấy trang." };
  if (provider.status === "verified") return { error: "Trang này đã được xác minh." };

  const method = z.enum(["email", "dns", "document", "social"]).safeParse(formData.get("method"));
  const evidence = String(formData.get("evidence") ?? "").trim().slice(0, 1000);
  if (!method.success || evidence.length < 3) return { error: "Hãy chọn cách xác minh và nhập bằng chứng." };

  await db.insert(claimRequests).values({ providerId: provider.id, userId: user.id, method: method.data, evidence });
  await db.update(providers).set({ status: "pending" }).where(eq(providers.id, provider.id));
  revalidatePath(`/p/${provider.slug}`);
  redirect(`/p/${provider.slug}?claimed=1`);
}

export async function updateProviderProfile(formData: FormData) {
  const slug = String(formData.get("slug"));
  const user = await requireUser(`/p/${slug}/edit`);
  const provider = await findProviderBySlug(slug);
  if (!provider || !(await isProviderMember(provider.id, user.id))) redirect(`/p/${slug}`);

  const text = (k: string, max: number) => String(formData.get(k) ?? "").trim().slice(0, max) || null;
  await db
    .update(providers)
    .set({
      description: text("description", 3000),
      servicesText: text("servicesText", 3000),
      website: text("website", 300),
      contact: text("contact", 300),
      areas: lines(formData.get("areas"), 20),
    })
    .where(eq(providers.id, provider.id));
  revalidatePath(`/p/${provider.slug}`);
  redirect(`/p/${provider.slug}`);
}

// ---------------------------------------------------------------------------
// Admin / moderation
// ---------------------------------------------------------------------------

export async function reviewClaim(formData: FormData) {
  const admin = await requireStaff();
  const claimId = formId(formData, "claimId");
  if (!claimId) return;
  const approve = formData.get("decision") === "approve";
  const note = String(formData.get("note") ?? "").trim() || null;

  await db.transaction(async (tx) => {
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
    await tx.update(posts).set({ providerId: into.id }).where(eq(posts.providerId, from.id));
    await tx.update(providers).set({ mergedIntoId: into.id }).where(eq(providers.id, from.id));
  });
  await refreshProviderStats(into.id);
  await refreshProviderStats(from.id);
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
      if (post) await refreshProviderStats(post.providerId);
    } else if (report.targetType === "comment") {
      await db.update(comments).set({ hidden: true }).where(eq(comments.id, report.targetId));
    }
  }
  refresh();
}
