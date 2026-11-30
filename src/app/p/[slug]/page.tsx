import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ReviewCard } from "@/components/review-card";
import { findProviderBySlug, isProviderMember } from "@/lib/providers";
import { providerReviews, topTags, type ReviewSort } from "@/lib/queries";
import { getSession } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/p/[slug]">): Promise<Metadata> {
  const provider = await findProviderBySlug((await params).slug);
  if (!provider) return {};
  return {
    title: `${provider.name}: review, ưu nhược điểm`,
    description: provider.servicesText?.slice(0, 160) ?? `Review thật về ${provider.name}`,
  };
}

export default function ProviderPage(props: PageProps<"/p/[slug]">) {
  return (
    <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
      <ProviderContent {...props} />
    </Suspense>
  );
}

const SORTS: { key: ReviewSort; label: string }[] = [
  { key: "newest", label: "Mới nhất" },
  { key: "helpful", label: "Hữu ích nhất" },
  { key: "lowest", label: "Điểm thấp nhất" },
];

async function ProviderContent({ params, searchParams }: PageProps<"/p/[slug]">) {
  const { slug } = await params;
  const query = await searchParams;
  const provider = await findProviderBySlug(slug);
  if (!provider) notFound();
  if (provider.slug !== slug) redirect(`/p/${provider.slug}`);

  const sort = (SORTS.find((s) => s.key === query.sort)?.key ?? "newest") as ReviewSort;
  const [reviews, tags, session] = await Promise.all([providerReviews(provider.id, sort), topTags(provider.id), getSession()]);
  const isMember = session ? await isProviderMember(provider.id, session.user.id) : false;

  return (
    <div className="space-y-6">
      {query.claimed && (
        <p className="rounded-lg bg-card p-3 text-sm">Đã gửi yêu cầu xác minh. Quản trị viên sẽ kiểm tra sớm.</p>
      )}

      <header className="space-y-1">
        <h1 className="text-2xl font-bold">
          {provider.name}{" "}
          {provider.status === "verified" ? (
            <span className="text-base text-accent">✓ Đã xác minh</span>
          ) : (
            <span className="text-base font-normal text-muted">· Chưa xác minh</span>
          )}
        </h1>
        <p className="text-muted">
          {provider.ratingAvg ? `★ ${Number(provider.ratingAvg).toFixed(1)}` : "Chưa có đánh giá"} · {provider.reviewCount}{" "}
          review{provider.recommendPct !== null && ` · ${provider.recommendPct}% nên dùng`}
        </p>
        <p className="text-sm text-muted">
          {[provider.areas.join(", "), provider.website, provider.contact].filter(Boolean).join(" · ")}
        </p>
        <div className="flex gap-2 pt-2">
          <Link href={`/write?provider=${provider.slug}`} className="btn">
            Viết review
          </Link>
          {isMember && (
            <Link href={`/p/${provider.slug}/edit`} className="btn-ghost">
              Sửa thông tin
            </Link>
          )}
          {provider.status === "unclaimed" && (
            <Link href={`/claim/${provider.slug}`} className="btn-ghost">
              Đây là doanh nghiệp của bạn?
            </Link>
          )}
        </div>
      </header>

      {(provider.servicesText || provider.description) && (
        <section className="rounded-xl border border-line p-4">
          <h2 className="mb-1 font-semibold">Dịch vụ</h2>
          <p className="whitespace-pre-line text-sm">{provider.servicesText ?? provider.description}</p>
        </section>
      )}

      {tags.length > 0 && (
        <section className="flex flex-wrap gap-2 text-sm">
          {tags.map((t) => (
            <span key={t.label} className={`rounded-full border border-line px-3 py-1 ${t.kind === "pro" ? "text-good" : "text-bad"}`}>
              {t.kind === "pro" ? "👍" : "👎"} {t.label} ({t.n})
            </span>
          ))}
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Review</h2>
          <nav className="flex gap-3 text-sm">
            {SORTS.map((s) => (
              <Link key={s.key} href={`/p/${provider.slug}?sort=${s.key}`} className={s.key === sort ? "font-semibold underline" : "text-muted"}>
                {s.label}
              </Link>
            ))}
          </nav>
        </div>
        {reviews.length === 0 ? (
          <p className="text-muted">Chưa có review nào.</p>
        ) : (
          reviews.map((r) => <ReviewCard key={r.id} review={r} showProvider={false} />)
        )}
      </section>
    </div>
  );
}
