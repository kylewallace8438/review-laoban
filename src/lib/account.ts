import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { listManagedProviders } from "./providers";

const { account } = schema;

export async function getAccountDetails(userId: number) {
  const [linkedAccounts, managedProviders] = await Promise.all([
    db.select({ providerId: account.providerId }).from(account).where(eq(account.userId, userId)),
    listManagedProviders(userId),
  ]);

  return {
    linkedProviderIds: linkedAccounts.map(({ providerId }) => providerId),
    managedProviders,
  };
}
