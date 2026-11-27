import { sql } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { db } from "@/db";

// Typo-tolerant, accent-insensitive provider name autocomplete for the review form.
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return Response.json([]);
  const like = `%${q.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`;
  const rows = await db.execute<{ id: string; name: string; slug: string; status: string }>(sql`
    SELECT id, name, slug, status
    FROM providers
    WHERE merged_into_id IS NULL
      AND (f_unaccent(lower(name)) % f_unaccent(lower(${q}))
           OR f_unaccent(lower(name)) LIKE f_unaccent(${like}))
    ORDER BY similarity(f_unaccent(lower(name)), f_unaccent(lower(${q}))) DESC, review_count DESC
    LIMIT 8`);
  return Response.json([...rows]);
}
