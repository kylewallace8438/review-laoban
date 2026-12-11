import { db, schema } from "@/db";

let n = 0;
const next = () => ++n;

export async function createUser(overrides: Partial<typeof schema.user.$inferInsert> = {}) {
  const i = next();
  const [row] = await db
    .insert(schema.user)
    .values({ name: `User ${i}`, email: `user${i}@test.local`, emailVerified: true, ...overrides })
    .returning();
  return row;
}

export async function createProvider(overrides: Partial<typeof schema.providers.$inferInsert> = {}) {
  const i = next();
  const [row] = await db
    .insert(schema.providers)
    .values({ name: `Provider ${i}`, slug: `provider-${i}`, ...overrides })
    .returning();
  return row;
}

export async function createPost(
  providerId: number,
  userId: number,
  overrides: Partial<typeof schema.posts.$inferInsert> = {},
) {
  const i = next();
  const [row] = await db
    .insert(schema.posts)
    .values({ providerId, userId, title: "Một review thử nghiệm", slug: `review-${i}`, rating: 4, recommend: true, ...overrides })
    .returning();
  return row;
}

export async function createBooster(
  providerId: number,
  overrides: Partial<typeof schema.boosters.$inferInsert> & { name: string },
) {
  const i = next();
  const [row] = await db
    .insert(schema.boosters)
    .values({ providerId, slug: `booster-${i}`, ...overrides })
    .returning();
  return row;
}
