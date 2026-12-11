"use client";

import { useEffect, useState } from "react";

export type BoosterOption = { id: number; name: string; pricePerHour: number | null };

const vnd = new Intl.NumberFormat("vi-VN");

/**
 * Optional booster for a review: one of the provider's boosters, or a new one with
 * its price per hour. Submits `boosterId`, or `newBoosterName` + `newBoosterPrice`.
 */
export function BoosterPicker({
  providerId,
  initial,
}: {
  providerId: number | null;
  /** The provider's boosters when the page already has them; null to fetch. */
  initial: BoosterOption[] | null;
}) {
  const [loaded, setLoaded] = useState<{ providerId: number | null; list: BoosterOption[] }>({
    providerId: initial ? providerId : null,
    list: initial ?? [],
  });
  const [choice, setChoice] = useState("");

  useEffect(() => {
    if (!providerId || loaded.providerId === providerId) return;
    const ctrl = new AbortController();
    fetch(`/api/providers/${providerId}/boosters`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((list: BoosterOption[]) => setLoaded({ providerId, list }))
      .catch(() => {});
    return () => ctrl.abort();
  }, [providerId, loaded.providerId]);

  const boosters = providerId && loaded.providerId === providerId ? loaded.list : [];
  const adding = choice === "new";

  return (
    <fieldset className="space-y-2">
      <legend className="font-medium">Người kéo (không bắt buộc)</legend>
      <select className="input" value={choice} onChange={(e) => setChoice(e.target.value)}>
        <option value="">Không chọn</option>
        {boosters.map((b) => (
          <option key={b.id} value={String(b.id)}>
            {b.name}
            {b.pricePerHour ? ` · ${vnd.format(b.pricePerHour)}đ/giờ` : ""}
          </option>
        ))}
        <option value="new">+ Người kéo khác…</option>
      </select>
      {/^\d+$/.test(choice) && <input type="hidden" name="boosterId" value={choice} />}
      {adding && (
        <div className="grid gap-2 sm:grid-cols-2">
          <input name="newBoosterName" required minLength={2} maxLength={60} className="input" placeholder="Tên / nickname người kéo" />
          <input name="newBoosterPrice" inputMode="numeric" className="input" placeholder="Giá/giờ, vd 120k (không bắt buộc)" />
        </div>
      )}
    </fieldset>
  );
}
