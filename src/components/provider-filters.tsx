import type { PriceUnit } from "@/lib/format";
import { ToggleChip } from "./choice";
import { PROVIDER_SORTS } from "./provider-card";

/** Sort, max price and verified filters for provider lists (plain GET form). */
export function ProviderFilters({
  action,
  q,
  sort,
  maxPrice,
  priceUnit,
  verified,
  allowRelevance,
}: {
  action: string;
  q?: string;
  sort: string;
  maxPrice: string;
  priceUnit: PriceUnit;
  verified: boolean;
  allowRelevance?: boolean;
}) {
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 text-sm">
      {q != null && <input type="hidden" name="q" value={q} />}
      <select name="sort" defaultValue={sort} className="input w-auto" aria-label="Sắp xếp">
        {allowRelevance && <option value="relevance">Liên quan nhất</option>}
        {PROVIDER_SORTS.map((s) => (
          <option key={s.key} value={s.key}>
            {s.label}
          </option>
        ))}
      </select>
      <input
        name="gia"
        defaultValue={maxPrice}
        inputMode="numeric"
        placeholder="Giá tối đa, vd 150k"
        className="input w-40"
        aria-label="Giá tối đa"
      />
      {/* Unit for both the max price and the "Giá thấp nhất" sort. */}
      <select name="don-vi" defaultValue={priceUnit === "match" ? "tran" : "gio"} className="input w-auto" aria-label="Đơn vị giá">
        <option value="gio">/giờ</option>
        <option value="tran">/trận</option>
      </select>
      <ToggleChip name="verified" value="1" defaultChecked={verified}>
        Đã xác minh
      </ToggleChip>
      <button className="btn-ghost">Lọc</button>
    </form>
  );
}

export function parsePriceUnit(value: unknown): PriceUnit {
  return value === "tran" || value === "match" ? "match" : "hour";
}

const SORT_KEYS = ["relevance", "reputation", "popular", "price"] as const;
export function parseProviderSort(value: unknown, fallback: (typeof SORT_KEYS)[number]) {
  return (SORT_KEYS as readonly string[]).includes(String(value)) ? (value as (typeof SORT_KEYS)[number]) : fallback;
}
