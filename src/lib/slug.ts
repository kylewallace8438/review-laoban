// "Điện lạnh Hùng Phát" -> "dien-lanh-hung-phat-k3x9"
export function slugify(input: string, { suffix = true } = {}) {
  const base = input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  if (!suffix) return base || "item";
  return `${base || "item"}-${Math.random().toString(36).slice(2, 6)}`;
}
