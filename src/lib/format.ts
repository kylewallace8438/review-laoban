const dateFmt = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });

export function formatDate(d: Date) {
  return dateFmt.format(d);
}

export function stars(rating: number) {
  return "★".repeat(rating) + "☆".repeat(5 - rating);
}

/** Splits a textarea into one item per non-empty line. */
export function lines(value: FormDataEntryValue | null, max = 10) {
  return String(value ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, max);
}

const vnd = new Intl.NumberFormat("vi-VN");

/** "120000", "120.000", "120,000", "120k", "1.2tr" -> 120000 / 1200000. Null when empty or not a sane price. */
export function parsePrice(value: FormDataEntryValue | null) {
  const raw = String(value ?? "").trim().toLowerCase().replace(/\s|đ|vnd|\/gi[oờ]|\/h/g, "");
  if (!raw) return null;
  const match = raw.match(/^(\d+(?:[.,]\d+)?)(k|tr|m)?$/);
  let n: number;
  if (match && match[2]) {
    n = Number(match[1].replace(",", ".")) * (match[2] === "k" ? 1_000 : 1_000_000);
  } else {
    n = Number(raw.replace(/[.,]/g, ""));
  }
  if (!Number.isFinite(n) || n < 1_000 || n > 100_000_000) return null;
  return Math.round(n);
}

/** 120000 -> "120.000đ" */
export function formatPrice(n: number) {
  return `${vnd.format(n)}đ`;
}

/** Price range per hour for display: "80.000–150.000đ/giờ", "120.000đ/giờ", or null. */
export function formatPriceRange(min: number | null, max: number | null) {
  if (min == null) return null;
  if (max == null || max === min) return `${formatPrice(min)}/giờ`;
  return `${vnd.format(min)}–${formatPrice(max)}/giờ`;
}

export type PriceUnit = "hour" | "match";

export const PRICE_UNIT_LABELS: Record<PriceUnit, string> = { hour: "giờ", match: "trận" };

/** 120000, "match" -> "120.000đ/trận"; null without a price. */
export function formatUnitPrice(price: number | null, unit: PriceUnit | null) {
  if (price == null) return null;
  return `${formatPrice(price)}/${PRICE_UNIT_LABELS[unit ?? "hour"]}`;
}
