import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { regenerateAiSummary } from "@/app/actions";
import { ReviewCard } from "@/components/review-card";
import { MIN_REVIEWS_FOR_SUMMARY, aiSummaryEnabled } from "@/lib/ai-summary";
import { formatDate, formatPrice, formatPriceRange, formatUnitPrice } from "@/lib/format";
import { findProviderBySlug, isProviderMember, listBoosters } from "@/lib/providers";
import { providerReviews, recentReviewCount, topTags, type ReviewSort } from "@/lib/queries";
import { getSession } from "@/lib/session";
import { VerifiedBadge } from "@/components/verified-badge";
import { Notice } from "@/components/notice";

export async function generateMetadata({ params }: PageProps<"/p/[slug]">): Promise<Metadata> {
  const provider = await findProviderBySlug((await params).slug);
  if (!provider) return {};
  return {
    title: `${provider.name}: review kéo phó bản, giá, người kéo`,
    description: (provider.aiPros ?? provider.servicesText ?? `Review thật về ${provider.name}`).slice(0, 160),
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
  // Default tab: every review, newest first.
  { key: "newest", label: "Tất cả" },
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
  const boosters = await listBoosters(provider.id);
  const boosterFilter = boosters.find((b) => b.slug === query["nguoi-keo"]);
  const [reviews, tags, recent, session] = await Promise.all([
    providerReviews(provider.id, sort, boosterFilter?.id),
    topTags(provider.id),
    recentReviewCount(provider.id),
    getSession(),
  ]);
  const isMember = session ? await isProviderMember(provider.id, session.user.id) : false;
  const isStaff = session?.user.role === "admin" || session?.user.role === "mod";
  const boosterRange = formatPriceRange(provider.priceMin, provider.priceMax);
  const basePrice = formatUnitPrice(provider.basePrice, provider.basePriceUnit);
  // The provider's own price first, then what its boosters charge per hour.
  const price = [basePrice, boosterRange && (basePrice ? `Người kéo: ${boosterRange}` : boosterRange)].filter(Boolean).join(" · ");
  const listHref = (params: { sort?: string; booster?: string }) => {
    const sp = new URLSearchParams();
    if (params.sort && params.sort !== "newest") sp.set("sort", params.sort);
    if (params.booster) sp.set("nguoi-keo", params.booster);
    const qs = sp.toString();
    return `/p/${provider.slug}${qs ? `?${qs}` : ""}#reviews`;
  };

  return (
    <div className="space-y-6">
      {query.claimed && (
        <Notice title="Đã gửi yêu cầu xác minh">Quản trị viên sẽ kiểm tra bằng chứng và phản hồi sớm.</Notice>
      )}
      {query.created && isMember && (
        <Notice title="Đã tạo trang dịch vụ">
          Trang đang chờ quản trị viên xác minh. Trong lúc chờ, bạn có thể sửa thông tin và thêm người kéo với giá theo giờ.
        </Notice>
      )}

      <header className="space-y-1">
        <h1 className="text-2xl font-bold">
          {provider.name}{" "}
          {provider.status === "verified" ? (
            <VerifiedBadge size="md" />
          ) : (
            <span className="text-base font-normal text-muted">
              · {provider.status === "pending" ? "Chờ xác minh" : "Chưa xác minh"}
            </span>
          )}
        </h1>
        <p className="text-muted">
          {provider.ratingAvg ? <span className="text-amber-500">★ {Number(provider.ratingAvg).toFixed(1)}</span> : "Chưa có đánh giá"}{" "}
          · {provider.reviewCount} review{provider.recommendPct !== null && ` · ${provider.recommendPct}% nên dùng`}
          {recent > 0 && ` · ${recent} review trong 30 ngày`}
        </p>
        {price && <p className="font-semibold">{price}</p>}
        <p className="text-sm text-muted">{[provider.areas.join(", "), provider.website].filter(Boolean).join(" · ")}</p>
        {provider.contacts.length > 0 && (
          <ul className="flex flex-wrap gap-2 pt-1 text-sm" aria-label="Liên hệ">
            {provider.contacts.map((c, i) => (
              <li key={i} className="rounded-lg border border-line px-2.5 py-1">
                <span className="text-muted">{c.platform}:</span> <span className="font-medium">{c.value}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2 pt-2">
          {/* Owners and staff can't review their own page (checked again in createReview). */}
          {!isMember && (
            <Link href={`/write?provider=${provider.slug}`} className="btn">
              Viết review
            </Link>
          )}
          {isMember && (
            <Link href={`/p/${provider.slug}/edit`} className="btn-ghost">
              Sửa thông tin
            </Link>
          )}
        </div>
      </header>

      {/* The owner's own description, right under the general info: what they offer, then their intro. */}
      {(provider.servicesText || provider.description) && (
        <section className="space-y-3 rounded-xl border border-line p-4">
          {provider.servicesText && (
            <div>
              <h2 className="mb-1 font-semibold">Dịch vụ</h2>
              <p className="whitespace-pre-line text-sm">{provider.servicesText}</p>
            </div>
          )}
          {provider.description && (
            <div>
              <h2 className="mb-1 font-semibold">Giới thiệu</h2>
              <p className="whitespace-pre-line text-sm">{provider.description}</p>
            </div>
          )}
        </section>
      )}

      <AiSummary
        pros={provider.aiPros}
        cons={provider.aiCons}
        at={provider.aiSummaryAt}
        basedOn={provider.aiSummaryReviewCount}
        reviewCount={provider.reviewCount}
        slug={provider.slug}
        isStaff={isStaff}
      />

      {boosters.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Người kéo ({boosters.length})</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {boosters.map((b) => (
              <li key={b.id}>
                <Link
                  href={listHref({ sort, booster: boosterFilter?.id === b.id ? undefined : b.slug })}
                  className={`flex items-center justify-between gap-2 rounded-lg border p-3 text-sm hover:bg-card ${
                    boosterFilter?.id === b.id ? "border-accent-ink" : "border-line"
                  }`}
                >
                  <span>
                    <span className="font-medium">{b.name}</span>
                    <span className="block text-xs text-muted">
                      {b.ratingAvg ? `★ ${Number(b.ratingAvg).toFixed(1)} · ` : ""}
                      {b.reviewCount} review
                    </span>
                  </span>
                  <span className="whitespace-nowrap">{b.pricePerHour ? `${formatPrice(b.pricePerHour)}/giờ` : "Chưa có giá"}</span>
                </Link>
              </li>
            ))}
          </ul>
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

      <section id="reviews" className="space-y-3">
        <h2 className="font-semibold">
          Review
          {boosterFilter && (
            <>
              {" "}
              về {boosterFilter.name}{" "}
              <Link href={listHref({ sort })} className="text-sm font-normal text-muted underline">
                (xem tất cả)
              </Link>
            </>
          )}
        </h2>
        {/* Sort tabs: links, so each order has its own URL (?sort=…). The active one is underlined in brand green. */}
        <nav aria-label="Sắp xếp review" className="flex gap-1 overflow-x-auto border-b border-line text-sm">
          {SORTS.map((s) => {
            const active = s.key === sort;
            return (
              <Link
                key={s.key}
                href={listHref({ sort: s.key, booster: boosterFilter?.slug })}
                aria-current={active ? "page" : undefined}
                className={`-mb-px border-b-2 px-3 py-2 whitespace-nowrap transition-colors ${
                  active
                    ? "border-accent-ink font-semibold text-foreground"
                    : "border-transparent text-muted hover:border-line hover:text-foreground"
                }`}
              >
                {s.label}
              </Link>
            );
          })}
        </nav>
        {reviews.length === 0 ? (
          <p className="text-muted">Chưa có review nào.</p>
        ) : (
          reviews.map((r) => <ReviewCard key={r.id} review={r} showProvider={false} />)
        )}
      </section>
    </div>
  );
}

function AiSummary({
  pros,
  cons,
  at,
  basedOn,
  reviewCount,
  slug,
  isStaff,
}: {
  pros: string | null;
  cons: string | null;
  at: Date | null;
  basedOn: number | null;
  reviewCount: number;
  slug: string;
  isStaff: boolean;
}) {
  const regenerate = isStaff && aiSummaryEnabled() && reviewCount >= MIN_REVIEWS_FOR_SUMMARY && (
    <form action={regenerateAiSummary}>
      <input type="hidden" name="slug" value={slug} />
      <button className="btn-ghost text-xs">Tạo lại tóm tắt</button>
    </form>
  );
  if (!pros || !cons) {
    if (reviewCount === 0) return null;
    return (
      <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-line p-4 text-sm text-muted">
        <span>
          {reviewCount < MIN_REVIEWS_FOR_SUMMARY
            ? `Tóm tắt AI sẽ có khi đủ ${MIN_REVIEWS_FOR_SUMMARY} review.`
            : "Đang chờ tạo tóm tắt AI."}
        </span>
        {regenerate}
      </section>
    );
  }
  return (
    <section className="space-y-3 rounded-xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Tóm tắt từ {basedOn ?? reviewCount} review</h2>
        {regenerate}
      </div>
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <h3 className="font-medium text-good">👍 Ưu điểm</h3>
          <p>{pros}</p>
        </div>
        <div>
          <h3 className="font-medium text-bad">👎 Nhược điểm</h3>
          <p>{cons}</p>
        </div>
      </div>
      <p className="text-xs text-muted">
        Do AI tổng hợp từ review của người chơi{at ? `, cập nhật ${formatDate(at)}` : ""}. Có thể chưa chính xác.
      </p>
    </section>
  );
}
