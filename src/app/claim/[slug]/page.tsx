import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { OnePageNotice } from "@/components/one-page-notice";
import { findProviderBySlug, otherManagedProvider } from "@/lib/providers";
import { requireUser } from "@/lib/session";
import { ClaimForm } from "./claim-form";

export const metadata: Metadata = { title: "Xác minh doanh nghiệp" };

export default function ClaimPage(props: PageProps<"/claim/[slug]">) {
  return (
    <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
      <Claim {...props} />
    </Suspense>
  );
}

async function Claim({ params }: PageProps<"/claim/[slug]">) {
  const { slug } = await params;
  const user = await requireUser(`/claim/${slug}`);
  const provider = await findProviderBySlug(slug);
  if (!provider) notFound();
  if (provider.status === "verified") redirect(`/p/${provider.slug}`);
  const own = await otherManagedProvider(user.id, provider.id);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Xác minh: {provider.name}</h1>
      <p className="text-sm text-muted">
        Sau khi xác minh, bạn có huy hiệu ✓, sửa được thông tin trang và trả lời review với nhãn “Phản hồi chính thức”. Bạn không thể
        xóa hay sửa review của người dùng.
      </p>
      {own ? <OnePageNotice page={own} /> : <ClaimForm slug={provider.slug} />}
    </div>
  );
}
