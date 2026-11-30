import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db, schema } from "@/db";
import { createPost, createProvider, createUser } from "./factories";

// Server actions run with a signed-in user and end in a redirect or refresh.
// Replace those Next.js/session pieces so the database logic runs for real.
const current = vi.hoisted(() => ({ user: null as null | { id: number; role: string } }));

class RedirectSignal extends Error {
  constructor(public url: string) {
    super(`redirect:${url}`);
  }
}

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new RedirectSignal(url);
  },
}));
vi.mock("next/cache", () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({
  requireUser: async () => {
    if (!current.user) throw new RedirectSignal("/sign-in");
    return current.user;
  },
  requireStaff: async () => {
    if (!current.user || current.user.role === "user") throw new RedirectSignal("/");
    return current.user;
  },
}));

const actions = await import("@/app/actions");

function form(fields: Record<string, string | number | (string | number)[]>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    for (const item of Array.isArray(v) ? v : [v]) fd.append(k, String(item));
  }
  return fd;
}

/** Signs in as this user for the next action calls. */
function signInAs<T extends { id: number; role: string }>(u: T) {
  current.user = u;
  return u;
}

async function redirectOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (e) {
    if (e instanceof RedirectSignal) return e.url;
    throw e;
  }
  return null;
}

const reviewFields = {
  title: "Thợ đến đúng giờ",
  body: "Chi tiết",
  rating: "4",
  recommend: "yes",
  pros: "Đúng giờ\nGiá rẻ",
  cons: "Bảo hành chậm",
};

beforeEach(() => {
  current.user = null;
});

describe("createReview", () => {
  it("creates an unclaimed provider page when the provider is new", async () => {
    const me = signInAs(await createUser());
    const url = await redirectOf(actions.createReview({}, form({ ...reviewFields, newProviderName: "Điện lạnh Mới" })));

    const [provider] = await db.select().from(schema.providers);
    const [post] = await db.select().from(schema.posts);
    // Readable URL: provider slug + review slug from the title, no ids.
    expect(url).toBe("/p/dien-lanh-moi/tho-den-dung-gio");
    expect(provider).toMatchObject({ name: "Điện lạnh Mới", slug: "dien-lanh-moi", status: "unclaimed", createdBy: me.id, reviewCount: 1 });
    expect(post.slug).toBe("tho-den-dung-gio");
    expect(post).toMatchObject({ rating: 4, recommend: true, pros: ["Đúng giờ", "Giá rẻ"], cons: ["Bảo hành chậm"] });
  });

  it("numbers clashing slugs instead of adding random characters", async () => {
    signInAs(await createUser());
    await createProvider({ name: "Điện lạnh Mới", slug: "dien-lanh-moi" });
    await redirectOf(actions.createReview({}, form({ ...reviewFields, newProviderName: "Điện lạnh Mới" })));
    const url = await redirectOf(actions.createReview({}, form({ ...reviewFields, newProviderName: "Điện lạnh mới!" })));

    const slugs = (await db.select({ slug: schema.providers.slug }).from(schema.providers)).map((r) => r.slug).sort();
    expect(slugs).toEqual(["dien-lanh-moi", "dien-lanh-moi-2", "dien-lanh-moi-3"]);
    expect(url).toBe("/p/dien-lanh-moi-3/tho-den-dung-gio-2");
  });

  it("adds to an existing provider and refreshes its stats", async () => {
    const author = await createUser();
    signInAs(author);
    const p = await createProvider();
    await createPost(p.id, author.id, { rating: 2, recommend: false });

    await redirectOf(actions.createReview({}, form({ ...reviewFields, providerId: p.id })));
    const [after] = await db.select().from(schema.providers).where(eq(schema.providers.id, p.id));
    expect(after.reviewCount).toBe(2);
    expect(after.ratingAvg).toBe("3.00");
    expect(after.recommendPct).toBe(50);
  });

  it("stores the picked quick tags", async () => {
    signInAs(await createUser());
    const p = await createProvider();
    const [tag] = await db.insert(schema.tags).values({ label: "Đúng giờ", kind: "pro" }).returning();

    await redirectOf(actions.createReview({}, form({ ...reviewFields, providerId: p.id, tagIds: [tag.id] })));
    expect(await db.select().from(schema.postTags)).toHaveLength(1);
  });

  it("stops a provider's staff from reviewing their own business", async () => {
    const owner = await createUser();
    signInAs(owner);
    const p = await createProvider({ status: "verified" });
    await db.insert(schema.providerMembers).values({ providerId: p.id, userId: owner.id });

    const result = await actions.createReview({}, form({ ...reviewFields, providerId: p.id }));
    expect(result.error).toMatch(/chính mình/);
    expect(await db.select().from(schema.posts)).toHaveLength(0);
  });

  it("rejects a too-short title", async () => {
    signInAs(await createUser());
    const result = await actions.createReview({}, form({ ...reviewFields, title: "Hi", newProviderName: "X Y" }));
    expect(result.error).toBe("Tiêu đề quá ngắn");
  });

  it("limits each user to 5 reviews a day", async () => {
    const user = await createUser();
    signInAs(user);
    const p = await createProvider();
    for (let i = 0; i < 5; i++) await createPost(p.id, user.id);

    const result = await actions.createReview({}, form({ ...reviewFields, providerId: p.id }));
    expect(result.error).toMatch(/quá nhiều/);
  });

  it("requires sign-in", async () => {
    expect(await redirectOf(actions.createReview({}, form(reviewFields)))).toBe("/sign-in");
  });
});

describe("comments and votes", () => {
  it("marks comments from provider staff as official replies", async () => {
    const reviewer = await createUser();
    const owner = await createUser();
    const p = await createProvider({ status: "verified" });
    await db.insert(schema.providerMembers).values({ providerId: p.id, userId: owner.id });
    const post = await createPost(p.id, reviewer.id);

    signInAs(reviewer);
    await actions.addComment(form({ postId: post.id, body: "Mình cũng gặp vậy" }));
    signInAs(owner);
    await actions.addComment(form({ postId: post.id, body: "Cảm ơn góp ý" }));

    const rows = await db.select().from(schema.comments).orderBy(schema.comments.createdAt);
    expect(rows.map((c) => [c.body, c.isOfficial])).toEqual([
      ["Mình cũng gặp vậy", false],
      ["Cảm ơn góp ý", true],
    ]);
    const [after] = await db.select().from(schema.posts).where(eq(schema.posts.id, post.id));
    expect(after.commentCount).toBe(2);
  });

  it("toggles the helpful vote on and off", async () => {
    const user = await createUser();
    const p = await createProvider();
    const post = await createPost(p.id, user.id);
    signInAs(user);

    await actions.toggleHelpful(form({ postId: post.id }));
    let [row] = await db.select().from(schema.posts).where(eq(schema.posts.id, post.id));
    expect(row.helpfulCount).toBe(1);

    await actions.toggleHelpful(form({ postId: post.id }));
    [row] = await db.select().from(schema.posts).where(eq(schema.posts.id, post.id));
    expect(row.helpfulCount).toBe(0);
    expect(await db.select().from(schema.votes)).toHaveLength(0);
  });
});

describe("claiming a provider page", () => {
  it("records the claim and marks the page pending", async () => {
    signInAs(await createUser());
    const p = await createProvider({ slug: "tiem-a" });

    const url = await redirectOf(
      actions.submitClaim({}, form({ slug: "tiem-a", method: "email", evidence: "chu@tiem-a.vn" })),
    );
    expect(url).toBe("/p/tiem-a?claimed=1");
    const [claim] = await db.select().from(schema.claimRequests);
    expect(claim).toMatchObject({ providerId: p.id, method: "email", evidence: "chu@tiem-a.vn", status: "pending" });
    const [after] = await db.select().from(schema.providers);
    expect(after.status).toBe("pending");
  });

  it("refuses to claim an already verified page", async () => {
    signInAs(await createUser());
    await createProvider({ slug: "da-xac-minh", status: "verified" });
    const result = await actions.submitClaim({}, form({ slug: "da-xac-minh", method: "email", evidence: "x@y.vn" }));
    expect(result.error).toMatch(/đã được xác minh/);
  });

  it("approval makes the claimant owner and verifies the page", async () => {
    const claimant = await createUser();
    const p = await createProvider({ status: "pending" });
    const [claim] = await db
      .insert(schema.claimRequests)
      .values({ providerId: p.id, userId: claimant.id, method: "dns", evidence: "tiem-a.vn" })
      .returning();

    signInAs(await createUser({ role: "admin" }));
    await actions.reviewClaim(form({ claimId: claim.id, decision: "approve" }));

    const [after] = await db.select().from(schema.providers);
    expect(after.status).toBe("verified");
    expect(after.verifiedAt).not.toBeNull();
    expect(await db.select().from(schema.providerMembers)).toEqual([
      expect.objectContaining({ providerId: p.id, userId: claimant.id, role: "owner" }),
    ]);
  });

  it("rejecting the last pending claim returns the page to unclaimed", async () => {
    const claimant = await createUser();
    const p = await createProvider({ status: "pending" });
    const [claim] = await db
      .insert(schema.claimRequests)
      .values({ providerId: p.id, userId: claimant.id, method: "email", evidence: "x@y.vn" })
      .returning();

    signInAs(await createUser({ role: "mod" }));
    await actions.reviewClaim(form({ claimId: claim.id, decision: "reject", note: "Không khớp tên miền" }));

    const [after] = await db.select().from(schema.providers);
    expect(after.status).toBe("unclaimed");
    const [c] = await db.select().from(schema.claimRequests);
    expect(c).toMatchObject({ status: "rejected", note: "Không khớp tên miền" });
  });

  it("only staff can review claims", async () => {
    signInAs(await createUser());
    expect(await redirectOf(actions.reviewClaim(form({ claimId: 1, decision: "approve" })))).toBe("/");
  });

  it("only members can edit the provider profile", async () => {
    const p = await createProvider({ slug: "tiem-b" });
    const me = signInAs(await createUser());
    await redirectOf(actions.updateProviderProfile(form({ slug: "tiem-b", servicesText: "Hack" })));
    let [after] = await db.select().from(schema.providers).where(eq(schema.providers.id, p.id));
    expect(after.servicesText).toBeNull();

    await db.insert(schema.providerMembers).values({ providerId: p.id, userId: me.id });
    await redirectOf(actions.updateProviderProfile(form({ slug: "tiem-b", servicesText: "Cắt tóc", areas: "Hà Nội\nHải Phòng" })));
    [after] = await db.select().from(schema.providers).where(eq(schema.providers.id, p.id));
    expect(after.servicesText).toBe("Cắt tóc");
    expect(after.areas).toEqual(["Hà Nội", "Hải Phòng"]);
  });
});

describe("moderation", () => {
  it("merging moves reviews to the main page and updates both pages' stats", async () => {
    const user = await createUser();
    const main = await createProvider({ slug: "viettel" });
    const dup = await createProvider({ slug: "viettel-internet" });
    await createPost(main.id, user.id, { rating: 5 });
    await createPost(dup.id, user.id, { rating: 3 });

    signInAs(await createUser({ role: "admin" }));
    const url = await redirectOf(actions.mergeProviders(form({ fromSlug: "viettel-internet", intoSlug: "viettel" })));
    expect(url).toBe("/admin?merge=ok");

    const providers = await db.select().from(schema.providers).orderBy(schema.providers.slug);
    const [m, d] = providers;
    expect(m).toMatchObject({ slug: "viettel", reviewCount: 2, ratingAvg: "4.00" });
    expect(d).toMatchObject({ slug: "viettel-internet", mergedIntoId: main.id, reviewCount: 0 });
  });

  it("hiding a reported review removes it from the provider's stats", async () => {
    const user = await createUser();
    const p = await createProvider();
    const post = await createPost(p.id, user.id, { rating: 1 });
    await createPost(p.id, user.id, { rating: 5 });
    signInAs(user);
    await redirectOf(actions.reportContent(form({ targetType: "post", targetId: post.id, reason: "Spam", back: "/x" })));
    const [report] = await db.select().from(schema.reports);
    expect(report).toMatchObject({ targetId: post.id, reason: "Spam", status: "open" });

    signInAs(await createUser({ role: "admin" }));
    await actions.resolveReport(form({ reportId: report.id, decision: "hide" }));

    const [hidden] = await db.select().from(schema.posts).where(eq(schema.posts.id, post.id));
    expect(hidden.hidden).toBe(true);
    const [after] = await db.select().from(schema.providers);
    expect(after).toMatchObject({ reviewCount: 1, ratingAvg: "5.00" });
  });

  it("dismissing a report leaves the content alone", async () => {
    const user = await createUser();
    const p = await createProvider();
    const post = await createPost(p.id, user.id);
    const [report] = await db
      .insert(schema.reports)
      .values({ reporterId: user.id, targetType: "post", targetId: post.id, reason: "Không thích" })
      .returning();

    signInAs(await createUser({ role: "admin" }));
    await actions.resolveReport(form({ reportId: report.id, decision: "dismiss" }));

    const [r] = await db.select().from(schema.reports).where(and(eq(schema.reports.id, report.id)));
    expect(r.status).toBe("dismissed");
    const [still] = await db.select().from(schema.posts);
    expect(still.hidden).toBe(false);
  });
});
