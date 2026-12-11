"use client";

import { useEffect, useState } from "react";
import { VerifiedBadge } from "@/components/verified-badge";

export type Suggestion = { id: number | string; name: string; slug: string; status: string };

/**
 * Pick an existing provider, or type a new name. Submits either `providerId`
 * or `newProviderName`. `onSelect` reports the picked provider (null while typing).
 */
export function ProviderPicker({
  initial,
  onSelect,
}: {
  initial?: Suggestion | null;
  onSelect?: (provider: Suggestion | null) => void;
}) {
  const [query, setQuery] = useState(initial?.name ?? "");
  const [selected, setSelected] = useState<Suggestion | null>(initial ?? null);
  const [results, setResults] = useState<Suggestion[]>([]);

  const searching = !selected && query.trim().length >= 2;
  const visibleResults = searching ? results : [];

  useEffect(() => {
    if (!searching) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/providers/suggest?q=${encodeURIComponent(query)}`, { signal: ctrl.signal });
        setResults(await res.json());
      } catch {}
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query, searching]);

  return (
    <div className="relative">
      <input
        className="input"
        value={query}
        required
        placeholder="Tên nơi cung cấp, ví dụ: Team Kéo Đập Zero"
        onChange={(e) => {
          setQuery(e.target.value);
          setSelected(null);
          onSelect?.(null);
        }}
      />
      {selected ? (
        <input type="hidden" name="providerId" value={selected.id} />
      ) : (
        <input type="hidden" name="newProviderName" value={query} />
      )}
      <p className="mt-1 text-xs text-muted">
        {selected ? "Đã chọn nơi cung cấp có sẵn." : query.trim() ? "Chưa có trong hệ thống: sẽ tạo trang mới." : ""}
      </p>
      {visibleResults.length > 0 && (
        <ul className="absolute z-10 mt-1 w-full rounded-lg border border-line bg-background shadow">
          {visibleResults.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-card"
                onClick={() => {
                  setSelected(r);
                  setQuery(r.name);
                  onSelect?.(r);
                }}
              >
                {r.name} {r.status === "verified" && <VerifiedBadge />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
