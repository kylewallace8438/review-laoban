import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";

// Used by the container healthcheck and deploy/deploy.sh: reports the running
// commit and whether the database answers.
export async function GET() {
  await connection();
  const version = process.env.APP_VERSION ?? "dev";
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true, version });
  } catch {
    return Response.json({ ok: false, version }, { status: 503 });
  }
}
