import { PROVIDER_SORTS } from "./provider-card";

/** Sort, max price and verified filters for provider lists (plain GET form). */
export function ProviderFilters({
  action,
  q,
  sort,
  maxPrice,
  verified,
  allowRelevance,
}: {
  action: string;
  q?: string;
  sort: string;
  maxPrice: string;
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
        placeholder="Giá tối đa/giờ, vd 150k"
        className="input w-48"
        aria-label="Giá tối đa mỗi giờ"
      />
      <label className="flex items-center gap-1">
        <input type="checkbox" name="verified" value="1" defaultChecked={verified} /> Đã xác minh
      </label>
      <button className="btn-ghost">Lọc</button>
    </form>
  );
}

const SORT_KEYS = ["relevance", "reputation", "popular", "price"] as const;
export function parseProviderSort(value: unknown, fallback: (typeof SORT_KEYS)[number]) {
  return (SORT_KEYS as readonly string[]).includes(String(value)) ? (value as (typeof SORT_KEYS)[number]) : fallback;
}
