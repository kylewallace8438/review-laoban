import type { Metadata } from "next";
import Link from "next/link";
import { providerPath } from "@/lib/paths";
import { Suspense } from "react";
import { ReviewCard } from "@/components/review-card";
import { searchProviders, searchReviews } from "@/lib/queries";

export const metadata: Metadata = { title: "Tìm kiếm" };

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <Suspense fallback={<p className="text-muted">Đang tìm…</p>}>
      <Results searchParams={searchParams} />
    </Suspense>
  );
}

async function Results({ searchParams }: Pick<PageProps<"/search">, "searchParams">) {
  const params = await searchParams;
  const q = String(params.q ?? "").trim().slice(0, 100);
  const verified = params.verified === "1";
  if (!q) return <p className="text-muted">Nhập từ khóa để tìm dịch vụ hoặc review.</p>;

  const [providers, reviews] = await Promise.all([searchProviders(q, verified), searchReviews(q)]);
  const verifiedHref = `/search?q=${encodeURIComponent(q)}${verified ? "" : "&verified=1"}`;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Kết quả cho “{q}”</h1>
        <Link href={verifiedHref} className="btn-ghost text-sm">
          {verified ? "✓ Chỉ đã xác minh" : "Chỉ đã xác minh"}
        </Link>
      </div>

      <section>
        <h2 className="mb-2 font-semibold">Nhà cung cấp</h2>
        {providers.length === 0 ? (
          <p className="text-sm text-muted">Không tìm thấy. Bạn có thể tạo trang mới khi viết review.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {providers.map((p) => (
              <li key={p.id} className="p-3">
                <Link href={providerPath(p.slug)} className="font-semibold hover:underline">
                  {p.name} {p.status === "verified" && <span className="text-accent">✓</span>}
                </Link>
                <div className="text-sm text-muted">
                  {p.rating_avg ? `★ ${Number(p.rating_avg).toFixed(1)}` : "Chưa có đánh giá"} · {p.review_count} review
                </div>
                {p.services_text && <p className="mt-1 line-clamp-1 text-sm">{p.services_text}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Review</h2>
        {reviews.length === 0 ? (
          <p className="text-sm text-muted">Không có review phù hợp.</p>
        ) : (
          reviews.map((r) => <ReviewCard key={r.id} review={r} />)
        )}
      </section>
    </div>
  );
}
