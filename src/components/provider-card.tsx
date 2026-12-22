import Link from "next/link";
import { formatPriceRange, formatUnitPrice } from "@/lib/format";
import { providerPath } from "@/lib/paths";
import type { ProviderListItem } from "@/lib/queries";
import { VerifiedBadge } from "@/components/verified-badge";

export function ProviderCard({ provider: p }: { provider: ProviderListItem }) {
  const price = formatUnitPrice(p.basePrice, p.basePriceUnit) ?? formatPriceRange(p.priceMin, p.priceMax);
  return (
    <li className="p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="flex flex-wrap items-center gap-2">
          <Link href={providerPath(p.slug)} className="font-semibold hover:underline">
            {p.name}
          </Link>
          {p.status === "verified" && <VerifiedBadge />}
        </span>
        {price && <span className="text-sm font-medium">{price}</span>}
      </div>
      <div className="text-sm text-muted">
        {p.ratingAvg != null ? (
          <>
            <span className="text-amber-500">★ {p.ratingAvg.toFixed(1)}</span> · {p.reviewCount} review
          </>
        ) : (
          "Chưa có đánh giá"
        )}
        {p.recentReviews > 0 && <> · {p.recentReviews} review trong 30 ngày</>}
        {p.boosterCount > 0 && <> · {p.boosterCount} người kéo</>}
      </div>
      {p.servicesText && <p className="mt-1 line-clamp-1 text-sm">{p.servicesText}</p>}
    </li>
  );
}

export const PROVIDER_SORTS = [
  { key: "reputation", label: "Uy tín nhất" },
  { key: "popular", label: "Nổi bật 30 ngày" },
  { key: "price", label: "Giá thấp nhất" },
] as const;
