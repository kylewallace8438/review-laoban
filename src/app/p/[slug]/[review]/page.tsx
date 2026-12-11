import { and, asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Suspense } from "react";
import { addComment, reportContent, toggleHelpful } from "@/app/actions";
import { db, schema } from "@/db";
import { formatDate, formatPrice, stars } from "@/lib/format";
import { providerPath, reviewPath } from "@/lib/paths";
import { imageUrl } from "@/lib/r2";
import { getSession } from "@/lib/session";
import { VerifiedBadge } from "@/components/verified-badge";
import { Notice } from "@/components/notice";

const { posts, providers, user, comments, postImages, votes, boosters } = schema;

// Review slugs are unique site-wide, so the review is found by its own slug. The
// provider part of the URL is only checked afterwards and redirected when stale
// (provider renamed, or the review moved by a merge).
async function getReview(reviewSlug: string) {
  const [row] = await db
    .select({
      post: posts,
      provider: providers,
      authorName: user.name,
      authorImage: user.image,
      booster: { name: boosters.name, slug: boosters.slug, pricePerHour: boosters.pricePerHour },
    })
    .from(posts)
    .innerJoin(providers, eq(providers.id, posts.providerId))
    .innerJoin(user, eq(user.id, posts.userId))
    .leftJoin(boosters, eq(boosters.id, posts.boosterId))
    .where(and(eq(posts.slug, reviewSlug), eq(posts.hidden, false)));
  return row ?? null;
}

export async function generateMetadata({ params }: PageProps<"/p/[slug]/[review]">): Promise<Metadata> {
  const review = await getReview((await params).review);
  if (!review) return {};
  return {
    title: `${review.post.title} · ${review.provider.name}`,
    description: review.post.body.slice(0, 160),
    alternates: { canonical: reviewPath(review.provider.slug, review.post.slug) },
  };
}

export default function ReviewPage(props: PageProps<"/p/[slug]/[review]">) {
  return (
    <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
      <ReviewContent {...props} />
    </Suspense>
  );
}

async function ReviewContent({ params, searchParams }: PageProps<"/p/[slug]/[review]">) {
  const { slug, review: reviewSlug } = await params;
  const query = await searchParams;
  const review = await getReview(reviewSlug);
  if (!review) notFound();
  const { post, provider } = review;
  if (provider.slug !== slug) permanentRedirect(reviewPath(provider.slug, post.slug));
  const id = post.id;

  const [images, thread, session] = await Promise.all([
    db.select().from(postImages).where(eq(postImages.postId, id)).orderBy(asc(postImages.position)),
    db
      .select({ c: comments, authorName: user.name })
      .from(comments)
      .innerJoin(user, eq(user.id, comments.userId))
      .where(and(eq(comments.postId, id), eq(comments.hidden, false)))
      .orderBy(asc(comments.createdAt)),
    getSession(),
  ]);
  const voted = session
    ? (
        await db
          .select()
          .from(votes)
          .where(and(eq(votes.userId, session.user.id), eq(votes.targetType, "post"), eq(votes.targetId, id)))
      ).length > 0
    : false;

  const back = reviewPath(provider.slug, post.slug);
  const topLevel = thread.filter((t) => !t.c.parentId);
  const replies = (parentId: number) => thread.filter((t) => t.c.parentId === parentId);

  return (
    <article className="space-y-6">
      {query.reported && <Notice title="Đã gửi báo cáo">Cảm ơn bạn. Quản trị viên sẽ xem xét nội dung này.</Notice>}

      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={providerPath(provider.slug)} className="font-semibold text-accent-ink hover:underline">
            {provider.name}
          </Link>
          {provider.status === "verified" && <VerifiedBadge />}
        </div>
        <h1 className="text-2xl font-bold">{post.title}</h1>
        <p className="text-sm text-muted">
          <span className="text-amber-500">{stars(post.rating)}</span> · {post.recommend ? "Nên dùng" : "Không nên dùng"} ·{" "}
          {review.authorName} · {formatDate(post.createdAt)}
        </p>
        {review.booster?.name && (
          <p className="text-sm">
            Người kéo:{" "}
            <Link href={`${providerPath(provider.slug)}?nguoi-keo=${review.booster.slug}#reviews`} className="font-medium underline">
              {review.booster.name}
            </Link>
            {review.booster.pricePerHour ? ` · ${formatPrice(review.booster.pricePerHour)}/giờ` : ""}
          </p>
        )}
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="rounded-xl border border-line p-4">
          <h2 className="mb-2 font-semibold text-good">Ưu điểm</h2>
          <ul className="space-y-1 text-sm">{post.pros.length ? post.pros.map((p, i) => <li key={i}>+ {p}</li>) : <li className="text-muted">-</li>}</ul>
        </section>
        <section className="rounded-xl border border-line p-4">
          <h2 className="mb-2 font-semibold text-bad">Nhược điểm</h2>
          <ul className="space-y-1 text-sm">{post.cons.length ? post.cons.map((c, i) => <li key={i}>− {c}</li>) : <li className="text-muted">-</li>}</ul>
        </section>
      </div>

      {post.body && <p className="whitespace-pre-line">{post.body}</p>}

      {images.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {images.map((img) => (
            <a key={img.id} href={imageUrl(img.r2Key)} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageUrl(img.r2Key)} width={img.width} height={img.height} alt="" loading="lazy" className="aspect-square w-full rounded-lg object-cover" />
            </a>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <form action={toggleHelpful}>
          <input type="hidden" name="postId" value={id} />
          <input type="hidden" name="back" value={back} />
          <button className="btn-ghost text-sm">{voted ? "👍 Đã thấy hữu ích" : "👍 Hữu ích"} ({post.helpfulCount})</button>
        </form>
        <details className="text-sm">
          <summary className="btn-ghost cursor-pointer">Báo cáo</summary>
          <form action={reportContent} className="mt-2 flex gap-2">
            <input type="hidden" name="targetType" value="post" />
            <input type="hidden" name="targetId" value={id} />
            <input type="hidden" name="back" value={back} />
            <input name="reason" placeholder="Lý do (spam, sai sự thật…)" className="input" />
            <button className="btn-ghost">Gửi</button>
          </form>
        </details>
      </div>

      <section id="comments" className="space-y-4">
        <h2 className="font-semibold">Bình luận ({topLevel.length})</h2>
        {topLevel.map(({ c, authorName }) => (
          <div key={c.id} className="space-y-2">
            <Comment authorName={authorName} isOfficial={c.isOfficial} body={c.body} createdAt={c.createdAt} />
            <div className="ml-6 space-y-2 border-l border-line pl-4">
              {replies(c.id).map((r) => (
                <Comment key={r.c.id} authorName={r.authorName} isOfficial={r.c.isOfficial} body={r.c.body} createdAt={r.c.createdAt} />
              ))}
              {session && <CommentForm postId={id} parentId={c.id} back={back} placeholder="Trả lời…" />}
            </div>
          </div>
        ))}
        {session ? (
          <CommentForm postId={id} back={back} placeholder="Viết bình luận…" />
        ) : (
          <Link href={`/sign-in?next=${encodeURIComponent(back)}`} className="text-sm underline">
            Đăng nhập để bình luận
          </Link>
        )}
      </section>
    </article>
  );
}

function Comment({ authorName, isOfficial, body, createdAt }: { authorName: string; isOfficial: boolean; body: string; createdAt: Date }) {
  return (
    <div className={`rounded-lg p-3 text-sm ${isOfficial ? "border border-accent-ink bg-card" : "bg-card"}`}>
      <div className="mb-1 text-xs text-muted">
        <span className="font-semibold text-foreground">{authorName}</span>
        {isOfficial && <span className="ml-1 text-accent-ink">✓ Phản hồi chính thức</span>} · {formatDate(createdAt)}
      </div>
      <p className="whitespace-pre-line">{body}</p>
    </div>
  );
}

function CommentForm({ postId, parentId, back, placeholder }: { postId: number; parentId?: number; back: string; placeholder: string }) {
  return (
    <form action={addComment} className="flex gap-2">
      <input type="hidden" name="postId" value={postId} />
      <input type="hidden" name="back" value={back} />
      {parentId && <input type="hidden" name="parentId" value={parentId} />}
      <input name="body" required placeholder={placeholder} className="input text-sm" />
      <button className="btn-ghost text-sm">Gửi</button>
    </form>
  );
}
