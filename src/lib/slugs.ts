import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { nextFreeSlug, slugify } from "./slug";

type SluggedTable = typeof schema.providers | typeof schema.posts;

/** Readable unique slug for a new row, e.g. "dien-lanh-hung-phat" or "dien-lanh-hung-phat-2". */
export async function uniqueSlug(table: SluggedTable, text: string) {
  const base = slugify(text);
  const rows = await db
    .select({ slug: table.slug })
    .from(table)
    .where(sql`${table.slug} = ${base} OR ${table.slug} ~ ${`^${base}-[0-9]+$`}`);
  return nextFreeSlug(base, rows.map((r) => r.slug));
}

/**
 * Inserts with a fresh unique slug, retrying if another request took the same
 * slug in the meantime (unique violation).
 */
export async function insertWithSlug<T>(table: SluggedTable, text: string, insert: (slug: string) => Promise<T>) {
  for (let attempt = 0; ; attempt++) {
    const slug = await uniqueSlug(table, text);
    try {
      return await insert(slug);
    } catch (e) {
      const code = (e as { cause?: { code?: string }; code?: string }).cause?.code ?? (e as { code?: string }).code;
      if (code !== "23505" || attempt >= 3) throw e;
    }
  }
}
