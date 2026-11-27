// Seeds starter categories and quick pro/con tags. Safe to re-run.
//   npm run db:seed                                  (local)
//   docker compose exec app node scripts/seed.mjs    (production)
import postgres from "postgres";

const CATEGORIES = [
  ["Internet & viễn thông", "internet-vien-thong"],
  ["Ngân hàng & ví điện tử", "ngan-hang-vi-dien-tu"],
  ["Giao hàng & vận chuyển", "giao-hang-van-chuyen"],
  ["Sửa chữa & điện lạnh", "sua-chua-dien-lanh"],
  ["Dọn dẹp & giúp việc", "don-dep-giup-viec"],
  ["Y tế & phòng khám", "y-te-phong-kham"],
  ["Giáo dục & gia sư", "giao-duc-gia-su"],
  ["Spa & làm đẹp", "spa-lam-dep"],
  ["Du lịch & lưu trú", "du-lich-luu-tru"],
  ["Bảo hiểm", "bao-hiem"],
  ["Phần mềm & ứng dụng", "phan-mem-ung-dung"],
];

const PROS = ["Đúng giờ", "Giá hợp lý", "Nhân viên nhiệt tình", "Chất lượng tốt", "Hỗ trợ nhanh", "Minh bạch chi phí"];
const CONS = ["Trễ hẹn", "Phát sinh chi phí", "Thái độ kém", "Chất lượng kém", "Hỗ trợ chậm", "Bảo hành kém"];

const sql = postgres(process.env.DATABASE_URL, { max: 1 });

const cats = await sql`
  INSERT INTO categories ${sql(CATEGORIES.map(([name, slug]) => ({ name, slug })))}
  ON CONFLICT (slug) DO NOTHING RETURNING id`;

const tags = [...PROS.map((label) => ({ label, kind: "pro" })), ...CONS.map((label) => ({ label, kind: "con" }))];
const existing = new Set((await sql`SELECT label FROM tags WHERE category_id IS NULL`).map((r) => r.label));
const newTags = tags.filter((t) => !existing.has(t.label));
if (newTags.length) await sql`INSERT INTO tags ${sql(newTags)}`;

console.log(`Added ${cats.length} categories and ${newTags.length} tags`);
await sql.end();
