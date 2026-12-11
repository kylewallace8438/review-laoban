import type { Metadata } from "next";
import { Suspense } from "react";
import { ProviderCard } from "@/components/provider-card";
import { ProviderFilters, parseProviderSort } from "@/components/provider-filters";
import { parsePrice } from "@/lib/format";
import { findProviders } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Dịch vụ kéo phó bản Delta Force",
  description: "Danh sách nơi kéo phó bản Delta Force, xếp theo uy tín, độ nổi tiếng và giá theo giờ.",
};

export default function DirectoryPage(props: PageProps<"/dich-vu">) {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Dịch vụ kéo phó bản</h1>
      <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
        <Directory {...props} />
      </Suspense>
    </div>
  );
}

async function Directory({ searchParams }: PageProps<"/dich-vu">) {
  const params = await searchParams;
  const sort = parseProviderSort(params.sort, "reputation");
  const verified = params.verified === "1";
  const maxPriceText = String(params.gia ?? "");
  const providers = await findProviders({
    sort: sort === "relevance" ? "reputation" : sort,
    maxPrice: parsePrice(maxPriceText),
    verifiedOnly: verified,
    limit: 50,
  });

  return (
    <div className="space-y-3">
      <ProviderFilters action="/dich-vu" sort={sort} maxPrice={maxPriceText} verified={verified} />
      <p className="text-xs text-muted">
        “Uy tín” tính cả điểm lẫn số lượng review: 4.8★ từ 200 review xếp trên 5★ từ 2 review.
      </p>
      {providers.length === 0 ? (
        <p className="text-muted">Chưa có nơi cung cấp nào phù hợp.</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {providers.map((p) => (
            <ProviderCard key={p.id} provider={p} />
          ))}
        </ul>
      )}
    </div>
  );
}
