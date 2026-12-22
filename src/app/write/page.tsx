import { asc, eq, isNull, or } from "drizzle-orm";
import type { Metadata } from "next";
import { Suspense } from "react";
import { db, schema } from "@/db";
import { findProviderBySlug, listBoosters, managedProviderIds } from "@/lib/providers";
import { uploadsEnabled, MAX_IMAGES_PER_POST } from "@/lib/r2";
import { requireUser } from "@/lib/session";
import { Turnstile } from "@/components/turnstile";
import { ReviewForm } from "./review-form";

export const metadata: Metadata = { title: "Viết review" };

export default function WritePage(props: PageProps<"/write">) {
  return (
    <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
      <Write {...props} />
    </Suspense>
  );
}

async function Write({ searchParams }: PageProps<"/write">) {
  const { provider: slug } = await searchParams;
  const user = await requireUser(slug ? `/write?provider=${slug}` : "/write");

  const provider = typeof slug === "string" ? await findProviderBySlug(slug) : null;
  const providerCategory = provider
    ? await db
        .select({ categoryId: schema.providerCategories.categoryId })
        .from(schema.providerCategories)
        .where(eq(schema.providerCategories.providerId, provider.id))
    : [];

  const [categories, tags, boosters, ownProviderIds] = await Promise.all([
    db.select().from(schema.categories).orderBy(asc(schema.categories.name)),
    db
      .select()
      .from(schema.tags)
      .where(
        providerCategory.length
          ? or(isNull(schema.tags.categoryId), eq(schema.tags.categoryId, providerCategory[0].categoryId))
          : isNull(schema.tags.categoryId),
      )
      .orderBy(asc(schema.tags.label)),
    provider ? listBoosters(provider.id) : Promise.resolve([]),
    managedProviderIds(user.id),
  ]);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Viết review</h1>
      <ReviewForm
        provider={provider ? { id: provider.id, name: provider.name, slug: provider.slug, status: provider.status } : null}
        boosters={boosters.map((b) => ({ id: b.id, name: b.name, pricePerHour: b.pricePerHour }))}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        tags={tags.map((t) => ({ id: t.id, label: t.label, kind: t.kind }))}
        ownProviderIds={ownProviderIds}
        uploadsEnabled={uploadsEnabled}
        maxImages={MAX_IMAGES_PER_POST}
        turnstile={<Turnstile />}
      />
    </div>
  );
}
