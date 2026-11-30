// Gives a user the admin role. Sign in once first, then:
//   npm run make-admin -- <email-or-user-id>                       (local)
//   docker compose exec app node scripts/make-admin.mjs <email-or-id>   (production)
import postgres from "postgres";

const who = process.argv[2];
if (!who) {
  console.error("Usage: make-admin <email-or-user-id>");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const rows = /^\d+$/.test(who)
  ? await sql`UPDATE "user" SET role = 'admin' WHERE id = ${who} RETURNING id, name`
  : await sql`UPDATE "user" SET role = 'admin' WHERE email = ${who} RETURNING id, name`;
console.log(rows.length ? `Admin: ${rows[0].name} (${rows[0].id})` : "No matching user");
await sql.end();
