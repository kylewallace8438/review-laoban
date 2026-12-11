import type { Metadata } from "next";
import { Suspense } from "react";
import { ProviderCard } from "@/components/provider-card";
import { ProviderFilters, parsePriceUnit, parseProviderSort } from "@/components/provider-filters";
import { ReviewCard } from "@/components/review-card";
import { parsePrice } from "@/lib/format";
import { findProviders, searchReviews } from "@/lib/queries";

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
  if (!q) return <p className="text-muted">Nhập tên nơi cung cấp, người kéo, hoặc từ khóa trong review.</p>;

  const verified = params.verified === "1";
  const sort = parseProviderSort(params.sort, "relevance");
  const maxPriceText = String(params.gia ?? "");
  const maxPrice = parsePrice(maxPriceText);
  const priceUnit = parsePriceUnit(params["don-vi"]);

  const [providers, reviews] = await Promise.all([
    findProviders({ q, sort, maxPrice, priceUnit, verifiedOnly: verified }),
    searchReviews(q),
  ]);

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold">Kết quả cho “{q}”</h1>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Nơi cung cấp</h2>
          <ProviderFilters action="/search" q={q} sort={sort} maxPrice={maxPriceText} priceUnit={priceUnit} verified={verified} allowRelevance />
        </div>
        {providers.length === 0 ? (
          <p className="text-sm text-muted">Không tìm thấy. Bạn có thể tạo trang mới khi viết review.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {providers.map((p) => (
              <ProviderCard key={p.id} provider={p} />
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
