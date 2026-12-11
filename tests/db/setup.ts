import { sql } from "drizzle-orm";
import { afterAll, beforeEach } from "vitest";
import { db } from "@/db";

// Every test starts from empty tables.
beforeEach(async () => {
  await db.execute(sql`
    TRUNCATE "user", session, account, verification, categories, providers, boosters, provider_categories,
      provider_members, claim_requests, posts, tags, post_tags, post_images, comments, votes, reports
    RESTART IDENTITY CASCADE`);
});

afterAll(async () => {
  await db.$client.end();
});
