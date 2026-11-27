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
