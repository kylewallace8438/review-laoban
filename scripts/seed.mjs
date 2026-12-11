// Seeds starter categories and quick pro/con tags. Safe to re-run.
//   npm run db:seed                                  (local)
//   docker compose exec app_blue node scripts/seed.mjs   (production: use the live color)
import postgres from "postgres";

// Delta Force carry services. Edit freely: the seed only adds what's missing.
const CATEGORIES = [
  ["Kéo phó bản (Operations)", "keo-pho-ban"],
  ["Kéo rank (Warfare)", "keo-rank"],
  ["Hướng dẫn / coaching", "huong-dan"],
];

const PROS = ["Kéo nhanh", "Loot nhiều", "Chơi giỏi", "Đúng giờ", "Thân thiện", "Giá hợp lý", "Hướng dẫn tận tình"];
const CONS = ["Chết nhiều", "Mất đồ", "Trễ hẹn", "Thái độ kém", "Hét giá", "Bỏ giữa chừng"];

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
