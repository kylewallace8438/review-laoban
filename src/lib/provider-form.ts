import type { ProviderContact } from "@/db/schema";
import { parsePrice, type PriceUnit } from "./format";

export const MAX_CONTACTS = 10;

/**
 * Contact rows posted as parallel `contactPlatform` / `contactValue` fields, one pair per row.
 * Rows with no value are dropped; a value without a platform keeps a generic label.
 */
export function parseContacts(formData: FormData): ProviderContact[] {
  const platforms = formData.getAll("contactPlatform").map((v) => String(v).trim().slice(0, 40));
  const values = formData.getAll("contactValue").map((v) => String(v).trim().slice(0, 200));
  return values
    .map((value, i) => ({ platform: platforms[i] || "Liên hệ", value }))
    .filter((c) => c.value)
    .slice(0, MAX_CONTACTS);
}

/** The provider's own price and its unit; an error when a price was typed but can't be read. */
export function parseBasePrice(
  formData: FormData,
): { ok: true; basePrice: number | null; basePriceUnit: PriceUnit | null } | { ok: false; error: string } {
  const raw = String(formData.get("basePrice") ?? "").trim();
  if (!raw) return { ok: true, basePrice: null, basePriceUnit: null };
  const basePrice = parsePrice(raw);
  if (basePrice == null) return { ok: false, error: "Giá không hợp lệ. Ví dụ: 120000 hoặc 120k." };
  const basePriceUnit: PriceUnit = formData.get("basePriceUnit") === "match" ? "match" : "hour";
  return { ok: true, basePrice, basePriceUnit };
}
