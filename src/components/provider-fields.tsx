"use client";

import { useId, useState } from "react";
import type { ProviderContact } from "@/db/schema";
import { MAX_CONTACTS } from "@/lib/provider-form";
import type { PriceUnit } from "@/lib/format";
import { SegmentedChoice } from "./choice";

const PLATFORM_SUGGESTIONS = ["Zalo", "Discord", "Facebook", "Messenger", "Telegram", "Hotline", "TikTok"];

/**
 * Any number of contacts, each a platform the owner types (Zalo, Discord…) and its value.
 * "Thêm liên hệ" adds a row; rows post as parallel contactPlatform / contactValue fields (parseContacts).
 */
export function ContactFields({ defaultContacts = [] }: { defaultContacts?: ProviderContact[] }) {
  const listId = useId();
  const [rows, setRows] = useState(() =>
    (defaultContacts.length ? defaultContacts : [{ platform: "", value: "" }]).map((c, i) => ({ ...c, key: i })),
  );
  const [nextKey, setNextKey] = useState(rows.length);

  function add() {
    setRows((r) => [...r, { platform: "", value: "", key: nextKey }]);
    setNextKey((k) => k + 1);
  }

  return (
    <fieldset className="space-y-2">
      <legend className="font-medium">Liên hệ</legend>
      <button type="button" onClick={add} disabled={rows.length >= MAX_CONTACTS} className="btn-ghost text-sm">
        + Thêm liên hệ
      </button>
      <datalist id={listId}>
        {PLATFORM_SUGGESTIONS.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
      {rows.map((row, i) => (
        <div key={row.key} className="flex items-center gap-2">
          <input
            name="contactPlatform"
            list={listId}
            defaultValue={row.platform}
            maxLength={40}
            placeholder="Nền tảng (Zalo, Discord…)"
            aria-label={`Nền tảng ${i + 1}`}
            className="input w-44 shrink-0 sm:w-52"
          />
          <input
            name="contactValue"
            defaultValue={row.value}
            maxLength={200}
            placeholder="Số điện thoại, ID, đường dẫn…"
            aria-label={`Thông tin liên hệ ${i + 1}`}
            className="input"
          />
          <button
            type="button"
            onClick={() => setRows((r) => r.filter((x) => x.key !== row.key))}
            aria-label={`Xóa liên hệ ${i + 1}`}
            title="Xóa"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-card hover:text-bad"
          >
            ✕
          </button>
        </div>
      ))}
    </fieldset>
  );
}

/** The provider's own price, per hour or per match (parseBasePrice). */
export function BasePriceFields({ price, unit }: { price?: number | null; unit?: PriceUnit | null }) {
  return (
    <fieldset className="space-y-1">
      <legend className="font-medium">Giá dịch vụ</legend>
      <div className="flex flex-wrap items-center gap-2">
        <input
          name="basePrice"
          inputMode="numeric"
          defaultValue={price ? String(price) : ""}
          placeholder="Ví dụ: 120k"
          aria-label="Giá"
          className="input w-40"
        />
        <SegmentedChoice
          name="basePriceUnit"
          defaultValue={unit ?? "hour"}
          options={[
            { value: "hour", label: "Theo giờ" },
            { value: "match", label: "Theo trận" },
          ]}
        />
      </div>
      <p className="text-xs text-muted">Không bắt buộc. Giá riêng của từng người kéo thêm ở trang quản lý.</p>
    </fieldset>
  );
}
